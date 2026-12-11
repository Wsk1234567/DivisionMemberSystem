// Packed snapshot: every save also stores the whole state in a few parts documents, so
// a reader without a matching cache (a new Worker isolate, an evicted Apps Script cache,
// or after the other side saved) reads a few documents instead of one per record.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const domain = require('../src/domain.js');
const copy = value => JSON.parse(JSON.stringify(value));
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const base = 'projects/fake-project/databases/(default)/documents';
const manifestKey = base + '/tccdPrivate/state';
const partKey = index => manifestKey + '/snapshot/p' + index;

function firestore() {
  const documents = new Map();
  const reads = { documents: 0 };
  let clock = 0;
  function request(method, name, body) {
    if (method === 'get') { reads.documents += 1; return copy(documents.get(name) || null); }
    if (name.endsWith(':batchGet')) {
      reads.documents += body.documents.length;
      return body.documents.map(key => documents.has(key) ? { found: copy(documents.get(key)) } : { missing: key });
    }
    if (body.writes.length > 450) throw new Error('over the Firestore write cap');
    for (const write of body.writes) {
      const key = write.update?.name || write.delete || write.verify;
      const current = documents.get(key);
      if (write.currentDocument?.exists === false && current) throw new Error('Conflict');
      if (write.currentDocument?.updateTime && write.currentDocument.updateTime !== current?.updateTime) throw new Error('Conflict');
    }
    for (const write of body.writes) {
      if (write.delete) documents.delete(write.delete);
      else if (write.update) documents.set(write.update.name, { ...copy(write.update), updateTime: String(++clock) });
    }
    return { writeResults: body.writes.map(write => ({ updateTime: documents.get(write.update?.name || write.verify)?.updateTime })) };
  }
  return { documents, reads, request };
}
function appsScriptStore(f, options = {}) {
  const sandbox = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/admin/FirestoreStore.gs'), 'utf8'), sandbox);
  return sandbox.TCCDFirestoreStore.create({ projectId: 'fake-project', request: f.request, hash: sha, byteLength: value => Buffer.byteLength(value), validate: domain.validateState, ...options });
}
async function workerStore(f, options = {}) {
  const { createFastDataStore } = await import('../src/fast-data-store.mjs');
  return createFastDataStore({ projectId: 'fake-project', request: f.request, hash: async value => sha(value), byteLength: value => Buffer.byteLength(value), validate: domain.validateState, snapshotCache: {}, ...options });
}
// About the live shape: members, many attendance rows (member x activity), Duty Records.
function bigState(members = 60, activities = 40) {
  const state = domain.empty();
  state.revision = 1;
  state.sequence = members + 1;
  state.Members = Array.from({ length: members }, (_, i) => ({ id: 'STU-' + String(i + 1).padStart(6, '0'), version: 1, name: '虚构学生 ' + i + ' 🙂', ic: '', sjamId: 'F-' + i, race: 'Cina', form: 'Form 1', joined: '2020-01-01', status: 'Active' }));
  state.Activities = Array.from({ length: activities }, (_, i) => ({ id: 'ACT-' + i, version: 1, name: 'Fictional DIM ' + i, date: '2026-01-' + String((i % 28) + 1).padStart(2, '0'), tags: ['DIM'], year: 2026 }));
  state.Attendance = [];
  for (const activity of state.Activities) for (const member of state.Members) state.Attendance.push({ id: 'ATT-' + activity.id + '-' + member.id, version: 1, activityId: activity.id, memberId: member.id, present: true });
  return state;
}
const rowCount = state => Object.values(state).filter(Array.isArray).reduce((sum, rows) => sum + rows.length, 0);
async function seed(f, state) {
  // Seed through the Apps Script store in chunks below the 450-write cap.
  const store = appsScriptStore(f);
  const first = copy(state); first.Attendance = [];
  store.initialize(first);
  for (let start = 0; start < state.Attendance.length; start += 400) {
    const next = store.load();
    next.Attendance = state.Attendance.slice(0, start + 400);
    store.save(next);
  }
}

test('a cold reader loads from the packed snapshot with a few reads instead of one per record', async () => {
  const f = firestore();
  const state = bigState();
  await seed(f, state);
  assert.ok(rowCount(state) > 2000);
  const manifest = JSON.parse(f.documents.get(manifestKey).fields.json.stringValue);
  assert.equal(manifest.snap.v, 1);
  assert.match(manifest.snap.id, /^[0-9a-f]{64}$/);
  // Apps Script with no CacheService entry.
  let before = f.reads.documents;
  const viaScript = appsScriptStore(f).load();
  const scriptReads = f.reads.documents - before;
  // A new Worker isolate (empty in-memory cache).
  before = f.reads.documents;
  const viaWorker = (await (await workerStore(f)).load()).state;
  const workerReads = f.reads.documents - before;
  // The rows remain the source of truth: a reader that ignores the snapshot reads every row.
  before = f.reads.documents;
  const viaRows = appsScriptStore(f, { packedSnapshots: false }).load();
  const rowReads = f.reads.documents - before;
  if (process.env.SHOW_READS) console.log({ rows: rowCount(state), scriptReads, workerReads, rowReads });
  assert.ok(scriptReads <= 2 + manifest.snap.parts, 'Apps Script cold load read ' + scriptReads);
  assert.ok(workerReads <= 2 + manifest.snap.parts, 'Worker cold load read ' + workerReads);
  assert.ok(rowReads > 2000);
  assert.equal(JSON.stringify(viaScript), JSON.stringify(viaRows), 'same data and key order as a row read');
  assert.equal(JSON.stringify(viaWorker), JSON.stringify(viaRows));
  assert.equal(viaScript.Members[3].name, '虚构学生 3 🙂');
});

test('a Worker save writes a snapshot Apps Script reads, and the reverse, staying equal to the rows', async () => {
  const f = firestore();
  await seed(f, bigState(30, 10));
  const worker = await workerStore(f);
  const loaded = await worker.load();
  const next = copy(loaded.state);
  next.Attendance[5].present = false; next.Attendance[5].version += 1; next.revision += 1;
  await worker.save(loaded, next, { schema: 1, revision: next.revision, members: [] }, { updateTime: undefined });
  const script = appsScriptStore(f);
  const before = f.reads.documents;
  const read = script.load();
  assert.ok(f.reads.documents - before <= 4, 'read ' + (f.reads.documents - before));
  assert.equal(read.Attendance[5].present, false);
  assert.equal(JSON.stringify(read), JSON.stringify(appsScriptStore(f, { packedSnapshots: false }).load()));
  read.Members[0].name = 'Changed on Apps Script'; read.revision += 1;
  script.save(read);
  const fresh = await workerStore(f);
  const again = (await fresh.load()).state;
  assert.equal(again.Members[0].name, 'Changed on Apps Script');
  assert.equal(JSON.stringify(again), JSON.stringify(appsScriptStore(f, { packedSnapshots: false }).load()));
});

test('missing, foreign or tampered parts fall back to reading the rows', async () => {
  const f = firestore();
  await seed(f, bigState(10, 5));
  const truth = JSON.stringify(appsScriptStore(f, { packedSnapshots: false }).load());
  const part = f.documents.get(partKey(0));
  // Tampered text: hash no longer matches.
  f.documents.set(partKey(0), { ...part, fields: { ...part.fields, data: { stringValue: part.fields.data.stringValue.replace('Fictional', 'Tampered!') } } });
  assert.equal(JSON.stringify(appsScriptStore(f).load()), truth);
  assert.equal(JSON.stringify((await (await workerStore(f)).load()).state), truth);
  // A part from another save (different id).
  f.documents.set(partKey(0), { ...part, fields: { ...part.fields, id: { stringValue: 'f'.repeat(64) } } });
  assert.equal(JSON.stringify(appsScriptStore(f).load()), truth);
  assert.equal(JSON.stringify((await (await workerStore(f)).load()).state), truth);
  // Missing part.
  f.documents.delete(partKey(0));
  const before = f.reads.documents;
  assert.equal(JSON.stringify(appsScriptStore(f).load()), truth);
  assert.ok(f.reads.documents - before > 50, 'fell back to the rows');
  assert.equal(JSON.stringify((await (await workerStore(f)).load()).state), truth);
});

test('a save close to the 450-write cap skips the snapshot instead of failing', async () => {
  const f = firestore();
  const store = appsScriptStore(f);
  const state = domain.empty();
  store.initialize(state);
  const next = store.load();
  next.Members = Array.from({ length: 449 }, (_, i) => ({ id: 'M-' + i, version: 1, name: 'Fictional ' + i, status: 'Active' }));
  store.save(next);
  const manifest = JSON.parse(f.documents.get(manifestKey).fields.json.stringValue);
  assert.equal(manifest.snap, undefined, 'no snapshot when it would not fit in the commit');
  assert.equal(appsScriptStore(f).load().Members.length, 449);
  const worker = await workerStore(f);
  const loaded = await worker.load();
  const more = copy(loaded.state); more.Members[0].name = 'Changed';
  await worker.save(loaded, more, { schema: 1, revision: 0, members: [] }, { updateTime: undefined });
  assert.ok(JSON.parse(f.documents.get(manifestKey).fields.json.stringValue).snap, 'the next small save writes it again');
});

test('parts never split a surrogate pair and both sides split the same way', async () => {
  const sandbox = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/admin/FirestoreStore.gs'), 'utf8'), sandbox);
  const { splitSnap, SNAP_PART_CHARS } = await import('../src/fast-data-store.mjs');
  const text = 'a'.repeat(SNAP_PART_CHARS - 1) + '🙂' + '中'.repeat(SNAP_PART_CHARS) + 'end';
  const parts = splitSnap(text);
  assert.equal(parts.join(''), text);
  for (const part of parts) {
    assert.ok(part.length <= SNAP_PART_CHARS);
    assert.ok(Buffer.byteLength(part) <= 800000);
    assert.doesNotMatch(part, /^[\udc00-\udfff]|[\ud800-\udbff]$/);
  }
  assert.deepEqual([...sandbox.TCCDFirestoreStore.splitSnap(text)], parts);
});
