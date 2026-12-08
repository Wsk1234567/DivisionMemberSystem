const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const crypto = require('node:crypto');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('scheduled public sync detects Firestore writes even without SYNC_PENDING', () => {
  const values = new Map([['PUBLISHED_REVISION', '1']]);
  const sandbox = vm.createContext({ console: { warn() {} } });
  vm.runInContext(read('apps-script/admin/Code.gs'), sandbox);
  sandbox.properties_ = () => ({ getProperty: key => values.has(key) ? values.get(key) : null });
  sandbox.firestoreEnabled_ = () => true;
  sandbox.TCCDFirestoreStore = { revision: () => 3 };
  sandbox.withLock_ = operation => operation();
  sandbox.loadState_ = () => ({ revision: 3 });
  let calls = 0;
  sandbox.sync_ = state => { calls += 1; values.set('PUBLISHED_REVISION', String(state.revision)); return { ok: true }; };
  sandbox.syncPendingPublicDirectory_();
  assert.equal(calls, 1);
  sandbox.syncPendingPublicDirectory_();
  assert.equal(calls, 1);
});
test('scheduled public sync skips the full load when the fast service already published', () => {
  const values = new Map([['PUBLISHED_REVISION', '1']]);
  const sandbox = vm.createContext({ console: { warn() {} } });
  vm.runInContext(read('apps-script/admin/Code.gs'), sandbox);
  sandbox.properties_ = () => ({ getProperty: key => values.has(key) ? values.get(key) : null, setProperty: (key, value) => values.set(key, value) });
  sandbox.firestoreEnabled_ = () => true;
  let published = 3;
  sandbox.TCCDFirestoreStore = { revision: () => 3, publicRevision: () => published };
  sandbox.withLock_ = operation => operation();
  let loads = 0;
  sandbox.loadState_ = () => { loads += 1; return { revision: 3 }; };
  sandbox.sync_ = state => { values.set('PUBLISHED_REVISION', String(state.revision)); return { ok: true }; };
  sandbox.syncPendingPublicDirectory_();
  assert.equal(loads, 0);
  assert.equal(values.get('PUBLISHED_REVISION'), '3');
  values.set('PUBLISHED_REVISION', '1'); published = 2;
  sandbox.syncPendingPublicDirectory_();
  assert.equal(loads, 1, 'an unpublished revision still loads and publishes');
  values.set('SYNC_PENDING', '3'); published = 3;
  sandbox.syncPendingPublicDirectory_();
  assert.equal(loads, 2, 'a failed Apps Script publish is always retried');
});
test('public cache reduces Sheet reads but checks the current marker on every query', () => {
  const cache = new Map();
  let reads = 0, revision = 1;
  const sandbox = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'public-only' }) },
    CacheService: { getScriptCache: () => ({ get: key => cache.get(key), put: (key, value) => cache.set(key, value) }) },
    Sheets: { Spreadsheets: { Values: { get: (id, range) => {
      reads++;
      if (range.startsWith('Manifest')) return { values: [['0', revision]] };
      return { values: [['KPT:' + JSON.stringify({ revision, updatedAt: '', members: [{ name: 'Example ' + revision, sjamId: '001', status: 'Active', ic: 'PRIVATE', awards: [] }] })]] };
    } } } }
  };
  vm.createContext(sandbox); vm.runInContext(read('apps-script/public/Code.gs'), sandbox);
  assert.equal(sandbox.publicPayload_().members[0].name, 'Example 1');
  assert.equal(reads, 3);
  assert.equal(sandbox.publicPayload_().members[0].name, 'Example 1');
  assert.equal(reads, 4);
  revision = 2;
  assert.equal(sandbox.publicPayload_().members[0].name, 'Example 2');
  assert.equal(reads, 7);
  assert.doesNotMatch(JSON.stringify([...cache.values()]), /PRIVATE|ic/);
});
test('private-only changes skip public rewrite; visible changes still publish', () => {
  const values = new Map(), sandbox = { Utilities: { computeDigest() {} }, KPT: { projectPublic: state => ({ schema: 1, revision: state.revision, updatedAt: '', members: state.members }) }, SpreadsheetApp: { flush() {} } };
  vm.createContext(sandbox); vm.runInContext(read('apps-script/admin/Code.gs'), sandbox);
  sandbox.properties_ = () => ({ getProperty: key => values.get(key), setProperty: (key, value) => values.set(key, value), deleteProperty: key => values.delete(key) });
  sandbox.configuration_ = () => ({ publicId: 'public-only' });
  sandbox.liveHash_ = value => crypto.createHash('sha256').update(value).digest('hex');
  sandbox.book_ = () => ({ getSheetByName: () => ({ getRange: () => ({ getValue: () => '0', setValues() {} }) }) });
  let writes = 0; sandbox.writeSlot_ = () => { writes++; };
  const state = { revision: 1, members: [{ name: 'Example', sjamId: '', status: 'Active', awards: [] }] };
  assert.equal(sandbox.sync_(state).ok, true); assert.equal(writes, 1);
  state.revision++;
  assert.equal(sandbox.sync_(state).unchanged, true); assert.equal(writes, 1);
  state.members[0].name = 'Updated'; state.revision++;
  assert.equal(sandbox.sync_(state).ok, true); assert.equal(writes, 2);
  sandbox.writeSlot_ = () => { throw new Error('Unavailable'); };
  state.members[0].name = 'Retry'; state.revision++;
  assert.equal(sandbox.sync_(state).ok, false);
  assert.equal(values.get('SYNC_PENDING'), String(state.revision));
});
test('Apps Script refuses unknown package accounts from PACKAGE_EMAILS without a full load', () => {
  const values = new Map();
  const sandbox = vm.createContext({ console: { warn() {} } });
  vm.runInContext(read('apps-script/admin/Code.gs'), sandbox);
  sandbox.properties_ = () => ({ getProperty: key => values.has(key) ? values.get(key) : null, setProperty: (key, value) => values.set(key, value) });
  let loads = 0;
  const state = { DocPackages: [
    { id: 'p1', ocEmail: 'OC@Example.test', osEmail: 'os@example.test', otEmail: '' },
    { id: 'p2', archived: true, ocEmail: 'old@example.test' }
  ] };
  sandbox.loadState_ = () => { loads += 1; return state; };
  // First use builds the list once from records.
  assert.equal(sandbox.isPackageRoleEmail_('stranger@example.test'), false);
  assert.equal(values.get('PACKAGE_EMAILS'), JSON.stringify(['oc@example.test', 'os@example.test']));
  const afterBuild = loads;
  // Later strangers are refused with no load at all.
  assert.equal(sandbox.isPackageRoleEmail_('stranger@example.test'), false);
  assert.equal(sandbox.isPackageRoleEmail_('old@example.test'), false);
  assert.equal(loads, afterBuild);
  // Listed emails still confirm against the records.
  assert.equal(sandbox.isPackageRoleEmail_('os@example.test'), true);
  // A commit that changes packages refreshes the list.
  assert.equal(sandbox.rememberPackageEmails_({ DocPackages: [{ id: 'p3', otEmail: 'ot@example.test' }] }), true);
  assert.equal(values.get('PACKAGE_EMAILS'), JSON.stringify(['ot@example.test']));
  assert.equal(sandbox.rememberPackageEmails_({ DocPackages: [{ id: 'p3', otEmail: 'ot@example.test' }] }), false);
});
