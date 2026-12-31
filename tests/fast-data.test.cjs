const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const domain = require('../src/domain.js');
const copy = value => JSON.parse(JSON.stringify(value));
const hash = async value => crypto.createHash('sha256').update(value).digest('hex');

async function fixture(seed) {
  const { createFastDataStore } = await import('../src/fast-data-store.mjs');
  const { createFastDataCore } = await import('../src/fast-data-core.mjs');
  const sandbox = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/admin/FirestoreStore.gs'), 'utf8'), sandbox);
  const documents = new Map();
  let clock = 0, serial = 0, email = 'sttjjj1234@gmail.com', beforeCommit;
  const reads = { documents: 0 };
  function request(method, name, body) {
    if (method === 'get') { reads.documents += 1; return copy(documents.get(name) || null); }
    if (name.endsWith(':batchGet')) {
      reads.documents += body.documents.length;
      return body.documents.map(name => documents.has(name) ? { found: copy(documents.get(name)) } : { missing: name });
    }
    if (beforeCommit) { const run = beforeCommit; beforeCommit = null; run(); }
    for (const write of body.writes) {
      const name = write.update?.name || write.delete || write.verify;
      const current = documents.get(name);
      if (write.currentDocument?.exists === false && current) throw new Error('Conflict');
      if (write.currentDocument?.updateTime && write.currentDocument.updateTime !== current?.updateTime) throw new Error('Conflict');
    }
    for (const write of body.writes) {
      if (write.delete) documents.delete(write.delete);
      else if (write.update) documents.set(write.update.name, { ...copy(write.update), updateTime: String(++clock) });
    }
    return { writeResults: body.writes.map(write => ({ updateTime: documents.get(write.update?.name || write.verify)?.updateTime })) };
  }
  const backend = sandbox.TCCDFirestoreStore.create({ projectId: 'fake-project', request, hash: value => crypto.createHash('sha256').update(value).digest('hex'), byteLength: value => Buffer.byteLength(value), validate: domain.validateState });
  const state = domain.empty();
  state.serviceApplications = [{ id: 'private-application', secret: 'not-for-secretary' }];
  backend.initialize(seed ? seed(state) : state);
  const config = { schema: 1, enabled: true, backend: 'firestore', owner: 'sttjjj1234@gmail.com', admins: ['secretary@example.test'], treasurers: ['treasurer@example.test'], ocs: [], dutyInCharges: ['duty@example.test'], currentPhase: 2, docFolders: { templates: 'private-folder', submissions: 'private-folder-2' } };
  backend.configure(config);
  const store = createFastDataStore({ projectId: 'fake-project', request, hash, byteLength: value => Buffer.byteLength(value), validate: domain.validateState });
  const core = createFastDataCore({ domain, store, hash, now: () => '2026-11-29T00:00:00.000Z', uuid: () => 'fictional-' + ++serial, verify: async token => { if (token !== 'fake-verified-token') throw new Error('Sign-in required.'); return { email }; } });
  const execute = input => core.execute(input, 'fake-verified-token');
  return { store, backend, documents, config, request, execute, reads, as: value => { email = value; }, intercept: value => { beforeCommit = value; } };
}
const memberRequest = revision => ({ action: 'save', table: 'Members', revision, year: 2026, row: { name: 'Fictional Student', ic: '000000-00-0001', sjamId: 'FAKE-001', form: 'Form 1', status: 'Active' } });

test('fast member save preserves ID, annual records and private tables; public data is atomic and whitelisted', async () => {
  const f = await fixture();
  f.as('secretary@example.test');
  const before = await f.execute({ action: 'bootstrap' });
  assert.equal(before.user.admin, true);
  assert.equal(before.user.dutyInCharge, true);
  assert.doesNotMatch(JSON.stringify(before), /not-for-secretary|private-folder/);
  const saved = await f.execute(memberRequest(before.state.revision));
  assert.equal(saved.state.Members.length, 1);
  assert.equal(saved.state.Enrolments.length, 1);
  assert.equal(saved.sync.ok, true);
  const canonical = f.backend.load();
  assert.equal(canonical.serviceApplications[0].secret, 'not-for-secretary');
  assert.equal(canonical.Members[0].id, saved.state.Members[0].id);
  const directory = JSON.parse(f.documents.get('projects/fake-project/databases/(default)/documents/tccdPublic/directory').fields.json.stringValue);
  assert.equal(directory.revision, saved.state.revision);
  assert.doesNotMatch(JSON.stringify(directory), /000000-00-0001|not-for-secretary|private-folder/);
  const updated = await f.execute({ ...memberRequest(saved.state.revision), row: { ...saved.state.Members[0], name: 'Fictional Updated' } });
  assert.equal(updated.state.Members[0].id, saved.state.Members[0].id);
  assert.equal(updated.state.Enrolments.length, 1);
});

test('fast core preserves role isolation and refuses arbitrary workflow, finance and file actions', async () => {
  const f = await fixture();
  for (const email of ['treasurer@example.test', 'duty@example.test']) {
    f.as(email);
    const response = await f.execute({ action: 'bootstrap' });
    assert.equal(response.state.Members.length, 0);
    assert.doesNotMatch(JSON.stringify(response), /not-for-secretary|private-folder/);
    await assert.rejects(f.execute(memberRequest(0)), /Administrator/);
    await assert.rejects(f.execute({ action: 'serviceList' }), /Administrator/);
    await assert.rejects(f.execute({ action: 'serviceSummary' }), /Administrator/);
  }
  f.as('secretary@example.test');
  for (const action of ['docDownload', 'createDocPackage', 'saveDocPackageMeta', 'uploadFinanceAttachment', 'deleteRecord', 'serviceUpload', 'serviceAttachGenerated', 'serviceDownload', 'dutyImportCommit', 'dutyProofUpload']) await assert.rejects(f.execute({ action }), /Unsupported/);
  await assert.rejects(f.execute({ action: 'serviceTransition', status: 'Ready' }), /Unsupported/);
  // Submitted/Approved run on the Worker (files were checked at Ready); Approved stays Owner-only.
  await assert.rejects(f.execute({ action: 'serviceTransition', status: 'Approved', applicationId: 'x', version: 1 }), /Only the Owner/);
  await assert.rejects(f.execute({ action: 'save', table: 'FinBooks' }), /Unsupported/);
  f.as('outsider@example.test');
  await assert.rejects(f.execute({ action: 'bootstrap' }), /Access denied/);
});

test('unknown accounts are refused from the published package email list without loading records', async () => {
  const f = await fixture();
  f.backend.configure({ ...f.config, packageEmails: ['os-person@example.test'] });
  f.as('outsider@example.test');
  const before = f.reads.documents;
  await assert.rejects(f.execute({ action: 'bootstrap' }), /Access denied/);
  assert.equal(f.reads.documents - before, 1, 'only the fastAccess document is read');
  // A listed package email still goes through the full package check (no package yet => denied after load).
  f.as('os-person@example.test');
  const listed = f.reads.documents;
  await assert.rejects(f.execute({ action: 'bootstrap' }), /Access denied/);
  assert.ok(f.reads.documents - listed > 1);
  // Older configs without the list keep the previous load-and-check behaviour.
  f.backend.configure(f.config);
  f.as('outsider@example.test');
  const legacy = f.reads.documents;
  await assert.rejects(f.execute({ action: 'bootstrap' }), /Access denied/);
  assert.ok(f.reads.documents - legacy > 1);
});
test('fast service reads match the original projections for Owner and Secretary without writes', async () => {
  const f = await fixture();
  const canonical = f.backend.load();
  const expected = domain.serviceListProjection(canonical);
  const before = JSON.stringify([...f.documents]);
  for (const email of ['sttjjj1234@gmail.com', 'secretary@example.test']) {
    f.as(email);
    const result = await f.execute({ action: 'serviceList' });
    assert.deepEqual(result.applications, expected.applications);
    assert.deepEqual(result.batches, expected.batches);
    assert.equal((await f.execute({ action: 'serviceSummary' })).unreadCount, domain.serviceSummary(canonical).unreadCount);
  }
  assert.equal(JSON.stringify([...f.documents]), before);
});

test('unchanged canonical revisions reuse a private snapshot without re-reading every row', async () => {
  const f = await fixture();
  const first = await f.store.load();
  const afterFirst = f.reads.documents;
  first.state.Catalog[0].name = 'Must not mutate the cached source';
  const second = await f.store.load();
  assert.equal(f.reads.documents - afterFirst, 1);
  assert.notEqual(second.state.Catalog[0].name, first.state.Catalog[0].name);
  const changed = f.backend.load();
  changed.revision += 1;
  changed.Catalog[0].name = 'Fictional change from the legacy backend';
  f.backend.save(changed);
  assert.equal((await f.store.load()).state.Catalog[0].name, changed.Catalog[0].name);
});

test('successful saves reuse their committed snapshot but still detect external changes', async () => {
  const f = await fixture();
  const baseline = await f.store.load();
  const access = await f.store.access();
  const next = copy(baseline.state);
  next.revision += 1;
  await f.store.save(baseline, next, domain.projectPublic(next), access);
  next.Catalog[0].name = 'Caller mutation';
  const before = f.reads.documents;
  const loaded = await f.store.load();
  assert.equal(f.reads.documents - before, 1);
  assert.notEqual(loaded.state.Catalog[0].name, 'Caller mutation');
  const external = f.backend.load();
  external.revision += 1;
  f.backend.save(external);
  assert.equal((await f.store.load()).state.revision, external.revision);
});

test('fast mode does not start idle five-second service or hub poll loops', () => {
  const service = fs.readFileSync(path.join(__dirname, '../src/service-ui.js'), 'utf8');
  const start = service.slice(service.indexOf('function startSummaryPolling'), service.indexOf('function stopSummaryPolling'));
  assert.ok(start.indexOf('root.KPT_CONFIG.fastApiUrl') < start.indexOf('setInterval'));
  const admin = fs.readFileSync(path.join(__dirname, '../src/admin.js'), 'utf8');
  const hub = admin.slice(admin.indexOf('function hubStartPolling'), admin.indexOf('function hubStopPolling'));
  assert.ok(hub.indexOf('fastApiUrl') < hub.indexOf('setInterval'));
});

test('Duty changes reject stale attendance and survive the secretary saving a fresh revision', async () => {
  const f = await fixture();
  f.as('secretary@example.test');
  const memberSave = await f.execute(memberRequest(0));
  const memberId = memberSave.state.Members[0].id;
  const activitySave = await f.execute({ action: 'save', table: 'Activities', revision: memberSave.state.revision, row: { name: 'Fictional joint activity', date: '2026-11-30', tags: ['DIM'], archived: false } });
  const activityId = activitySave.state.Activities[0].id;
  const attendance = { action: 'attendance', revision: activitySave.state.revision, activityId, rosterIds: [memberId], presentIds: [memberId] };
  const duty = domain.dutyRecordSave(f.backend.load(), { memberId, activityId, date: '2026-11-30', hours: 3, note: 'Fictional concurrent duty entry' }, { actor: 'duty@example.test', now: '2026-11-30T00:00:00.000Z', uuid: () => 'fake-duty-record' });
  f.backend.save(duty.state);
  await assert.rejects(f.execute(attendance), /Conflict/);
  assert.equal(f.backend.load().Attendance.length, 0);
  assert.equal(attendance.presentIds[0], memberId);
  const fresh = await f.execute({ action: 'bootstrap' });
  const saved = await f.execute({ ...attendance, revision: fresh.state.revision });
  assert.equal(saved.state.Attendance[0].present, true);
  const canonical = f.backend.load();
  assert.equal(canonical.DutyRecords[0].hours, 3);
  assert.equal(canonical.Attendance[0].present, true);
  const before = f.reads.documents;
  const probe = await f.execute({ action: 'liveProbe' });
  assert.equal(probe.changeKey, saved.changeKey);
  assert.equal(f.reads.documents - before, 2);
});

test('record saves render returned state and preserve form inputs on failure without a bootstrap reload', () => {
  const admin = fs.readFileSync(path.join(__dirname, '../src/admin.js'), 'utf8');
  const apply = admin.slice(admin.indexOf('function applySave(response)'), admin.indexOf('function options('));
  assert.match(apply, /state = response.state/);
  assert.match(apply, /hubLiveChangeKey = response.changeKey/);
  assert.doesNotMatch(apply, /bootstrap|refresh\(/);
  assert.match(admin, /const response = await call\(\{ action: 'attendance'[\s\S]*?byId\('editor'\)\.close\(\); applySave\(response\)/);
  assert.match(admin, /now - lastFocusProbeAt < 300000/);
  assert.match(admin, /completed && request.action !== 'bootstrap' && user && !ordinaryRecordChange/);
});

test('concurrent backend writes and role revocations reject fast writes atomically', async () => {
  const f = await fixture();
  const baseline = await f.store.load();
  const access = await f.store.access();
  const proposed = domain.mutate(baseline.state, memberRequest(baseline.state.revision), { actor: 'secretary@example.test', now: '2026-11-29T00:00:00.000Z', uuid: () => 'fake' });
  const other = f.backend.load();
  other.revision += 1;
  f.backend.save(other);
  await assert.rejects(f.store.save(baseline, proposed, domain.projectPublic(proposed), access), /Conflict/);
  assert.equal(f.backend.load().Members.length, 0);
  const fresh = await f.store.load();
  const next = domain.mutate(fresh.state, memberRequest(fresh.state.revision), { actor: 'secretary@example.test', now: '2026-11-29T00:00:00.000Z', uuid: () => 'fake-2' });
  f.intercept(() => f.backend.configure({ ...f.config, admins: [] }));
  await assert.rejects(f.store.save(fresh, next, domain.projectPublic(next), access), /Conflict/);
  assert.equal(f.backend.load().Members.length, 0);
  f.as('secretary@example.test');
  await assert.rejects(f.execute({ action: 'bootstrap' }), /Access denied/);
});

test('stale form revisions, duplicates and paused service never silently use Sheets', async () => {
  const f = await fixture();
  const before = await f.execute({ action: 'bootstrap' });
  assert.equal(before.sync.ok, false);
  const saved = await f.execute(memberRequest(before.state.revision));
  await assert.rejects(f.execute(memberRequest(before.state.revision)), /Conflict/);
  await assert.rejects(f.execute(memberRequest(saved.state.revision)), /already exists/);
  f.backend.configure({ ...f.config, enabled: false });
  await assert.rejects(f.execute({ action: 'bootstrap' }), /paused/);
});

test('an older Apps Script save cannot overwrite a fast save', async () => {
  const f = await fixture();
  const older = f.backend.load();
  const before = await f.execute({ action: 'bootstrap' });
  const saved = await f.execute(memberRequest(before.state.revision));
  older.revision += 1;
  await assert.rejects(Promise.resolve().then(() => f.backend.save(older)), /Conflict/);
  assert.equal(f.backend.load().Members[0].id, saved.state.Members[0].id);
});

test('worker validates origin, method, rollout switch and identity before returning data', async () => {
  const f = await fixture();
  const { createWorker } = await import('../src/fast-data-worker.mjs');
  const worker = createWorker({ services: {
    verifyIdToken: async token => { if (token !== 'fake-verified-token') throw new Error('Sign-in required.'); return { email: 'secretary@example.test' }; },
    request: (config, method, name, body) => f.request(method, name, body)
  } });
  const env = { ENABLED: 'true', FIRESTORE_PROJECT_ID: 'fake-project' };
  const call = (overrides = {}, settings = env) => worker.fetch(new Request('https://example.test/api', { method: 'POST', headers: { Origin: 'https://wsk1234567.github.io', Authorization: 'Bearer fake-verified-token', ...overrides.headers }, body: JSON.stringify({ action: 'bootstrap' }), ...Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== 'headers')) }), settings);
  assert.equal((await call({ headers: { Origin: 'https://evil.example.test' } })).status, 403);
  assert.equal((await call({ headers: { Authorization: '' } })).status, 403);
  assert.equal((await call({}, { ...env, ENABLED: 'false' })).status, 400);
  const response = await call();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://wsk1234567.github.io');
  assert.doesNotMatch(JSON.stringify(await response.json()), /not-for-secretary|private-folder/);
});

test('production transport and worker integrate without Apps Script for ordinary member saves', async () => {
  const f = await fixture();
  const { createWorker } = await import('../src/fast-data-worker.mjs');
  const worker = createWorker({ services: {
    verifyIdToken: async () => ({ email: 'secretary@example.test' }),
    request: (config, method, name, body) => f.request(method, name, body)
  } });
  const urls = [];
  const storage = new Map();
  const sandbox = vm.createContext({
    sessionStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    KPT_CONFIG: { fastApiUrl: 'https://fake.example.test/api', firebaseAuthEnabled: true, adminUrl: 'https://script.google.com/macros/s/fake/exec' },
    KPTFirebaseAuth: { token: async () => 'fake-id-token' },
    fetch: async (url, options) => {
      urls.push(url);
      return worker.fetch(new Request(url, { ...options, headers: { ...options.headers, Origin: 'https://wsk1234567.github.io' } }), { ENABLED: 'true', FIRESTORE_PROJECT_ID: 'fake-project' });
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/transport.js'), 'utf8'), sandbox);
  const transport = sandbox.KPTTransport;
  const before = await transport.call({ action: 'bootstrap' });
  const saved = await transport.call(memberRequest(before.state.revision));
  assert.equal(saved.state.Members[0].name, 'Fictional Student');
  assert.equal(saved.state.Enrolments.length, 1);
  assert.ok(urls.every(url => url === 'https://fake.example.test/api'));
  assert.equal((await transport.call({ action: 'liveSnapshot' })).state.revision, saved.state.revision);
  assert.equal((await transport.call({ action: 'liveProbe' })).changeKey, (await transport.call({ action: 'bootstrap' })).changeKey);
});

test('fast worker outputs and browser build keep server credentials separate from public files', () => {
  const build = fs.readFileSync(path.join(__dirname, '../scripts/build.mjs'), 'utf8');
  assert.match(build, /build\/fast-data\//);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../config.public.json'), 'utf8'), /GOOGLE_SERVICE_ACCOUNT|private_key/);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../src/promotion.firestore.rules'), 'utf8'), /match \/tccdPrivate/);
});

test('turning off fast data pauses mirrored access even after a backend switch', () => {
  const writes = [];
  const properties = new Map([['FAST_DATA_ENABLED', 'true'], ['DATA_BACKEND', 'firestore']]);
  const sandbox = vm.createContext({ console: { log() {} }, Utilities: { getUuid: () => 'fake-generation' } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/admin/Code.gs'), 'utf8'), sandbox);
  sandbox.properties_ = () => ({ getProperty: key => properties.get(key), setProperty: (key, value) => properties.set(key, value) });
  sandbox.configuration_ = () => ({ owner: 'sttjjj1234@gmail.com', admins: ['secretary@example.test'], treasurers: [], ocs: [], dutyInCharges: [] });
  sandbox.firestoreEnabled_ = () => properties.get('DATA_BACKEND') === 'firestore';
  sandbox.identity_ = () => ({ owner: true });
  sandbox.TCCDFirestoreStore = { configure: value => writes.push(copy(value)) };
  sandbox.configureFastDataService();
  assert.equal(writes.at(-1).enabled, true);
  assert.equal(properties.get('FAST_DATA_CONFIGURED'), 'true');
  properties.set('FAST_DATA_ENABLED', 'false');
  properties.set('DATA_BACKEND', 'sheets');
  sandbox.configureFastDataService();
  assert.equal(writes.at(-1).enabled, false);
  sandbox.syncFastAccess_();
  assert.equal(writes.at(-1).enabled, false);
  assert.equal(writes.at(-1).backend, 'sheets');
});

test('revoke after disabling the flag cannot leave the previous worker grant enabled', () => {
  const writes = [];
  const properties = new Map([['FAST_DATA_CONFIGURED', 'true'], ['FAST_DATA_ENABLED', 'false'], ['ADMINS', JSON.stringify(['secretary@example.test'])]]);
  const sandbox = vm.createContext({ Utilities: { getUuid: () => 'fake-generation' }, DriveApp: { getFileById: () => ({ removeEditor() {}, addEditor() {} }), getFolderById: () => ({ removeEditor() {}, addEditor() {} }) } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/admin/Code.gs'), 'utf8'), sandbox);
  sandbox.properties_ = () => ({ getProperty: key => properties.get(key), setProperty: (key, value) => properties.set(key, value) });
  sandbox.configuration_ = () => ({ owner: 'sttjjj1234@gmail.com', admins: JSON.parse(properties.get('ADMINS') || '[]'), treasurers: [], ocs: [], dutyInCharges: [] });
  sandbox.firestoreEnabled_ = () => true;
  sandbox.identity_ = () => ({ owner: true, email: 'sttjjj1234@gmail.com', config: sandbox.configuration_() });
  sandbox.withLock_ = operation => operation();
  sandbox.loadState_ = () => domain.empty();
  sandbox.TCCDFirestoreStore = { configure: value => writes.push(copy(value)) };
  const response = sandbox.rpcInternal_({ action: 'setAccess', admins: [], treasurers: [], ocs: [], dutyInCharges: [] });
  assert.equal(response.ok, true, response.error);
  assert.equal(writes.length, 2);
  assert.ok(writes.every(value => value.enabled === false));
  assert.deepEqual(writes.at(-1).admins, []);
});

test('worker cancels a chunked oversized body before verification or Firestore access', async () => {
  const { createWorker } = await import('../src/fast-data-worker.mjs');
  let cancelled = false;
  const worker = createWorker({ services: { verifyIdToken: async () => { throw new Error('Must not verify oversized input.'); } } });
  const body = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(1000001)); controller.enqueue(new Uint8Array(1000001)); },
    cancel() { cancelled = true; }
  });
  const response = await worker.fetch(new Request('https://fake.example.test/api', { method: 'POST', duplex: 'half', headers: { Origin: 'https://wsk1234567.github.io', Authorization: 'Bearer fake-token' }, body }), { ENABLED: 'true' });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /too large/);
  assert.equal(cancelled, true);
});

test('fast live snapshots preserve notification read-map handling via the original authorized endpoint', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/admin.js'), 'utf8');
  assert.match(source, /if \(!snapshot.feed && window.KPT_CONFIG\?\.fastApiUrl\) hubLoadNotifications\(true\)/);
  assert.match(source, /action: 'getHubNotifications'/);
});

test('fast store reads a schema 2 manifest written by Apps Script and can write schema 2 itself', async () => {
  const f = await fixture();
  const { createFastDataStore } = await import('../src/fast-data-store.mjs');
  const shortStore = createFastDataStore({ projectId: 'fake-project', request: f.request, hash, byteLength: value => Buffer.byteLength(value), validate: domain.validateState, manifestSchema: 2 });
  const manifest = () => JSON.parse(f.documents.get('projects/fake-project/databases/(default)/documents/tccdPrivate/state').fields.json.stringValue);
  f.as('secretary@example.test');
  const before = await f.execute({ action: 'bootstrap' });
  await f.execute(memberRequest(before.state.revision));
  assert.equal(manifest().schema, 1);
  const baseline = await shortStore.load();
  const next = copy(baseline.state); next.revision += 1;
  const access = await shortStore.access();
  await shortStore.save(baseline, next, domain.projectPublic(next), access);
  assert.equal(manifest().schema, 2);
  assert.ok(Object.values(manifest().groups).flat().every(entry => /^[0-9a-f]{64}$/.test(entry)));
  const fromAppsScript = f.backend.load();
  assert.equal(fromAppsScript.Members.length, 1);
  const fresh = createFastDataStore({ projectId: 'fake-project', request: f.request, hash, byteLength: value => Buffer.byteLength(value), validate: domain.validateState });
  assert.equal((await fresh.load()).state.Members[0].name, 'Fictional Student');
});

// --- Service Stripe & Star saves on the fast service + manifest change log ---
async function serviceFixture(rows = 300) {
  const f = await fixture();
  const state = f.backend.load();
  for (let i = 0; i < rows; i++) state.Members.push({ id: 'STU-' + String(i + 1).padStart(6, '0'), version: 1, name: 'Fictional ' + i, ic: '', sjamId: 'F-' + i, race: 'Cina', form: 'Form 1', joined: '2020-01-01', status: 'Active' });
  state.serviceApplications = [];
  domain.serviceSubmit(state, { applicant: { name: 'Fictional Applicant', ic: 'FAKE-IC' }, declaredYear: 1, clientRequestId: 'req-1' }, { actor: 'x', now: '2026-11-29T00:00:00.000Z', uuid: () => 'svc-1' });
  // A large seed goes in through several saves (one commit allows 450 writes).
  for (let start = 0; start <= state.Members.length; start += 200) {
    const step = f.backend.load();
    step.Members = state.Members.slice(0, start + 200);
    step.serviceApplications = state.serviceApplications;
    step.revision += 1;
    step.sequence = Math.max(step.sequence, rows + 1);
    f.backend.save(step);
  }
  return f;
}
test('service form saves run on the fast service with the same result as the Apps Script action', async () => {
  const f = await serviceFixture(5);
  f.as('secretary@example.test');
  const list = await f.execute({ action: 'serviceList' });
  const app = list.applications[0];
  const revision = f.backend.load().revision;
  const saved = await f.execute({ action: 'serviceSave', application: { id: app.id, version: app.version, memberId: 'STU-000001', remarks: 'Fictional note' } });
  const stored = f.backend.load();
  const expected = copy(stored);
  assert.equal(stored.revision, revision, 'service saves keep the revision, like Apps Script');
  assert.equal(stored.serviceApplications[0].memberId, 'STU-000001');
  assert.equal(stored.serviceApplications[0].version, app.version + 1);
  assert.deepEqual(saved.applications, domain.serviceListProjection(expected).applications);
  assert.equal(typeof saved.unreadCount, 'number');
  await assert.rejects(f.execute({ action: 'serviceSave', application: { id: app.id, version: app.version, remarks: 'stale' } }), /Conflict/);
  f.as('treasurer@example.test');
  await assert.rejects(f.execute({ action: 'serviceSave', application: { id: app.id, version: app.version + 1, remarks: 'x' } }), /Administrator/);
  f.as('secretary@example.test');
  const batch = await f.execute({ action: 'serviceSaveBatch', batch: { title: 'Fictional batch', year: 2026, applicationIds: [] } });
  assert.equal(f.backend.load().serviceBatches.length, 1);
  assert.equal(batch.batches.length, 1);
});
test('after another writer saves, each side reads only the changed rows from the change log', async () => {
  const f = await serviceFixture(300);
  f.as('secretary@example.test');
  const warm = await f.execute({ action: 'serviceList' });
  // Apps Script (e.g. a file upload) saves one row: the fast service reads that row only.
  const legacy = f.backend.load();
  legacy.serviceApplications[0].remarks = 'Changed by Apps Script';
  legacy.serviceApplications[0].version += 1;
  f.backend.save(legacy);
  let before = f.reads.documents;
  const app = (await f.execute({ action: 'serviceList' })).applications[0];
  assert.equal(app.remarks, 'Changed by Apps Script');
  assert.ok(f.reads.documents - before <= 4, 'delta read, not ' + (f.reads.documents - before) + ' reads');
  assert.notEqual(warm.applications[0].remarks, app.remarks);
  // Fast save, then Apps Script with a cached snapshot reads only the changed rows.
  const cache = new Map(); let latest = null;
  const sandbox = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/admin/FirestoreStore.gs'), 'utf8'), sandbox);
  const cached = sandbox.TCCDFirestoreStore.create({ projectId: 'fake-project', request: f.request, hash: value => crypto.createHash('sha256').update(value).digest('hex'), byteLength: value => Buffer.byteLength(value), validate: domain.validateState,
    cache: { get: key => cache.get(key) || null, put: (key, text) => { cache.set(key, text); latest = key; }, latest: () => latest } });
  const full = cached.load();
  assert.equal(full.Members.length, 300);
  await f.execute({ action: 'serviceSave', application: { id: app.id, version: app.version, memberId: 'STU-000007' } });
  before = f.reads.documents;
  const delta = cached.load();
  assert.ok(f.reads.documents - before <= 4, 'Apps Script delta read, not ' + (f.reads.documents - before) + ' reads');
  assert.equal(delta.serviceApplications[0].memberId, 'STU-000007');
  assert.equal(JSON.stringify(delta), JSON.stringify(f.backend.load()), 'delta state equals a full read');
  // Saving from the delta-loaded baseline keeps working (precondition + log chain).
  delta.serviceApplications[0].remarks = 'Back on Apps Script'; delta.serviceApplications[0].version += 1;
  cached.save(delta);
  const again = (await f.execute({ action: 'serviceList' })).applications[0];
  assert.equal(again.remarks, 'Back on Apps Script');
});
test('a writer without the change log, deleted rows and a broken chain fall back safely', async () => {
  const f = await serviceFixture(20);
  f.as('secretary@example.test');
  await f.execute({ action: 'serviceList' });
  // Simulate an older writer: manifest without log.
  const key = 'projects/fake-project/databases/(default)/documents/tccdPrivate/state';
  const state = f.backend.load();
  state.Members = state.Members.filter(member => member.id !== 'STU-000003');
  state.Members[0].name = 'Changed by an older writer';
  state.revision += 1;
  f.backend.save(state);
  const doc = f.documents.get(key), data = JSON.parse(doc.fields.json.stringValue);
  delete data.log;
  delete data.snap; // an older writer also writes no packed snapshot
  f.documents.set(key, { ...doc, fields: { json: { stringValue: JSON.stringify(data) } }, updateTime: 'older-writer' });
  const before = f.reads.documents;
  const boot = await f.execute({ action: 'bootstrap' });
  assert.ok(f.reads.documents - before > 20, 'full read when the chain is broken');
  assert.equal(boot.state.Members[0].name, 'Changed by an older writer');
  assert.ok(!boot.state.Members.some(member => member.id === 'STU-000003'));
  // Next fast save starts a new log; a delete then a delta read still drops the row.
  const sandbox = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/admin/FirestoreStore.gs'), 'utf8'), sandbox);
  const { appendLog, changedSince } = sandbox.TCCDFirestoreStore;
  const log = appendLog(null, 'a', ['0'.repeat(64)]);
  assert.equal(changedSince(log, 'a').size, 1);
  assert.equal(changedSince(log, 'b'), null);
  assert.equal(changedSince({ v: 1, entries: [{ prev: 'a', rows: ['../x'] }] }, 'a'), null);
  let big = null;
  for (let i = 0; i < 60; i++) big = appendLog(big, 'p' + i, ['1'.repeat(64)]);
  assert.equal(big.entries.length, 40);
  assert.equal(changedSince(big, 'p0'), null, 'old snapshots past the window read everything');
  assert.equal(appendLog(null, 'x', Array.from({ length: 401 }, () => '2'.repeat(64))).entries.length, 0);
  const { appendLog: workerAppend, changedSince: workerChanged } = await import('../src/fast-data-store.mjs');
  assert.equal(JSON.stringify(workerAppend(big, 'p60', ['3'.repeat(64)])), JSON.stringify(appendLog(big, 'p60', ['3'.repeat(64)])));
  assert.equal(workerChanged(big, 'p59').size, 1);
});
test('the browser sends service saves to the fast service and falls back only when it refuses the action', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/transport.js'), 'utf8');
  assert.match(source, /'serviceSave', 'serviceSaveBatch', 'serviceTransition', 'serviceRemoveAttachment', 'serviceAward'/);
  assert.match(source, /'dutyRecordSave', 'dutyRecordRemove', 'dutyPreviousSave', 'dutyPreviousRemove'/);
  assert.match(source, /String\(request\.status\) === 'Ready'\) return false/);
  for (const action of ['serviceUpload', 'serviceAttachGenerated', 'serviceDownload', 'serviceGetTemplates', 'dutyImportCommit', 'dutyProofUpload']) assert.doesNotMatch(source.slice(source.indexOf('const fastActions'), source.indexOf('function isFastRequest')), new RegExp("'" + action + "'"));
  assert.match(source, /Unsupported fast data action/);
});

test('service status, remove and award, Duty Record edits and Cadet Leader records run on the fast service', async () => {
  const f = await serviceFixture(5);
  f.as('secretary@example.test');
  let app = (await f.execute({ action: 'serviceList' })).applications[0];
  const toPreparing = await f.execute({ action: 'serviceTransition', applicationId: app.id, version: app.version, status: 'NeedsInfo', remarks: 'Fictional question' });
  app = toPreparing.applications[0];
  assert.equal(app.status, 'NeedsInfo');
  assert.equal(f.backend.load().serviceApplications[0].status, 'NeedsInfo');
  // Removing an attachment and recording an award change records only.
  const stored = f.backend.load();
  stored.serviceApplications[0].attachments = [{ id: 'ATT-1', kind: 'support', fileName: 'note.pdf', active: true, fileId: 'drive-file' }];
  stored.serviceApplications[0].version += 1;
  f.backend.save(stored);
  app = (await f.execute({ action: 'serviceList' })).applications[0];
  const removed = await f.execute({ action: 'serviceRemoveAttachment', applicationId: app.id, version: app.version, attachmentId: 'ATT-1' });
  assert.equal(removed.applications[0].attachments.length, 0);
  await assert.rejects(f.execute({ action: 'serviceAward', applicationId: app.id, version: app.version + 1, date: '2026-12-01' }), /Approved/);
  f.as('treasurer@example.test');
  await assert.rejects(f.execute({ action: 'serviceRemoveAttachment', applicationId: app.id, version: app.version + 1, attachmentId: 'x' }), /Administrator/);
  // Duty In Charge: single-row edits publish the public directory in the same commit.
  f.as('duty@example.test');
  const seeded = f.backend.load();
  seeded.Activities.push({ id: 'ACT-1', version: 1, name: 'Fictional Duty', date: '2026-02-01', tags: ['Other'], examType: '', archived: false });
  seeded.revision += 1;
  f.backend.save(seeded);
  const boot = await f.execute({ action: 'dutyBootstrap' });
  assert.equal(boot.members.length, 5);
  assert.doesNotMatch(JSON.stringify(boot), /FAKE-IC/);
  const saved = await f.execute({ action: 'dutyRecordSave', memberId: 'STU-000001', activityId: 'ACT-1', date: '2026-02-01', hours: 4, note: '' });
  assert.equal(saved.records.length, 1);
  const prev = await f.execute({ action: 'dutyPreviousSave', memberId: 'STU-000001', year: 2026, hours: 10, note: '' });
  assert.equal(prev.previous.length, 1);
  const bundle = await f.execute({ action: 'dutyReportBundle', memberId: 'STU-000001', year: 2026 });
  assert.equal(bundle.report.cumulative, 14);
  assert.equal(JSON.stringify(bundle.report), JSON.stringify(domain.dutyReportBundle(f.backend.load(), { memberId: 'STU-000001', year: 2026 })), 'same report Apps Script hashes for the upload check');
  const directory = JSON.parse(f.documents.get('projects/fake-project/databases/(default)/documents/tccdPublic/directory').fields.json.stringValue);
  assert.equal(directory.revision, f.backend.load().revision);
  const preview = await f.execute({ action: 'dutyImportPreview', mode: 'records', rows: [] });
  assert.equal(preview.batchRows, domain.DUTY_IMPORT_BATCH_ROWS);
  const gone = await f.execute({ action: 'dutyRecordRemove', id: saved.records[0].id, version: saved.records[0].version });
  assert.equal(gone.records.length, 0);
  f.as('treasurer@example.test');
  await assert.rejects(f.execute({ action: 'dutyBootstrap' }), /Duty In Charge/);
  // Cadet Leader Application records: Owner only.
  f.as('secretary@example.test');
  await assert.rejects(f.execute({ action: 'promoAppSave', application: {} }), /owner/);
  f.as('sttjjj1234@gmail.com');
  const promo = await f.execute({ action: 'promoAppSave', application: { date: '2026-12-01', applicants: [{ recommendFor: 'Cadet Leader', name: 'Fictional Cadet' }] } });
  assert.equal(promo.applications.length, 1);
  const hidden = await f.execute({ action: 'promoAppRemove', id: promo.application.id, version: promo.application.version });
  assert.equal(hidden.applications.length, 0);
  assert.equal(f.backend.load().promoApplications[0].archived, true);
});

test('Annual Activity and Finance record actions run on the Worker with the Apps Script role checks', async () => {
  let serial = 0;
  const ctx = { actor: 'sttjjj1234@gmail.com', now: '2026-11-29T00:00:00.000Z', uuid: () => 'seed-' + ++serial };
  const f = await fixture(state => {
    let s = domain.mutate(state, { action: 'createDocPackage', revision: state.revision, activityType: 'AGM', year: 2026, ocEmail: 'oc@gmail.com', osEmail: 'os@gmail.com', otEmail: 'ot@gmail.com' }, ctx);
    s = domain.mutate(s, { action: 'createDocPackage', revision: s.revision, activityType: 'OrientationDay', year: 2026, ocEmail: 'otheroc@gmail.com', osEmail: 'otheros@gmail.com', otEmail: 'otherot@gmail.com' }, ctx);
    return s;
  });
  const canonical = () => f.backend.load();
  const [own, other] = canonical().DocPackages;
  const ownItem = canonical().DocItems.find(row => row.packageId === own.id);
  // OT of the package saves its finance book; OT of another package cannot.
  f.as('ot@gmail.com');
  const saved = await f.execute({ action: 'saveFinanceBook', revision: canonical().revision, book: { id: '', version: 0, activityName: 'Fictional AGM', packageId: own.id, incomes: [], expenses: [], reimbursements: [] } });
  assert.ok(saved.state.FinBooks.some(book => book.activityName === 'Fictional AGM'));
  assert.equal(canonical().FinBooks.length, 1);
  f.as('otherot@gmail.com');
  await assert.rejects(f.execute({ action: 'saveFinanceBook', revision: canonical().revision, book: { id: '', version: 0, activityName: 'Nope', packageId: own.id, incomes: [], expenses: [], reimbursements: [] } }), /assigned OT/);
  // Only the assigned OC checks; the Secretary cannot approve finance; the Treasurer cannot reopen.
  const book = canonical().FinBooks[0];
  f.as('os@gmail.com');
  await assert.rejects(f.execute({ action: 'checkFinBook', revision: canonical().revision, bookId: book.id }), /assigned OC/);
  f.as('secretary@example.test');
  await assert.rejects(f.execute({ action: 'reviewFinBook', revision: canonical().revision, bookId: book.id }), /Divisional Treasurer/);
  f.as('treasurer@example.test');
  await assert.rejects(f.execute({ action: 'reopenFinBook', revision: canonical().revision, bookId: book.id }), /Owner or Secretary/);
  // Documents: OS of another package is refused; only Owner/Secretary review; OS/OT never edit structure or due dates.
  f.as('otheros@gmail.com');
  await assert.rejects(f.execute({ action: 'docItemSubmit', revision: canonical().revision, itemId: ownItem.id }), /not assigned/);
  f.as('oc@gmail.com');
  await assert.rejects(f.execute({ action: 'docItemReview', revision: canonical().revision, itemId: ownItem.id, decision: 'Approved' }), /Owner or Secretary/);
  f.as('ot@gmail.com');
  await assert.rejects(f.execute({ action: 'docItemCheck', revision: canonical().revision, itemId: ownItem.id }), /package role/);
  const due = ownItem.dueDate || '';
  await f.execute({ action: 'saveDocItemsMeta', revision: canonical().revision, packageId: own.id, canEditStructure: true, canEditDue: true, items: [{ ...ownItem, dueDate: '2030-01-01' }] }).catch(() => {});
  assert.equal(canonical().DocItems.find(row => row.id === ownItem.id).dueDate || '', due);
  // Task status by the Secretary goes through and the public directory stays in step.
  f.as('secretary@example.test');
  const task = await f.execute({ action: 'setDocItemTaskStatus', revision: canonical().revision, itemId: ownItem.id, taskStatus: 'Done' });
  assert.ok(task.state && task.sync.ok);
  assert.ok(other);
});

test('Annual Finance writes run on the fast service for Treasurer and Owner only', async () => {
  const f = await fixture();
  f.as('treasurer@example.test');
  const saved = await f.execute({ action: 'annualFinSave', entry: { kind: 'Income', description: 'Fictional fees', amount: 25, year: 2026 } });
  assert.equal(saved.annualFinance.length, 1);
  assert.equal(saved.row.createdBy, 'treasurer@example.test');
  const asset = await f.execute({ action: 'assetSave', asset: { item: 'Fictional tent', quantity: 2, yearAcquired: 2025 } });
  assert.equal(asset.divisionAssets.length, 1);
  const boot = await f.execute({ action: 'bootstrap' });
  assert.equal(boot.state.annualFinance.length, 1);
  assert.equal(boot.state.divisionAssets[0].item, 'Fictional tent');
  const note = await f.execute({ action: 'annualNoteSave', note: { year: 2026, title: 'Fictional fund', rows: [{ kind: 'In', description: 'Fund', amount: 10 }] } });
  assert.equal((await f.execute({ action: 'bootstrap' })).state.annualNotes[0].rows.length, 1);
  assert.equal((await f.execute({ action: 'annualNoteRemove', id: note.row.id, version: 1 })).annualNotes.length, 0);
  f.as('secretary@example.test');
  await assert.rejects(f.execute({ action: 'annualFinRemove', id: saved.row.id }), /Treasurer access/);
  assert.equal((await f.execute({ action: 'bootstrap' })).state.annualFinance, undefined);
  f.as('sttjjj1234@gmail.com');
  const removed = await f.execute({ action: 'annualFinRemove', id: saved.row.id, version: 1 });
  assert.equal(removed.annualFinance.length, 0);
});

test('announcements are published by the fast service and by Apps Script, in a field of their own', async () => {
  const f = await fixture();
  const directory = () => f.documents.get('projects/fake-project/databases/(default)/documents/tccdPublic/directory').fields;
  const announcement = { title: 'Fictional notice', body: 'Text', date: '2026-12-31', tag: 'Notice' };
  f.as('treasurer@example.test');
  await assert.rejects(f.execute({ action: 'announcementSave', announcement }), /Administrator access/);
  f.as('secretary@example.test');
  const saved = await f.execute({ action: 'announcementSave', announcement });
  assert.equal(saved.sync.ok, true);
  assert.equal(JSON.parse(directory().announcements.stringValue)[0].title, 'Fictional notice');
  assert.equal(JSON.parse(directory().json.stringValue).announcements, undefined);
  assert.doesNotMatch(directory().announcements.stringValue, /secretary@/);
  // Any other save, and an Apps Script publish, keep them on the homepage.
  await f.execute(memberRequest((await f.execute({ action: 'bootstrap' })).state.revision));
  assert.equal(JSON.parse(directory().announcements.stringValue).length, 1);
  f.backend.publish(domain.projectPublic(f.backend.load()));
  assert.equal(JSON.parse(directory().announcements.stringValue).length, 1);
  assert.equal(JSON.parse(directory().json.stringValue).members.length, 1);
  await f.execute({ action: 'announcementRemove', id: saved.row.id, version: 1 });
  assert.equal(directory().announcements.stringValue, '[]');
});
