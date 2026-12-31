var TCCDFirestoreStore = (function () {
  function create(options) {
    if (!/^[-a-z0-9]+$/.test(options.projectId || '')) throw new Error('Set a valid FIRESTORE_PROJECT_ID.');
    const base = 'projects/' + options.projectId + '/databases/(default)/documents';
    const root = base + '/tccdPrivate';
    const manifestName = root + '/state';
    const rowPrefix = root + '/state/rows/';
    const snapPrefix = root + '/state/snapshot/p';
    const packedSnapshots = options.packedSnapshots !== false;
    // Manifest schema 1 lists every record by its full document path (~137 bytes each),
    // which caps a store at roughly 6,000 records under the 850 KB guard. Schema 2 lists
    // only the 64-character hash. Both are always readable; schema 2 is written only
    // when the Owner turns it on (MANIFEST_SCHEMA=2) after every reader is updated.
    const writeSchema = options.manifestSchema === 2 ? 2 : 1;
    function recordName(entry, schema) {
      if (schema === 2) {
        if (typeof entry !== 'string' || !/^[0-9a-f]{64}$/.test(entry)) throw new Error('Invalid Firestore record reference.');
        return rowPrefix + entry;
      }
      if (typeof entry !== 'string' || entry.indexOf(rowPrefix) !== 0) throw new Error('Invalid Firestore record reference.');
      return entry;
    }
    function manifestGroups(groups) {
      if (writeSchema === 1) return groups;
      const short = {};
      Object.keys(groups).forEach(key => { short[key] = groups[key].map(name => name.slice(rowPrefix.length)); });
      return short;
    }
    let baseline = null;
    // Row names are SHA-256 of "Table:id"; a save lays out both the baseline and the
    // next state, so remember each name for the rest of this execution.
    const names = new Map();
    function rowName(key, id) {
      const material = key + ':' + id;
      let name = names.get(material);
      if (!name) { name = rowPrefix + options.hash(material); names.set(material, name); }
      return name;
    }
    // Optional snapshot cache keyed by the manifest updateTime. Every save rewrites the
    // manifest, so a matching updateTime means the cached rows are exactly the stored
    // rows: a hit costs 1 document read instead of one read per record.
    const snapshots = options.cache || null;
    function cachedState(updateTime) {
      if (!snapshots || !updateTime) return null;
      try { const text = snapshots.get(updateTime); return text ? JSON.parse(text) : null; } catch (error) { return null; }
    }
    function rememberState(updateTime, state) {
      if (!snapshots || !updateTime) return;
      try { snapshots.put(updateTime, JSON.stringify(state)); } catch (error) { /* cache is best-effort */ }
    }
    // The newest snapshot this script holds, even when another writer (the fast data
    // service) has saved since. Its change log then names the few rows to read again.
    function previousState(updateTime) {
      if (!snapshots || typeof snapshots.latest !== 'function') return null;
      try {
        const key = snapshots.latest();
        if (!key || key === updateTime) return null;
        const text = snapshots.get(key);
        return text ? { updateTime: key, state: JSON.parse(text) } : null;
      } catch (error) { return null; }
    }
    function document(name, value) {
      const json = JSON.stringify(value);
      if (options.byteLength(json) > 850000) throw new Error('Firestore record is too large. Save was not applied.');
      return { name, fields: { json: { stringValue: json } } };
    }
    // Public directory document. Announcements sit in a field of their own, so the homepage
    // reads only them (field mask) and not the whole member list. Keep in step with fast-data-store.mjs.
    function publicDocument(projection) {
      const directory = Object.assign({}, projection);
      delete directory.announcements;
      const row = document(base + '/tccdPublic/directory', directory);
      row.fields.announcements = { stringValue: JSON.stringify(projection.announcements || []) };
      return row;
    }
    function decode(row) {
      if (!row || !row.fields || !row.fields.json || typeof row.fields.json.stringValue !== 'string') throw new Error('Invalid Firestore state.');
      return JSON.parse(row.fields.json.stringValue);
    }
    function layout(state) {
      const meta = {}, groups = {}, records = {};
      Object.keys(state).forEach(key => {
        const value = state[key];
        if (Array.isArray(value) && value.length && value.every(row => row && typeof row.id === 'string' && row.id)) {
          groups[key] = [];
          value.forEach(row => {
            const name = rowName(key, row.id);
            if (Object.prototype.hasOwnProperty.call(records, name)) throw new Error('Duplicate migration record.');
            groups[key].push(name);
            records[name] = row;
          });
        } else meta[key] = value;
      });
      return { meta, groups, records };
    }
    // Packed snapshot: see SNAP_PART_CHARS below and fast-data-store.mjs (keep in step).
    // Returns the state stored in the parts named by snap, or null when any part is
    // missing, belongs to another save, or does not match its hash.
    function readSnap(snap) {
      try {
        const documents = [];
        for (let i = 0; i < snap.parts; i++) documents.push(snapPrefix + i);
        const response = options.request('post', base + ':batchGet', { documents });
        if (!Array.isArray(response)) return null;
        const parts = {};
        response.forEach(item => { if (item.found) parts[item.found.name] = item.found.fields || {}; });
        let text = '';
        for (let i = 0; i < snap.parts; i++) {
          const fields = parts[documents[i]];
          if (!fields || !fields.id || fields.id.stringValue !== snap.id || !fields.part || Number(fields.part.integerValue) !== i
            || !fields.data || typeof fields.data.stringValue !== 'string') return null;
          text += fields.data.stringValue;
        }
        if (options.hash(text) !== snap.id) return null;
        const state = JSON.parse(text);
        return state && typeof state === 'object' ? state : null;
      } catch (error) { return null; }
    }
    function packSnap(state) {
      if (!packedSnapshots) return null;
      const text = JSON.stringify(state);
      const pieces = splitSnap(text);
      if (pieces.length > SNAP_MAX_PARTS) return null;
      const id = options.hash(text);
      const writes = pieces.map((data, index) => ({ update: { name: snapPrefix + index, fields: {
        id: { stringValue: id }, part: { integerValue: String(index) }, parts: { integerValue: String(pieces.length) }, data: { stringValue: data }
      } } }));
      return { snap: { v: 1, id, parts: pieces.length }, writes };
    }
    function getManifest() {
      const result = options.request('get', manifestName);
      if (result === null) return null;
      return { data: decode(result), updateTime: result.updateTime };
    }
    function load() {
      for (let attempt = 0; attempt < 3; attempt++) {
        const manifest = getManifest();
        if (!manifest) throw new Error('Firestore is not initialized. No fallback to old Sheets was performed.');
        const schema = manifest.data.schema;
        if ((schema !== 1 && schema !== 2) || !manifest.data.meta || !manifest.data.groups) throw new Error('Unsupported Firestore storage schema.');
        const cached = cachedState(manifest.updateTime);
        if (cached) {
          options.validate(cached);
          baseline = { state: JSON.parse(JSON.stringify(cached)), updateTime: manifest.updateTime, log: manifest.data.log };
          return cached;
        }
        const groups = {};
        Object.keys(manifest.data.groups).forEach(key => { groups[key] = manifest.data.groups[key].map(entry => recordName(entry, schema)); });
        const names = Object.keys(groups).reduce((all, key) => all.concat(groups[key]), []);
        const rows = {};
        // Delta read: when the change log links our newest snapshot to this manifest,
        // read only the rows written since then instead of every record.
        let known = null, wanted = names;
        const previous = previousState(manifest.updateTime);
        const changed = previous && changedSince(manifest.data.log, previous.updateTime);
        if (changed) {
          known = layout(previous.state).records;
          wanted = names.filter(name => !Object.prototype.hasOwnProperty.call(known, name) || changed.has(name.slice(rowPrefix.length)));
          wanted.forEach(name => { delete known[name]; });
        }
        // The packed snapshot costs snap.parts reads; use it unless the delta is even smaller.
        const snap = manifest.data.snap;
        if (packedSnapshots && validSnap(snap) && wanted.length > snap.parts) {
          const stored = readSnap(snap);
          // Same shape and key order as a row read: meta from the manifest, then each
          // group, whose length must match the manifest.
          let packed = null;
          if (stored && Object.keys(groups).every(key => Array.isArray(stored[key]) && stored[key].length === groups[key].length)) {
            packed = Object.assign({}, JSON.parse(JSON.stringify(manifest.data.meta)));
            Object.keys(groups).forEach(key => { packed[key] = stored[key]; });
          }
          if (packed) {
            options.validate(packed);
            baseline = { state: JSON.parse(JSON.stringify(packed)), updateTime: manifest.updateTime, log: manifest.data.log };
            rememberState(manifest.updateTime, packed);
            return packed;
          }
        }
        for (let start = 0; start < wanted.length; start += 100) {
          const response = options.request('post', base + ':batchGet', { documents: wanted.slice(start, start + 100) });
          if (!Array.isArray(response)) throw new Error('Invalid Firestore batch read.');
          response.forEach(item => { if (item.found) rows[item.found.name] = decode(item.found); });
        }
        const latest = getManifest();
        if (!latest || latest.updateTime !== manifest.updateTime) continue;
        const state = Object.assign({}, manifest.data.meta);
        Object.keys(groups).forEach(key => {
          state[key] = groups[key].map(name => {
            if (Object.prototype.hasOwnProperty.call(rows, name)) return rows[name];
            if (known && Object.prototype.hasOwnProperty.call(known, name)) return known[name];
            throw new Error('Firestore record missing. Do not initialize or restore without review.');
          });
        });
        options.validate(state);
        baseline = { state: JSON.parse(JSON.stringify(state)), updateTime: manifest.updateTime, log: manifest.data.log };
        rememberState(manifest.updateTime, state);
        return state;
      }
      throw new Error('Conflict: data kept changing. Reload before retrying.');
    }
    function write(state, initializing) {
      options.validate(state);
      if (!initializing && !baseline) throw new Error('Load Firestore state before saving.');
      const next = layout(state);
      const previous = initializing ? { records: {} } : layout(baseline.state);
      const writes = [], written = [];
      Object.keys(next.records).forEach(name => {
        if (JSON.stringify(next.records[name]) !== JSON.stringify(previous.records[name])) {
          writes.push({ update: document(name, next.records[name]) });
          written.push(name.slice(rowPrefix.length));
        }
      });
      Object.keys(previous.records).forEach(name => {
        if (!Object.prototype.hasOwnProperty.call(next.records, name)) writes.push({ delete: name });
      });
      let packed = packSnap(state);
      if (packed && writes.length + packed.writes.length + 1 > 450) packed = null;
      if (packed) packed.writes.forEach(item => writes.push(item));
      writes.push({
        update: document(manifestName, Object.assign({ schema: writeSchema, meta: next.meta, groups: manifestGroups(next.groups) },
          initializing ? {} : { log: appendLog(baseline.log, baseline.updateTime, written) }, packed ? { snap: packed.snap } : {})),
        currentDocument: initializing ? { exists: false } : { updateTime: baseline.updateTime }
      });
      if (writes.length > 450) throw new Error('Change is too large for one atomic save. No records were written; split the import.');
      const result = options.request('post', base + ':commit', { writes });
      baseline = null;
      // The manifest is the last write; its updateTime is the key the next load will see.
      const results = result && Array.isArray(result.writeResults) ? result.writeResults : [];
      const last = results[results.length - 1];
      rememberState(last && last.updateTime, state);
    }
    function publish(payload) {
      const manifest = getManifest();
      if (!manifest || manifest.data.meta.revision !== payload.revision) throw new Error('Conflict: public data changed. Retry public sync.');
      options.request('post', base + ':commit', { writes: [
        { update: publicDocument(payload) },
        { verify: manifestName, currentDocument: { updateTime: manifest.updateTime } }
      ] });
    }
    function revision() {
      const manifest = getManifest();
      const value = manifest && manifest.data && manifest.data.meta && manifest.data.meta.revision;
      if (!Number.isInteger(value) || value < 0) throw new Error('Invalid Firestore revision.');
      return value;
    }
    // Revision of the published public directory, or -1 when none is published yet.
    // One document read; lets the scheduled sync skip a full load when the fast
    // service already published the same revision in its own save.
    function publicRevision() {
      const row = options.request('get', base + '/tccdPublic/directory');
      if (!row) return -1;
      const value = Number(decode(row).revision);
      return Number.isInteger(value) ? value : -1;
    }
    function configure(config) {
      options.request('post', base + ':commit', { writes: [{ update: document(root + '/fastAccess', config) }] });
    }
    return { load, revision, publicRevision, configure, save: state => write(state, false), initialize: state => write(state, true), publish };
  }
  // CacheService holds at most 100 KB per value, so a snapshot is split into chunks.
  // The cache is private to this script project, like its properties.
  function scriptSnapshotCache_() {
    if (typeof CacheService === 'undefined') return null;
    const cache = CacheService.getScriptCache();
    const CHUNK = 30000;
    const prefix = 'tccdState:';
    return {
      get: function (updateTime) {
        const key = prefix + updateTime;
        const count = Number(cache.get(key + ':n') || 0);
        if (!count) return null;
        const keys = [];
        for (let i = 0; i < count; i++) keys.push(key + ':' + i);
        const parts = cache.getAll(keys);
        let text = '';
        for (let i = 0; i < count; i++) {
          if (typeof parts[key + ':' + i] !== 'string') return null;
          text += parts[key + ':' + i];
        }
        return text;
      },
      put: function (updateTime, text) {
        const key = prefix + updateTime;
        const values = {};
        let count = 0;
        for (let start = 0; start < text.length; start += CHUNK) values[key + ':' + count++] = text.slice(start, start + CHUNK);
        cache.putAll(values, 21600);
        cache.put(key + ':n', String(count), 21600);
        cache.put(prefix + 'latest', updateTime, 21600);
      },
      latest: function () { return cache.get(prefix + 'latest'); }
    };
  }
  // Change log kept in the manifest (outside meta, so older readers ignore it). Each
  // entry is one save: the manifest updateTime it replaced and the row hashes it wrote.
  // Saves are linear (each one is preconditioned on the manifest it replaced), so a
  // reader holding the snapshot at updateTime U needs only the rows of the entry whose
  // prev is U and of every entry after it. A writer without the log breaks the chain,
  // and readers then fall back to a full read. Keep this in step with fast-data-store.mjs.
  const LOG_MAX_ENTRIES = 40, LOG_MAX_ROWS = 400;
  function appendLog(log, prev, rows) {
    let entries = (log && Array.isArray(log.entries) ? log.entries : []).concat([{ prev: String(prev), rows: rows.slice() }]);
    const size = list => list.reduce((sum, entry) => sum + entry.rows.length, 0);
    while (entries.length && (entries.length > LOG_MAX_ENTRIES || size(entries) > LOG_MAX_ROWS)) entries = entries.slice(1);
    return { v: 1, entries };
  }
  function changedSince(log, updateTime) {
    if (!log || log.v !== 1 || !Array.isArray(log.entries) || !updateTime) return null;
    let index = -1;
    for (let i = 0; i < log.entries.length; i++) if (log.entries[i] && log.entries[i].prev === updateTime) { index = i; break; }
    if (index < 0) return null;
    const changed = new Set();
    for (let i = index; i < log.entries.length; i++) {
      const rows = log.entries[i] && log.entries[i].rows;
      if (!Array.isArray(rows)) return null;
      for (let j = 0; j < rows.length; j++) {
        if (typeof rows[j] !== 'string' || !/^[0-9a-f]{64}$/.test(rows[j])) return null;
        changed.add(rows[j]);
      }
    }
    return changed;
  }
  // Every save also stores the whole state as JSON text split over a few parts documents
  // (tccdPrivate/state/snapshot/p0, p1, ...), and the manifest names them as snap
  // {v, id, parts}; id is the SHA-256 of the text, written in the same commit as the
  // manifest. A load that misses CacheService then reads a few parts instead of one
  // document per record. The rows stay the source of truth: a manifest without snap or
  // parts that do not match fall back to the rows. A part holds at most 250,000 UTF-16
  // units (at most 750 KB of UTF-8, under the 1 MiB document limit).
  const SNAP_PART_CHARS = 250000, SNAP_MAX_PARTS = 40;
  function splitSnap(text) {
    const parts = [];
    for (let start = 0; start < text.length;) {
      let end = Math.min(text.length, start + SNAP_PART_CHARS);
      const code = text.charCodeAt(end - 1);
      if (end < text.length && code >= 0xd800 && code <= 0xdbff) end -= 1;
      parts.push(text.slice(start, end));
      start = end;
    }
    return parts.length ? parts : [''];
  }
  function validSnap(snap) {
    return !!snap && snap.v === 1 && typeof snap.id === 'string' && /^[0-9a-f]{64}$/.test(snap.id)
      && Number.isInteger(snap.parts) && snap.parts >= 1 && snap.parts <= SNAP_MAX_PARTS;
  }
  let store;
  function enabled() {
    const value = String(properties_().getProperty('DATA_BACKEND') || 'sheets');
    if (!['sheets', 'firestore'].includes(value)) throw new Error('Unknown DATA_BACKEND. Refusing to guess a datastore.');
    return value === 'firestore';
  }
  function instance() {
    if (store) return store;
    store = create({
      projectId: properties_().getProperty('FIRESTORE_PROJECT_ID'),
      hash: value => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8).map(byte => ('0' + ((byte + 256) % 256).toString(16)).slice(-2)).join(''),
      byteLength: value => Utilities.newBlob(value).getBytes().length,
      validate: state => KPT.validateState(state),
      cache: scriptSnapshotCache_(),
      manifestSchema: String(properties_().getProperty('MANIFEST_SCHEMA') || '1') === '2' ? 2 : 1,
      request: function (method, resource, body) {
        const response = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/' + resource, {
          method, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
          contentType: 'application/json', muteHttpExceptions: true,
          ...(body ? { payload: JSON.stringify(body) } : {})
        });
        const status = response.getResponseCode();
        if (status === 404 && method === 'get') return null;
        if (status === 409 || status === 412) throw new Error('Conflict: Firestore changed. Reload data before saving.');
        if (status === 429) throw new Error('Firestore usage limit reached. Check your last save before retrying.');
        if (status < 200 || status >= 300) throw new Error('Firestore request failed (HTTP ' + status + '). Check IAM and project configuration; no Sheets fallback was used.');
        return JSON.parse(response.getContentText());
      }
    });
    return store;
  }
  return { create, appendLog, changedSince, splitSnap, enabled, load: () => instance().load(), revision: () => instance().revision(), publicRevision: () => instance().publicRevision(), configure: config => instance().configure(config), save: state => instance().save(state), initialize: state => instance().initialize(state), publish: payload => instance().publish(payload) };
})();
