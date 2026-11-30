export function createFastDataStore({ projectId, request, hash, byteLength, validate, snapshotCache = {} }) {
  if (!/^[-a-z0-9]+$/.test(projectId || '')) throw new Error('Invalid Firestore project.');
  const base = 'projects/' + projectId + '/databases/(default)/documents';
  const manifestName = base + '/tccdPrivate/state';
  const accessName = base + '/tccdPrivate/fastAccess';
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
      if (storage.schema !== 1 || !storage.meta || !storage.groups) throw new Error('Unsupported Firestore schema.');
      if (snapshotCache.current?.updateTime === manifest.updateTime) return JSON.parse(JSON.stringify(snapshotCache.current));
      const names = Object.values(storage.groups).flat();
      if (names.some(name => typeof name !== 'string' || !name.startsWith(manifestName + '/rows/'))) throw new Error('Invalid record reference.');
      const records = new Map();
      for (let start = 0; start < names.length; start += 100) {
        const rows = await request('post', base + ':batchGet', { documents: names.slice(start, start + 100) });
        if (!Array.isArray(rows)) throw new Error('Invalid Firestore batch.');
        for (const row of rows) if (row.found) records.set(row.found.name, decode(row.found));
      }
      const latest = await request('get', manifestName);
      if (latest?.updateTime !== manifest.updateTime) continue;
      const state = JSON.parse(JSON.stringify(storage.meta));
      for (const [table, group] of Object.entries(storage.groups)) state[table] = group.map(name => {
        if (!records.has(name)) throw new Error('Firestore record is missing.');
        return records.get(name);
      });
      validate(state);
      snapshotCache.current = { state, updateTime: manifest.updateTime };
      return JSON.parse(JSON.stringify(snapshotCache.current));
    }
    throw new Error('Conflict: data kept changing. Reload before retrying.');
  }
  async function layout(state) {
    const meta = {}, groups = {}, records = new Map();
    for (const [table, value] of Object.entries(state)) {
      if (Array.isArray(value) && value.length && value.every(row => row && typeof row.id === 'string' && row.id)) {
        groups[table] = [];
        for (const row of value) {
          const name = manifestName + '/rows/' + await hash(table + ':' + row.id);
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
    const writes = [];
    for (const [name, row] of desired.records) {
      if (JSON.stringify(previous.records.get(name)) !== JSON.stringify(row)) writes.push({ update: document(name, row) });
    }
    for (const name of previous.records.keys()) if (!desired.records.has(name)) writes.push({ delete: name });
    writes.push({ update: document(manifestName, { schema: 1, meta: desired.meta, groups: desired.groups }), currentDocument: { updateTime: baseline.updateTime } });
    writes.push({ update: document(base + '/tccdPublic/directory', projection) });
    writes.push({ verify: accessName, currentDocument: { updateTime: accessSnapshot.updateTime } });
    if (writes.length > 450) throw new Error('Save is too large. No records were written.');
    const result = await request('post', base + ':commit', { writes });
    const updateTime = result?.writeResults?.[writes.length - 3]?.updateTime;
    snapshotCache.current = updateTime ? { state: JSON.parse(JSON.stringify(state)), updateTime } : null;
  }
  return { access, revision, publicRevision, load, save };
}
