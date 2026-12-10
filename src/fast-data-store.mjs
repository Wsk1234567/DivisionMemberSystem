// Change log kept in the manifest beside meta/groups (see FirestoreStore.gs; keep the
// two in step). Each entry is one save: the manifest updateTime it replaced and the
// row hashes it wrote. Saves are linear, so a snapshot at updateTime U is brought up
// to date by reading only the rows of the entry whose prev is U and every later one.
const LOG_MAX_ENTRIES = 40, LOG_MAX_ROWS = 400;
export function appendLog(log, prev, rows) {
  let entries = [...(Array.isArray(log?.entries) ? log.entries : []), { prev: String(prev), rows: [...rows] }];
  const size = list => list.reduce((sum, entry) => sum + entry.rows.length, 0);
  while (entries.length && (entries.length > LOG_MAX_ENTRIES || size(entries) > LOG_MAX_ROWS)) entries = entries.slice(1);
  return { v: 1, entries };
}
export function changedSince(log, updateTime) {
  if (log?.v !== 1 || !Array.isArray(log.entries) || !updateTime) return null;
  const index = log.entries.findIndex(entry => entry?.prev === updateTime);
  if (index < 0) return null;
  const changed = new Set();
  for (const entry of log.entries.slice(index)) {
    if (!Array.isArray(entry?.rows)) return null;
    for (const row of entry.rows) {
      if (typeof row !== 'string' || !/^[0-9a-f]{64}$/.test(row)) return null;
      changed.add(row);
    }
  }
  return changed;
}
// Row names are SHA-256 of "Table:id"; remember them for the life of the isolate.
const rowNames = new Map();
export function createFastDataStore({ projectId, request, hash, byteLength, validate, snapshotCache = {}, manifestSchema = 1 }) {
  if (!/^[-a-z0-9]+$/.test(projectId || '')) throw new Error('Invalid Firestore project.');
  const base = 'projects/' + projectId + '/databases/(default)/documents';
  const manifestName = base + '/tccdPrivate/state';
  const accessName = base + '/tccdPrivate/fastAccess';
  const rowPrefix = manifestName + '/rows/';
  // Schema 1 lists full document paths; schema 2 lists only the 64-char hash (see
  // FirestoreStore.gs). Both are read; schema 2 is written only when switched on.
  const writeSchema = manifestSchema === 2 ? 2 : 1;
  function recordName(entry, schema) {
    if (schema === 2) {
      if (typeof entry !== 'string' || !/^[0-9a-f]{64}$/.test(entry)) throw new Error('Invalid record reference.');
      return rowPrefix + entry;
    }
    if (typeof entry !== 'string' || !entry.startsWith(rowPrefix)) throw new Error('Invalid record reference.');
    return entry;
  }
  function manifestGroups(groups) {
    if (writeSchema === 1) return groups;
    return Object.fromEntries(Object.entries(groups).map(([table, names]) => [table, names.map(name => name.slice(rowPrefix.length))]));
  }
  function decode(document) {
    if (!document?.fields?.json || typeof document.fields.json.stringValue !== 'string') throw new Error('Invalid Firestore document.');
    return JSON.parse(document.fields.json.stringValue);
  }
  function document(name, value) {
    const json = JSON.stringify(value);
    if (byteLength(json) > 850000) throw new Error('Record is too large. Nothing was saved.');
    return { name, fields: { json: { stringValue: json } } };
  }
  async function access() {
    const row = await request('get', accessName);
    if (!row) throw new Error('Fast data service is not enabled.');
    const config = decode(row);
    if (config.schema !== 1 || config.enabled !== true || config.backend !== 'firestore') throw new Error('Fast data service is paused or not configured.');
    return { config, updateTime: row.updateTime };
  }
  async function revision() {
    const row = await request('get', manifestName);
    const value = row && decode(row).meta?.revision;
    if (!Number.isInteger(value) || value < 0) throw new Error('Firestore is not initialized.');
    return value;
  }
  async function publicRevision() {
    const row = await request('get', base + '/tccdPublic/directory');
    return row ? Number(decode(row).revision ?? -1) : -1;
  }
  async function load() {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const manifest = await request('get', manifestName);
      if (!manifest) throw new Error('Firestore is not initialized. No Sheets fallback was used.');
      const storage = decode(manifest);
      if ((storage.schema !== 1 && storage.schema !== 2) || !storage.meta || !storage.groups) throw new Error('Unsupported Firestore schema.');
      if (snapshotCache.current?.updateTime === manifest.updateTime) return { ...JSON.parse(JSON.stringify(snapshotCache.current)), log: storage.log };
      const groups = Object.fromEntries(Object.entries(storage.groups).map(([table, entries]) => [table, entries.map(entry => recordName(entry, storage.schema))]));
      const names = Object.values(groups).flat();
      const records = new Map();
      // Delta read: when the change log links the snapshot this isolate holds to the
      // current manifest (another writer saved since), read only the rows written since.
      let known = null, wanted = names;
      const previous = snapshotCache.current;
      const changed = previous && changedSince(storage.log, previous.updateTime);
      if (changed) {
        known = (await layout(previous.state)).records;
        wanted = names.filter(name => !known.has(name) || changed.has(name.slice(rowPrefix.length)));
        for (const name of wanted) known.delete(name);
      }
      for (let start = 0; start < wanted.length; start += 100) {
        const rows = await request('post', base + ':batchGet', { documents: wanted.slice(start, start + 100) });
        if (!Array.isArray(rows)) throw new Error('Invalid Firestore batch.');
        for (const row of rows) if (row.found) records.set(row.found.name, decode(row.found));
      }
      const latest = await request('get', manifestName);
      if (latest?.updateTime !== manifest.updateTime) continue;
      const state = JSON.parse(JSON.stringify(storage.meta));
      for (const [table, group] of Object.entries(groups)) state[table] = group.map(name => {
        if (records.has(name)) return records.get(name);
        if (known?.has(name)) return JSON.parse(JSON.stringify(known.get(name)));
        throw new Error('Firestore record is missing.');
      });
      validate(state);
      snapshotCache.current = { state, updateTime: manifest.updateTime };
      return { ...JSON.parse(JSON.stringify(snapshotCache.current)), log: storage.log };
    }
    throw new Error('Conflict: data kept changing. Reload before retrying.');
  }
  async function layout(state) {
    const meta = {}, groups = {}, records = new Map();
    for (const [table, value] of Object.entries(state)) {
      if (Array.isArray(value) && value.length && value.every(row => row && typeof row.id === 'string' && row.id)) {
        groups[table] = [];
        for (const row of value) {
          const material = rowPrefix + table + ':' + row.id;
          let name = rowNames.get(material);
          if (!name) {
            name = rowPrefix + await hash(table + ':' + row.id);
            if (rowNames.size > 50000) rowNames.clear();
            rowNames.set(material, name);
          }
          if (records.has(name)) throw new Error('Duplicate Firestore record.');
          groups[table].push(name);
          records.set(name, row);
        }
      } else meta[table] = value;
    }
    return { meta, groups, records };
  }
  async function save(baseline, state, projection, accessSnapshot) {
    validate(state);
    const previous = await layout(baseline.state);
    const desired = await layout(state);
    const writes = [], written = [];
    for (const [name, row] of desired.records) {
      if (JSON.stringify(previous.records.get(name)) !== JSON.stringify(row)) {
        writes.push({ update: document(name, row) });
        written.push(name.slice(rowPrefix.length));
      }
    }
    for (const name of previous.records.keys()) if (!desired.records.has(name)) writes.push({ delete: name });
    const log = appendLog(baseline.log, baseline.updateTime, written);
    writes.push({ update: document(manifestName, { schema: writeSchema, meta: desired.meta, groups: manifestGroups(desired.groups), log }), currentDocument: { updateTime: baseline.updateTime } });
    writes.push({ update: document(base + '/tccdPublic/directory', projection) });
    writes.push({ verify: accessName, currentDocument: { updateTime: accessSnapshot.updateTime } });
    if (writes.length > 450) throw new Error('Save is too large. No records were written.');
    const result = await request('post', base + ':commit', { writes });
    const updateTime = result?.writeResults?.[writes.length - 3]?.updateTime;
    snapshotCache.current = updateTime ? { state: JSON.parse(JSON.stringify(state)), updateTime } : null;
  }
  return { access, revision, publicRevision, load, save };
}
