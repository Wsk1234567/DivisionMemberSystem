const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
function fixture() {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/admin/FirestoreStore.gs'), 'utf8'), context);
  const documents = new Map(), commits = [];
  let clock = 0;
  function request(method, name, body) {
    if (method === 'get') return documents.get(name) || null;
    if (name.endsWith(':batchGet')) return body.documents.map(key => documents.has(key) ? { found: documents.get(key) } : { missing: key });
    for (const write of body.writes) {
      const previous = documents.get(write.update?.name || write.delete || write.verify);
      if (write.currentDocument?.exists === false && previous) throw new Error('Conflict');
      if (write.currentDocument?.updateTime && write.currentDocument.updateTime !== previous?.updateTime) throw new Error('Conflict');
    }
    commits.push(body.writes);
    for (const write of body.writes) {
      if (write.delete) documents.delete(write.delete);
      else if (write.update) documents.set(write.update.name, { ...write.update, updateTime: String(++clock) });
    }
    return {};
  }
  const make = (manifestSchema) => context.TCCDFirestoreStore.create({
    projectId: 'test-project', request, manifestSchema, validate: state => assert.equal(state.schema, 1),
    hash: value => crypto.createHash('sha256').update(value).digest('hex'),
    byteLength: value => Buffer.byteLength(value)
  });
  return { make, commits, documents };
}
// Writes other than the packed snapshot parts (tccdPrivate/state/snapshot/pN).
const recordWrites = writes => writes.filter(write => !/\/state\/snapshot\/p\d+$/.test(write.update?.name || ''));
const sample = () => ({ schema: 1, revision: 0, Members: [{ id: 'STU-1', version: 1, name: 'Fictional', ic: 'PRIVATE-EXAMPLE' }], Duty: [], audit: [] });
test('Firestore stores private records separately and round trips without changing identifiers', () => {
  const f = fixture(), store = f.make(), state = sample();
  store.initialize(state);
  assert.deepEqual(JSON.parse(JSON.stringify(store.load())), state);
  assert.equal(recordWrites(f.commits[0]).length, 2);
  assert.ok([...f.documents.keys()].every(key => !key.includes('PRIVATE-EXAMPLE')));
  assert.throws(() => store.initialize(state), /Conflict/);
});
test('Firestore writes only changed records and the manifest atomically', () => {
  const f = fixture(), store = f.make(); store.initialize(sample());
  const loaded = store.load(); loaded.revision++; loaded.audit.push('sample action');
  store.save(loaded);
  assert.equal(recordWrites(f.commits[1]).length, 1);
  const changed = store.load(); changed.Members[0].version++; changed.Members[0].name = 'Changed';
  store.save(changed);
  assert.equal(recordWrites(f.commits[2]).length, 2);
});
test('concurrent Firestore saves conflict without replacing the winning data', () => {
  const f = fixture(), first = f.make(), second = f.make(); first.initialize(sample());
  const left = first.load(), right = second.load();
  left.Members[0].name = 'First'; right.Members[0].name = 'Second';
  first.save(left);
  assert.throws(() => second.save(right), /Conflict/);
  assert.equal(first.load().Members[0].name, 'First');
});
test('Firestore refuses an uninitialized store and oversized atomic changes', () => {
  const f = fixture(), store = f.make();
  assert.throws(() => store.load(), /not initialized/);
  const state = sample(); state.Members = Array.from({ length: 451 }, (_, index) => ({ id: 'M-' + index }));
  assert.throws(() => store.initialize(state), /too large/);
  assert.equal(f.documents.size, 0);
});
test('removed records are deleted in the same commit as the manifest', () => {
  const f = fixture(), store = f.make(); store.initialize(sample());
  const state = store.load(); state.Members = []; store.save(state);
  assert.equal(f.commits[1].filter(write => write.delete).length, 1);
  assert.equal(store.load().Members.length, 0);
});

test('public synchronization refuses an older private revision', () => {
  const f = fixture(), store = f.make();
  store.initialize(sample());
  store.publish({ revision: 0, members: [] });
  assert.ok(f.commits.at(-1).some(write => write.verify));
  const state = store.load(); state.revision = 1; store.save(state);
  assert.throws(() => store.publish({ revision: 0, members: [] }), /Conflict/);
  store.publish({ revision: 1, members: [] });
});

const manifestKey = 'projects/test-project/databases/(default)/documents/tccdPrivate/state';
const manifestOf = f => JSON.parse(f.documents.get(manifestKey).fields.json.stringValue);
test('manifest schema 2 stores short hashes and both schemas read each other', () => {
  const f = fixture(), wide = f.make(1), short = f.make(2), state = sample();
  state.Members = Array.from({ length: 40 }, (_, index) => ({ id: 'STU-' + index, version: 1, name: 'Fictional ' + index }));
  wide.initialize(state);
  const before = manifestOf(f);
  assert.equal(before.schema, 1);
  const loaded = short.load(); loaded.revision++; short.save(loaded);
  const after = manifestOf(f);
  assert.equal(after.schema, 2);
  assert.ok(after.groups.Members.every(entry => /^[0-9a-f]{64}$/.test(entry)));
  assert.ok(JSON.stringify(after.groups).length < JSON.stringify(before.groups).length / 2);
  assert.equal(recordWrites(f.commits.at(-1)).length, 1, 'switching schema rewrites only the manifest');
  assert.deepEqual(JSON.parse(JSON.stringify(wide.load())).Members, state.Members);
  const again = wide.load(); again.revision++; wide.save(again);
  assert.equal(manifestOf(f).schema, 1);
  assert.equal(short.load().Members.length, 40);
});
test('manifest entries that are not record references are refused', () => {
  const f = fixture(), store = f.make(2); store.initialize(sample());
  const doc = f.documents.get(manifestKey), data = JSON.parse(doc.fields.json.stringValue);
  data.groups.Members = ['../../tccdPublic/directory'];
  f.documents.set(manifestKey, { ...doc, fields: { json: { stringValue: JSON.stringify(data) } }, updateTime: 'x' });
  assert.throws(() => store.load(), /Invalid Firestore record reference/);
});
test('publicRevision reads only the public directory document', () => {
  const f = fixture(), store = f.make();
  store.initialize(sample());
  assert.equal(store.publicRevision(), -1);
  store.publish({ revision: 0, members: [] });
  assert.equal(store.publicRevision(), 0);
});
