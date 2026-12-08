var TCCDFirestoreStore = (function () {
  function create(options) {
    if (!/^[-a-z0-9]+$/.test(options.projectId || '')) throw new Error('Set a valid FIRESTORE_PROJECT_ID.');
    const base = 'projects/' + options.projectId + '/databases/(default)/documents';
    const root = base + '/tccdPrivate';
    const manifestName = root + '/state';
    const rowPrefix = root + '/state/rows/';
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
    function document(name, value) {
      const json = JSON.stringify(value);
      if (options.byteLength(json) > 850000) throw new Error('Firestore record is too large. Save was not applied.');
      return { name, fields: { json: { stringValue: json } } };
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
            const name = rowPrefix + options.hash(key + ':' + row.id);
            if (Object.prototype.hasOwnProperty.call(records, name)) throw new Error('Duplicate migration record.');
            groups[key].push(name);
            records[name] = row;
          });
        } else meta[key] = value;
      });
      return { meta, groups, records };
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
          baseline = { state: JSON.parse(JSON.stringify(cached)), updateTime: manifest.updateTime };
          return cached;
        }
        const groups = {};
        Object.keys(manifest.data.groups).forEach(key => { groups[key] = manifest.data.groups[key].map(entry => recordName(entry, schema)); });
        const names = Object.keys(groups).reduce((all, key) => all.concat(groups[key]), []);
        const rows = {};
        for (let start = 0; start < names.length; start += 100) {
          const response = options.request('post', base + ':batchGet', { documents: names.slice(start, start + 100) });
          if (!Array.isArray(response)) throw new Error('Invalid Firestore batch read.');
          response.forEach(item => { if (item.found) rows[item.found.name] = decode(item.found); });
        }
        const latest = getManifest();
        if (!latest || latest.updateTime !== manifest.updateTime) continue;
        const state = Object.assign({}, manifest.data.meta);
        Object.keys(groups).forEach(key => {
          state[key] = groups[key].map(name => {
            if (!Object.prototype.hasOwnProperty.call(rows, name)) throw new Error('Firestore record missing. Do not initialize or restore without review.');
            return rows[name];
          });
        });
        options.validate(state);
        baseline = { state: JSON.parse(JSON.stringify(state)), updateTime: manifest.updateTime };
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
      const writes = [];
      Object.keys(next.records).forEach(name => {
        if (JSON.stringify(next.records[name]) !== JSON.stringify(previous.records[name])) {
          writes.push({ update: document(name, next.records[name]) });
        }
      });
      Object.keys(previous.records).forEach(name => {
        if (!Object.prototype.hasOwnProperty.call(next.records, name)) writes.push({ delete: name });
      });
      writes.push({
        update: document(manifestName, { schema: writeSchema, meta: next.meta, groups: manifestGroups(next.groups) }),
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
        { update: document(base + '/tccdPublic/directory', payload) },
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
      }
    };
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
  return { create, enabled, load: () => instance().load(), revision: () => instance().revision(), publicRevision: () => instance().publicRevision(), configure: config => instance().configure(config), save: state => instance().save(state), initialize: state => instance().initialize(state), publish: payload => instance().publish(payload) };
})();
