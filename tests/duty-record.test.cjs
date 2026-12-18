const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const KPT = require('../src/domain.js');

// Load pdf-lib UMD the same way tests/service-pdf.test.cjs does.
global.atob = s => Buffer.from(s, 'base64').toString('binary');
global.btoa = s => Buffer.from(s, 'binary').toString('base64');
const pdfLibSrc = fs.readFileSync(path.join(__dirname, '..', 'vendor', 'pdf-lib.min.js'), 'utf8');
const pdfLibModule = { exports: {} };
new Function('exports', 'module', 'self', 'window', 'global', pdfLibSrc)(
  pdfLibModule.exports, pdfLibModule, global, global, global
);
global.PDFLib = pdfLibModule.exports;
global.XLSX = require('../vendor/xlsx.full.min.js');
const { generateDutyRecord } = require('../src/duty-pdf.js');
const KPTServicePDF = require('../src/service-pdf.js');

let serial = 0;
const ctx = () => ({ actor: 'duty-qa@example.test', now: '2026-10-25T10:00:00.000Z', uuid: () => 'qaduty-' + ++serial });

// All fixtures are fictional (QA names / fake SJAM IDs / fake ICs) — never real member data.
function seedState() {
  const state = KPT.empty();
  state.Members.push(
    { id: 'STU-900001', version: 1, name: 'QA Cadet One', ic: '000001-01-0001', sjamId: 'QA-0001', race: 'Cina', form: 'Form 1', joined: '2025-01-01', status: 'Active' },
    { id: 'STU-900002', version: 1, name: 'QA Cadet Two', ic: '000002-01-0002', sjamId: 'QA-0002', race: 'Cina', form: 'Form 1', joined: '2025-01-01', status: 'Active' }
  );
  state.Activities.push(
    { id: 'A-1', version: 1, name: 'QA Activity One', date: '2026-02-01', tags: ['DIM'], examType: '', archived: false },
    { id: 'A-2', version: 1, name: 'QA Activity Two', date: '2026-03-01', tags: ['Other'], examType: '', archived: false }
  );
  state.sequence = 900002;
  return state;
}

function makeTransport(initial) {
  const sandbox = {
    KPT,
    window: {},
    setTimeout,
    atob: s => Buffer.from(s, 'base64').toString('binary'),
    fetch: async () => ({ ok: true, json: async () => KPT.copy(initial) })
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(require.resolve('../src/demo-transport.js'), 'utf8'), sandbox);
  return sandbox.window.KPTTransport;
}

test('duty permissions: demo-transport allows duty/admin/owner and denies os/treasurer', async () => {
  const transport = makeTransport(seedState());

  await transport.setDemoRole('duty');
  const boot = await transport.call({ action: 'dutyBootstrap' });
  assert.equal(boot.members.length, 2);
  const savedPrevious = await transport.call({ action: 'dutyPreviousSave', memberId: 'STU-900001', year: 2026, hours: 5, note: 'opening entry' });
  assert.equal(savedPrevious.previous.length, 1);
  assert.equal(savedPrevious.previous[0].hours, 5);

  for (const role of ['os', 'treasurer']) {
    await transport.setDemoRole(role);
    await assert.rejects(() => transport.call({ action: 'dutyBootstrap' }), /Access denied/);
    await assert.rejects(() => transport.call({ action: 'dutyImportCommit', mode: 'records', rows: [] }), /Access denied/);
    await assert.rejects(() => transport.call({ action: 'dutyReportBundle', memberId: 'STU-900001', year: 2026 }), /Access denied/);
  }

  await transport.setDemoRole('admin');
  const adminBoot = await transport.call({ action: 'dutyBootstrap' });
  assert.equal(adminBoot.members.length, 2);

  await transport.setDemoRole('owner');
  const bundle = await transport.call({ action: 'dutyReportBundle', memberId: 'STU-900001', year: 2026 });
  assert.equal(bundle.report.previousTotal, 5);
  assert.equal(bundle.report.confirmed, true);
});

test('dutyBootstrap projection is minimal: members expose only id, name, sjamId (no ic)', async () => {
  const transport = makeTransport(seedState());
  await transport.setDemoRole('duty');
  const boot = await transport.call({ action: 'dutyBootstrap' });
  assert.ok(boot.members.every(member => Object.keys(member).sort().join(',') === 'id,name,sjamId'));
  const first = boot.members.find(member => member.id === 'STU-900001');
  assert.equal(first.name, 'QA Cadet One');
  assert.equal(first.sjamId, 'QA-0001');
  assert.equal('ic' in first, false);
  assert.equal(JSON.stringify(boot.members).includes('000001-01-0001'), false, 'IC values must never leave the projection');
});

test('dutyImportRows records retry: same rows report 重复 errors and never double-count', () => {
  const rows = [
    { memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', hours: 4, note: 'morning' },
    { memberId: 'STU-900001', activityId: 'A-2', date: '2026-03-01', hours: 6, note: 'afternoon' }
  ];
  const first = KPT.dutyImportRows(seedState(), { mode: 'records', rows }, ctx());
  assert.equal(first.errors.length, 0);
  assert.equal(first.changes.length, 2);
  assert.equal(first.state.DutyRecords.length, 2);

  const replay = KPT.dutyImportRows(first.state, { mode: 'records', rows }, ctx());
  assert.equal(replay.state, null, 'retry is atomic: state is null on any error');
  assert.ok(replay.errors.length >= 2);
  replay.errors.forEach(error => assert.match(error.message, /重复/));
  assert.equal(first.state.DutyRecords.length, 2, 'retry must not double-count');
});

test('dutyImportRows previous retry: repeated 60 hours stays a single entry with 重复', () => {
  const rows = [{ memberId: 'STU-900001', year: 2026, hours: 60, note: 'carried from 2025' }];
  const first = KPT.dutyImportRows(seedState(), { mode: 'previous', rows }, ctx());
  assert.equal(first.errors.length, 0);
  assert.equal(first.state.DutyPrevious.length, 1);
  assert.equal(first.state.DutyPrevious[0].hours, 60);

  const replay = KPT.dutyImportRows(first.state, { mode: 'previous', rows }, ctx());
  assert.equal(replay.state, null);
  assert.ok(replay.errors.length >= 1);
  replay.errors.forEach(error => assert.match(error.message, /重复/));
  assert.equal(first.state.DutyPrevious.length, 1, 'retry must keep a single previous entry');
});

test('dutyImportRows in-file duplicate row: 重复 error and atomic null state', () => {
  const rows = [
    { memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', hours: 3, note: '' },
    { memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', hours: 3, note: '' }
  ];
  const result = KPT.dutyImportRows(seedState(), { mode: 'records', rows }, ctx());
  assert.equal(result.state, null);
  assert.ok(result.errors.some(error => /重复/.test(error.message)));
});

test('Duty import sends large files in batches with progress and safe resume', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'src', 'duty-record-ui.js'), 'utf8');
  assert.match(ui, /root\.KPT\.DUTY_IMPORT_BATCH_ROWS/);
  assert.match(ui, /for \(let index = 0; index < batches\.length; index\+\+\)/);
  assert.match(ui, /action: 'dutyImportCommit', mode: state\.importMode, skipExisting: true, rows: importPayloadRows\(batch\)/);
  assert.match(ui, /action: 'dutyImportPreview', mode: state\.importMode, skipExisting: true/);
  assert.match(ui, /addEventListener\('beforeunload', importLeaveGuard\)/);
  assert.match(ui, /继续导入剩下/);
  assert.match(ui, /el\.id = 'duty-toast';/, 'status + progress float bottom-right so users need not scroll up');
  assert.match(ui, /showToast\(message, isError\)/);
  assert.doesNotMatch(ui, /Promise\.race\(\[request, deadline\]\)/, 'no 60-second race that abandons a running import');
  const admin = fs.readFileSync(path.join(__dirname, '..', 'src', 'admin.js'), 'utf8');
  assert.match(admin, /dutyWorkspace\.isImporting\(\)/, 'Reload data must not wipe a running duty import');
});

test('dutyImportRows skipExisting: identical saved rows are skipped, changed hours still 重复', () => {
  const rows = [
    { __excelRow: 2, memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', hours: 4, note: 'morning' },
    { __excelRow: 3, memberId: 'STU-900002', activityId: 'A-1', date: '2026-02-01', hours: 4, note: '' }
  ];
  const first = KPT.dutyImportRows(seedState(), { mode: 'records', rows: rows.slice(0, 1) }, ctx());
  const resume = KPT.dutyImportRows(first.state, { mode: 'records', skipExisting: true, rows }, ctx());
  assert.equal(resume.errors.length, 0);
  assert.deepEqual(resume.skipped.map(item => item.row), [2]);
  assert.equal(resume.changes.length, 1);
  assert.equal(resume.state.DutyRecords.length, 2, 'already-saved row is not added twice');
  const changed = KPT.dutyImportRows(first.state, { mode: 'records', skipExisting: true, rows: [{ ...rows[0], hours: 5 }] }, ctx());
  assert.equal(changed.state, null, 'a saved row with different hours is a conflict, not a skip');
  assert.match(changed.errors[0].message, /重复/);
  const prev = [{ __excelRow: 2, memberId: 'STU-900001', year: 2026, hours: 60, note: 'x' }];
  const prevFirst = KPT.dutyImportRows(seedState(), { mode: 'previous', rows: prev }, ctx());
  const prevAgain = KPT.dutyImportRows(prevFirst.state, { mode: 'previous', skipExisting: true, rows: prev }, ctx());
  assert.equal(prevAgain.errors.length, 0);
  assert.equal(prevAgain.skipped.length, 1);
  assert.equal(prevAgain.changes.length, 0);
});

function bigDutyState(count) {
  const state = seedState();
  for (let i = 0; i < count; i++) state.Members.push({ id: 'STU-8' + String(i).padStart(5, '0'), version: 1, name: 'QA Bulk ' + i, ic: '', sjamId: '', race: 'Cina', form: 'Form 1', joined: '2025-01-01', status: 'Active' });
  return state;
}
function weeklyRows(count) {
  return Array.from({ length: count }, (_, i) => ({ __excelRow: i + 2, memberId: 'STU-8' + String(i).padStart(5, '0'), activityName: 'Weekly Duty', date: '2026-06-15', hours: 1, note: '' }));
}

test('451-row Weekly Duty import: one commit exceeds the Firestore write cap, 150-row batches fit', () => {
  const crypto = require('node:crypto');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'admin', 'FirestoreStore.gs'), 'utf8') + ';this.Store = TCCDFirestoreStore;', sandbox);
  let manifest = null;
  const docs = {};
  let writes = 0;
  const store = sandbox.Store.create({
    projectId: 'qa', hash: value => crypto.createHash('sha256').update(value).digest('hex'), byteLength: value => Buffer.byteLength(value), validate: value => KPT.validateState(value),
    request(method, resource, body) {
      if (method === 'get') return manifest ? { fields: { json: { stringValue: JSON.stringify(manifest) } }, updateTime: 't' + writes } : null;
      if (resource.endsWith(':batchGet')) return body.documents.map(name => docs[name] && docs[name].rawFields ? { found: { name, fields: docs[name].rawFields } } : docs[name] === undefined ? { missing: name } : ({ found: { name, fields: { json: { stringValue: JSON.stringify(docs[name]) } } } }));
      writes = body.writes.length;
      body.writes.forEach(write => {
        if (!write.update) return;
        if (!write.update.fields.json) { docs[write.update.name] = { rawFields: write.update.fields }; return; }
        const value = JSON.parse(write.update.fields.json.stringValue);
        if (write.update.name.endsWith('/tccdPrivate/state')) manifest = value; else docs[write.update.name] = value;
      });
      return {};
    }
  });
  // Seed in chunks so the seed itself stays under the cap.
  const full = KPT.upgradeState(bigDutyState(451));
  const seed = KPT.copy(full);
  seed.Members = full.Members.slice(0, 200);
  store.initialize(seed);
  for (let start = 200; start < full.Members.length; start += 200) {
    const next = store.load();
    next.Members = full.Members.slice(0, start + 200);
    store.save(next);
  }
  const rows = weeklyRows(451);
  const whole = KPT.dutyImportRows(store.load(), { mode: 'records', rows }, ctx());
  assert.equal(whole.errors.length, 0, 'preview accepts the file');
  assert.throws(() => store.save(whole.state), /too large for one atomic save/, 'this is why the live import of 451 rows failed');
  for (let start = 0; start < rows.length; start += KPT.DUTY_IMPORT_BATCH_ROWS) {
    const batch = KPT.dutyImportRows(store.load(), { mode: 'records', skipExisting: true, rows: rows.slice(start, start + KPT.DUTY_IMPORT_BATCH_ROWS) }, ctx());
    assert.equal(batch.errors.length, 0);
    store.save(batch.state);
    assert.ok(writes <= 450);
  }
  const final = store.load();
  assert.equal(final.DutyRecords.length, 451);
  assert.equal(final.Activities.filter(row => row.name === 'Weekly Duty').length, 1, 'batches share one Weekly Duty activity');
});

test('demo transport: batch cap enforced, batched 451-row import with resume never duplicates', async () => {
  const transport = makeTransport(bigDutyState(451));
  await transport.setDemoRole('duty');
  const rows = weeklyRows(451);
  await assert.rejects(() => transport.call({ action: 'dutyImportCommit', mode: 'records', skipExisting: true, rows }), /At most 150 rows/);
  // First two batches land, then the "page reloads": the whole file is previewed again.
  await transport.call({ action: 'dutyImportCommit', mode: 'records', skipExisting: true, rows: rows.slice(0, 150) });
  await transport.call({ action: 'dutyImportCommit', mode: 'records', skipExisting: true, rows: rows.slice(150, 300) });
  const preview = await transport.call({ action: 'dutyImportPreview', mode: 'records', skipExisting: true, rows });
  assert.equal(preview.errors.length, 0);
  assert.equal(preview.skipped.length, 300);
  // Replaying a batch whose response was lost is harmless.
  await transport.call({ action: 'dutyImportCommit', mode: 'records', skipExisting: true, rows: rows.slice(150, 300) });
  await transport.call({ action: 'dutyImportCommit', mode: 'records', skipExisting: true, rows: rows.slice(300, 450) });
  const done = await transport.call({ action: 'dutyImportCommit', mode: 'records', skipExisting: true, rows: rows.slice(450) });
  assert.equal(done.records.length, 451);
});

test('cross-year records: 2025 and 2026 lines stay separate with no automatic Previous carry-over', () => {
  const state = seedState();
  const after2025 = KPT.dutyRecordSave(state, { memberId: 'STU-900001', activityId: 'A-1', date: '2025-12-31', hours: 5, note: 'NYE duty' }, ctx()).state;
  const both = KPT.dutyRecordSave(after2025, { memberId: 'STU-900001', activityId: 'A-1', date: '2026-01-02', hours: 3, note: 'New year duty' }, ctx()).state;
  assert.equal(both.DutyRecords.find(row => row.date === '2025-12-31').year, 2025, 'year is derived from date');
  assert.equal(both.DutyRecords.find(row => row.date === '2026-01-02').year, 2026);

  const report2026 = KPT.dutyReportBundle(both, { memberId: 'STU-900001', year: 2026 });
  assert.equal(report2026.lines.length, 1);
  assert.equal(report2026.lines[0].date, '2026-01-02');
  assert.equal(report2026.subtotal, 3);
  assert.equal(report2026.previousTotal, 0, 'no automatic carry-over from 2025 records');
  assert.equal(report2026.confirmed, false, 'existing 2025 records do not confirm the 2026 Previous balance');

  const report2025 = KPT.dutyReportBundle(both, { memberId: 'STU-900001', year: 2025 });
  assert.equal(report2025.lines.length, 1);
  assert.equal(report2025.lines[0].date, '2025-12-31');
  assert.equal(report2025.subtotal, 5);
});

test('previous 60+10=70: additive entries, cumulative math and date-sorted lines', () => {
  const state = seedState();
  const one = KPT.dutyPreviousSave(state, { memberId: 'STU-900001', year: 2026, hours: 60, note: '2025 close' }, ctx()).state;
  const two = KPT.dutyPreviousSave(one, { memberId: 'STU-900001', year: 2026, hours: 10, note: '2025 adjustment' }, ctx()).state;
  const previousOnly = KPT.dutyReportBundle(two, { memberId: 'STU-900001', year: 2026 });
  assert.equal(previousOnly.previousEntries.length, 2);
  assert.equal(previousOnly.previousTotal, 70, 'Previous entries sum: 60 + 10 = 70');
  assert.equal(previousOnly.confirmed, true);
  assert.equal(previousOnly.subtotal, 0);

  // Add 2026 records totalling 10 hours, deliberately out of date order.
  const late = KPT.dutyRecordSave(two, { memberId: 'STU-900001', activityId: 'A-2', date: '2026-03-01', hours: 6, note: '' }, ctx()).state;
  const done = KPT.dutyRecordSave(late, { memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', hours: 4, note: '' }, ctx()).state;
  const report = KPT.dutyReportBundle(done, { memberId: 'STU-900001', year: 2026 });
  assert.equal(report.previousTotal, 70);
  assert.equal(report.subtotal, 10);
  assert.equal(report.cumulative, 80);
  assert.equal(report.cumulative, report.previousTotal + report.subtotal);
  assert.deepEqual(report.lines.map(line => line.date), ['2026-02-01', '2026-03-01'], 'lines sorted by date asc');
  assert.equal(report.confirmed, true);
});

test('unconfirmed Previous blocks generateDutyRecord; a confirmed 0 is distinct', async () => {
  const state = seedState();
  const bare = KPT.dutyReportBundle(state, { memberId: 'STU-900002', year: 2026 });
  assert.equal(bare.confirmed, false, 'no Previous entries means unconfirmed');
  assert.equal(bare.previousTotal, 0);
  await assert.rejects(() => generateDutyRecord(bare), /Previous balance is not confirmed/);

  const zeroState = KPT.dutyPreviousSave(state, { memberId: 'STU-900002', year: 2026, hours: 0, note: 'confirmed zero balance' }, ctx()).state;
  const zeroReport = KPT.dutyReportBundle(zeroState, { memberId: 'STU-900002', year: 2026 });
  assert.equal(zeroReport.confirmed, true, 'an explicit 0 entry confirms the balance');
  assert.equal(zeroReport.previousTotal, 0);
  const bytes = await generateDutyRecord(zeroReport);
  assert.ok(bytes.length > 0, 'confirmed zero balance can generate the PDF');
});

test('duty proofs: bundle returns both, gather dedupes across applications, ZIP packs PDF + proofs', async () => {
  const transport = makeTransport(seedState());
  await transport.setDemoRole('duty');
  await transport.call({ action: 'dutyPreviousSave', memberId: 'STU-900001', year: 2026, hours: 60, note: '2025 close' });
  await transport.call({ action: 'dutyPreviousSave', memberId: 'STU-900001', year: 2026, hours: 10, note: '2025 adjustment' });
  await transport.call({ action: 'dutyRecordSave', memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', hours: 6, note: '' });
  await transport.call({ action: 'dutyRecordSave', memberId: 'STU-900001', activityId: 'A-2', date: '2026-03-01', hours: 4, note: '' });

  const b64One = Buffer.from('%PDF-1.4 mock duty proof one').toString('base64');
  const b64Two = Buffer.from('%PDF-1.4 mock duty proof two').toString('base64');
  await transport.call({ action: 'dutyProofUpload', activityId: 'A-1', fileName: 'proof1.pdf', mime: 'application/pdf', bytes: 28, base64: b64One });
  await transport.call({ action: 'dutyProofUpload', activityId: 'A-2', fileName: 'proof2.pdf', mime: 'application/pdf', bytes: 28, base64: b64Two });

  const bundle = await transport.call({ action: 'dutyReportBundle', memberId: 'STU-900001', year: 2026 });
  assert.equal(bundle.proofs.length, 2, 'dutyReportBundle.proofs returns both proofs');
  assert.deepEqual(bundle.proofs.map(proof => proof.activityId).sort(), ['A-1', 'A-2']);
  bundle.proofs.forEach(proof => assert.ok(proof.base64, 'proof carries its bytes'));

  assert.equal(bundle.report.previousTotal, 70);
  assert.equal(bundle.report.subtotal, 10);
  assert.equal(bundle.report.cumulative, 80);

  // Two applications sharing the same member+year: copy gatherDutyProofs semantics
  // (activityId Set) so the same proof is never collected twice.
  const applications = [{ memberId: 'STU-900001', year: 2026 }, { memberId: 'STU-900001', year: 2026 }];
  const seen = new Set();
  const gathered = [];
  for (const app of applications) {
    const one = await transport.call({ action: 'dutyReportBundle', memberId: app.memberId, year: app.year });
    (one.proofs || []).filter(proof => proof && proof.base64 && proof.activityId && !seen.has(proof.activityId)).forEach(proof => {
      seen.add(proof.activityId);
      gathered.push(proof);
    });
  }
  assert.equal(gathered.length, 2, 'the same proof appears once across two bundles');

  const pdfBytes = await generateDutyRecord(bundle.report);
  assert.ok(pdfBytes.length > 0);
  const proof1 = Buffer.from(b64One, 'base64');
  const proof2 = Buffer.from(b64Two, 'base64');
  const zip = KPTServicePDF.zipFiles({
    'Duty-Record-2026-QA.pdf': pdfBytes,
    'proofs/A-1.pdf': proof1,
    'proofs/A-2.pdf': proof2
  });
  assert.ok(zip.length > 0, 'ZIP bytes are non-empty');
  const latin = Buffer.from(zip).toString('latin1');
  assert.ok(latin.includes('Duty-Record-2026'), 'ZIP contains the Duty Record PDF name');
  assert.ok(latin.includes('proofs/'), 'ZIP contains the proofs folder');
});

test('duty save functions leave manual serviceApplications attachments untouched', () => {
  const state = seedState();
  state.serviceApplications = [{
    id: 'SVC-QA-1',
    version: 1,
    status: 'Preparing',
    applicant: { name: 'QA Cadet One', ic: '000001-01-0001' },
    attachments: [{ id: 'ATT-MANUAL-1', kind: 'duty', fileName: 'old-manual-duty.pdf', active: true }]
  }];
  const saved = KPT.dutyRecordSave(state, { memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', hours: 2, note: '' }, ctx());
  const proved = KPT.dutyProofSave(saved.state, { activityId: 'A-1', fileName: 'proof.pdf', mime: 'application/pdf', bytes: 25 }, ctx());
  const attachments = proved.state.serviceApplications[0].attachments;
  assert.equal(attachments.length, 1);
  assert.equal(attachments[0].fileName, 'old-manual-duty.pdf');
  assert.equal(attachments[0].active, true);
});


test('old access updates preserve Duty In Charge while an explicit empty list clears it', async () => {
  const transport = makeTransport(seedState());
  await transport.setDemoRole('owner');
  const email = 'duty@example.test';
  await transport.call({ action: 'setAccess', dutyInCharges: [email] });
  const legacy = await transport.call({ action: 'setAccess', admins: [] });
  assert.equal(legacy.dutyInCharges.join(','), email);
  const cleared = await transport.call({ action: 'setAccess', dutyInCharges: [] });
  assert.equal(cleared.dutyInCharges.length, 0);
});

test('guided Duty Record template skips its example and imports from row 13', async () => {
  const workbook = require('../src/workbook.js');
  global.KPTWorkbook = workbook;
  const { parseDutySheet } = require('../src/duty-record-ui.js');
  const state = seedState();
  let downloaded;
  const sandbox = {
    KPT,
    TextEncoder, TextDecoder,
    XLSX: global.XLSX,
    Blob: class { constructor(parts) { downloaded = parts[0]; } },
    URL: { createObjectURL: () => 'blob:qa' },
    document: {
      createElement: () => ({ click() {} }),
      body: { appendChild() {}, removeChild() {} }
    }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/workbook.js'), 'utf8'), sandbox);
  sandbox.KPTWorkbook.downloadDutyRecordTemplate(state);
  assert.deepEqual(parseDutySheet(downloaded, 'records', state), []);
  const book = global.XLSX.read(downloaded, { type: 'array' });
  const sheet = book.Sheets['Duty Records'];
  assert.equal(sheet.A9.v, 'Inter-school Sports Day');
  assert.equal(sheet.C9.v, '2026-03-14');
  global.XLSX.utils.sheet_add_aoa(sheet, [['External Sports Day', 'QA Cadet One', '2026-02-01', 3.5]], { origin: 'A13' });
  const rows = parseDutySheet(global.XLSX.write(book, { type: 'array', bookType: 'xlsx' }), 'records', state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].__excelRow, 13);
  assert.equal(rows[0].status, 'ok');
  assert.equal(rows[0].hours, 3.5);
  assert.equal(rows[0].activityName, 'External Sports Day');
  const result = KPT.dutyImportRows(state, { mode: 'records', rows }, ctx());
  assert.deepEqual(result.errors, []);
  assert.equal(result.state.Activities.at(-1).name, 'External Sports Day');
});

test('manual duty batch creates one named external activity and saves all rows atomically', () => {
  const state = seedState();
  const entry = { date: '2026-02-14', activityName: 'External Sports Day', hours: 3.5 };
  const rows = [{ ...entry, memberId: 'STU-900001' }, { ...entry, memberId: 'STU-900002' }];
  const saved = KPT.dutyImportRows(state, { mode: 'records', rows }, ctx());
  assert.deepEqual(saved.errors, []);
  assert.equal(saved.state.Activities.length, state.Activities.length + 1);
  assert.equal(saved.state.DutyRecords.length, 2);
  assert.equal(saved.state.DutyRecords[0].activityId, saved.state.DutyRecords[1].activityId);
  const invalid = KPT.dutyImportRows(state, { mode: 'records', rows: [rows[0], { ...rows[1], hours: 25 }] }, ctx());
  assert.equal(invalid.state, null);
  assert.equal(state.DutyRecords.length, 0);
});

test('dutyBootstrap carries old Annual Duty hours so Previous is not entered as 0 by mistake', async () => {
  const state = seedState();
  state.Duty.push(
    { id: 'DUT-QA-1', version: 1, memberId: 'STU-900001', year: 2024, hours: 120 },
    { id: 'DUT-QA-2', version: 1, memberId: 'STU-900001', year: 2025, hours: 80.5 },
    { id: 'DUT-QA-3', version: 1, memberId: 'STU-900002', year: 2025, hours: null }
  );
  const transport = makeTransport(state);
  await transport.setDemoRole('duty');
  const boot = await transport.call({ action: 'dutyBootstrap' });
  assert.deepEqual(boot.legacy.map(row => Object.keys(row).sort().join(',')), ['hours,memberId,year', 'hours,memberId,year'], 'only member, year and hours; blank hours skipped');
  const before2026 = boot.legacy.filter(row => row.memberId === 'STU-900001' && row.year < 2026).reduce((sum, row) => sum + row.hours, 0);
  assert.equal(before2026, 200.5);
  // Why the hint matters: once a Previous row exists, SSS hours come from the ledger only.
  assert.equal(KPT.awardEligibility(state).members.find(row => row.memberId === 'STU-900001').lifetimeDutyHours, 200.5);
  const zeroed = KPT.copy(state);
  zeroed.DutyPrevious.push({ id: 'P-QA', version: 1, memberId: 'STU-900001', year: 2026, hours: 0, note: '' });
  assert.equal(KPT.awardEligibility(zeroed).members.find(row => row.memberId === 'STU-900001').lifetimeDutyHours, 0);
});

test('every admin nav key has an English and Chinese label', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'src', 'admin.js'), 'utf8');
  const i18n = fs.readFileSync(path.join(__dirname, '..', 'src', 'i18n.js'), 'utf8');
  const navBlock = admin.slice(admin.indexOf('const nav = {'), admin.indexOf('const ocNav'));
  const keys = [...new Set([...navBlock.matchAll(/\['([A-Za-z]+)', '/g)].map(match => match[1]))];
  assert.ok(keys.includes('Finance'));
  const zhStart = i18n.indexOf("'nav.Overview'", i18n.indexOf("'nav.Overview'") + 1);
  for (const key of keys) {
    const needle = "'nav." + key + "':";
    assert.ok(i18n.indexOf(needle) >= 0 && i18n.indexOf(needle) < zhStart, 'missing English label for nav.' + key);
    assert.ok(i18n.indexOf(needle, zhStart) >= 0, 'missing Chinese label for nav.' + key);
  }
});

function fakeFirestore(withCache, options = {}) {
  const crypto = require('node:crypto');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'admin', 'FirestoreStore.gs'), 'utf8') + ';this.Store = TCCDFirestoreStore;', sandbox);
  let manifest = null;
  let updateTime = 'v0';
  let commits = 0;
  const docs = {};
  const counter = { reads: 0, writes: 0 };
  const memory = new Map();
  const store = sandbox.Store.create({
    projectId: 'qa', hash: value => crypto.createHash('sha256').update(value).digest('hex'), byteLength: value => Buffer.byteLength(value), validate: value => KPT.validateState(value),
    cache: withCache ? { get: key => memory.get(key) || null, put: (key, value) => memory.set(key, value) } : undefined,
    packedSnapshots: options.packedSnapshots,
    request(method, resource, body) {
      if (method === 'get') { counter.reads += 1; return manifest ? { fields: { json: { stringValue: JSON.stringify(manifest) } }, updateTime } : null; }
      if (resource.endsWith(':batchGet')) {
        counter.reads += body.documents.length;
        return body.documents.map(name => docs[name] && docs[name].rawFields ? { found: { name, fields: docs[name].rawFields } } : docs[name] === undefined ? { missing: name } : ({ found: { name, fields: { json: { stringValue: JSON.stringify(docs[name]) } } } }));
      }
      if (body.writes.length > 450) throw new Error('over cap');
      counter.writes += body.writes.length;
      updateTime = 'v' + ++commits;
      body.writes.forEach(write => {
        if (!write.update) return;
        if (!write.update.fields.json) { docs[write.update.name] = { rawFields: write.update.fields }; return; }
        const value = JSON.parse(write.update.fields.json.stringValue);
        if (write.update.name.endsWith('/tccdPrivate/state')) manifest = value; else docs[write.update.name] = value;
      });
      return { writeResults: body.writes.map(() => ({ updateTime })), commitTime: updateTime };
    }
  });
  return { store, counter, memory };
}

test('Firestore snapshot cache: Duty import flow reads the whole database once instead of every request', () => {
  const run = (withCache, options) => {
    const { store, counter } = fakeFirestore(withCache, options);
    const full = KPT.upgradeState(bigDutyState(451));
    const seed = KPT.copy(full);
    seed.Members = full.Members.slice(0, 200);
    store.initialize(seed);
    for (let start = 200; start < full.Members.length; start += 200) {
      const next = store.load();
      next.Members = full.Members.slice(0, start + 200);
      store.save(next);
    }
    counter.reads = 0;
    const rows = weeklyRows(451);
    store.load(); // dutyBootstrap
    KPT.dutyImportRows(store.load(), { mode: 'records', skipExisting: true, rows }, ctx()); // preview
    for (let start = 0; start < rows.length; start += KPT.DUTY_IMPORT_BATCH_ROWS) {
      const batch = KPT.dutyImportRows(store.load(), { mode: 'records', skipExisting: true, rows: rows.slice(start, start + KPT.DUTY_IMPORT_BATCH_ROWS) }, ctx());
      store.save(batch.state);
    }
    const after = store.load(); // next page open
    assert.equal(after.DutyRecords.length, 451);
    return counter.reads;
  };
  const without = run(false, { packedSnapshots: false });
  const packedOnly = run(false);
  const withCache = run(true);
  if (process.env.SHOW_READS) console.log('reads without cache', without, 'packed snapshot only', packedOnly, 'with cache', withCache);
  assert.ok(withCache <= 8, 'cached flow costs only manifest reads, got ' + withCache);
  assert.ok(without > 2000, 'uncached flow re-reads every record per request, got ' + without);
  // No script cache at all (cache evicted, new Worker isolate): the packed snapshot
  // costs a few reads per load instead of one read per record.
  assert.ok(packedOnly <= 40, 'packed snapshot flow reads a few documents per load, got ' + packedOnly);
});

test('Firestore snapshot cache never serves stale data after another writer saves', () => {
  const { store, memory } = fakeFirestore(true);
  store.initialize(KPT.upgradeState(seedState()));
  const first = store.load();
  // Another writer (e.g. the fast worker) commits without touching this cache.
  const other = KPT.dutyRecordSave(first, { memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', hours: 2, note: '' }, ctx()).state;
  memory.clear();
  store.save(other);
  memory.clear();
  const reloaded = store.load();
  assert.equal(reloaded.DutyRecords.length, 1);
  // A cache entry for an old updateTime is ignored once the manifest moves on.
  memory.set('v0', JSON.stringify(KPT.upgradeState(seedState())));
  assert.equal(store.load().DutyRecords.length, 1);
});

test('public directory shows only the SSS lifetime Duty total, never record details', () => {
  const state = seedState();
  // Legacy annual Duty only → sum of annual hours.
  state.Duty.push({ id: 'D-1', version: 1, memberId: 'STU-900001', year: 2025, hours: 40.5 }, { id: 'D-2', version: 1, memberId: 'STU-900001', year: 2026, hours: 20 });
  let pub = KPT.projectPublic(state);
  assert.equal(pub.members[0].dutyHours, 60.5);
  assert.equal(pub.members[1].dutyHours, 0);
  // Once ledger rows exist → Previous balance + latest year's records, same as SSS eligibility.
  state.DutyPrevious.push({ id: 'P-1', version: 1, memberId: 'STU-900001', year: 2026, hours: 100, note: 'SECRET_PREV_NOTE' });
  state.DutyRecords.push({ id: 'R-1', version: 1, memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', year: 2026, hours: 3.25, note: 'SECRET_RECORD_NOTE' });
  pub = KPT.projectPublic(state);
  const sss = KPT.awardEligibility(state).members.find(row => row.memberId === 'STU-900001').lifetimeDutyHours;
  assert.equal(pub.members[0].dutyHours, 103.25);
  assert.equal(pub.members[0].dutyHours, sss);
  const json = JSON.stringify(pub);
  assert.doesNotMatch(json, /SECRET_|QA Activity|000001-01-0001|2026-02-01/);
  assert.deepEqual(Object.keys(pub.members[0]), ['name', 'sjamId', 'status', 'awards', 'dutyHours']);
});

test('Apps Script Duty saves republish the public directory so its Duty hours stay current', () => {
  const calls = [];
  const sandbox = { KPT, backup_: () => {}, commit_: state => calls.push(['commit', state.revision]), sync_: state => { calls.push(['sync', state.revision, KPT.projectPublic(state).members[0].dutyHours]); return { ok: true }; }, dutyWorkspaceData_: state => ({ revision: state.revision }) };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'admin', 'DutyRecords.gs'), 'utf8'), sandbox);
  const state = seedState();
  sandbox.dutyRecordAction_('dutyRecordSave', state, { memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', hours: 4, note: '' }, ctx());
  assert.deepEqual(calls.map(row => row[0]), ['commit', 'sync']);
  assert.equal(calls[1][2], 4);
  calls.length = 0;
  sandbox.dutyImportCommit_(state, { mode: 'records', rows: [{ __excelRow: 2, memberId: 'STU-900002', activityName: 'Weekly Duty', date: '2026-06-15', hours: 2, note: '' }] }, ctx());
  assert.deepEqual(calls.map(row => row[0]), ['commit', 'sync']);
});

test('F12: Efficient duty hours use the Duty Record yearly total, falling back to Annual Duty', () => {
  const state = seedState();
  // Old year: only Annual Duty → unchanged behaviour.
  state.Duty.push({ id: 'D-2025', version: 1, memberId: 'STU-900001', year: 2025, hours: 70 });
  assert.equal(KPT.summary(state, 'STU-900001', 2025).hours, 70);
  // New year: only Duty Record rows → their sum counts.
  state.DutyRecords.push(
    { id: 'R-1', version: 1, memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', year: 2026, hours: 30.5, note: '' },
    { id: 'R-2', version: 1, memberId: 'STU-900001', activityId: 'A-2', date: '2026-03-01', year: 2026, hours: 31, note: '' },
    { id: 'R-3', version: 1, memberId: 'STU-900001', activityId: 'A-2', date: '2026-03-02', year: 2026, hours: null, note: '' },
    { id: 'R-4', version: 1, memberId: 'STU-900002', activityId: 'A-1', date: '2026-02-01', year: 2026, hours: 5, note: '' }
  );
  assert.equal(KPT.summary(state, 'STU-900001', 2026).hours, 61.5);
  assert.equal(KPT.summary(state, 'STU-900002', 2026).hours, 5);
  // Both for the same year → the bigger total, so a half-entered year never drops hours.
  state.Duty.push({ id: 'D-2026', version: 1, memberId: 'STU-900002', year: 2026, hours: 65 });
  assert.equal(KPT.summary(state, 'STU-900002', 2026).hours, 65);
  // A Duty Record in another year does not leak in.
  assert.equal(KPT.summary(state, 'STU-900002', 2025).hours, null);
  // Annual Duty data is never changed by this.
  assert.equal(state.Duty.length, 2);
});

test('F12: admin projection carries Duty Records so Efficient matches on the admin page', () => {
  const state = seedState();
  state.access = state.access || {};
  state.DutyRecords.push({ id: 'R-1', version: 1, memberId: 'STU-900001', activityId: 'A-1', date: '2026-02-01', year: 2026, hours: 60, note: '' });
  const view = KPT.projectForActor(state, { email: 'admin@example.test', admin: true });
  assert.equal(view.DutyRecords.length, 1);
  assert.equal(KPT.summary(view, 'STU-900001', 2026).hours, 60);
});

test('Annual Duty is a button inside Duty Record, not a sidebar item', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'src', 'admin.js'), 'utf8');
  assert.match(admin, /const MAIN_NAV = \['Members', 'Activities', 'DutyRecord', 'Documents'\];/);
  assert.match(admin, /annualDuty, initialTab: dutyTabWanted \}\);/, 'admin passes annualDuty to the Duty Record workspace');
  const ui = fs.readFileSync(path.join(__dirname, '..', 'src', 'duty-record-ui.js'), 'utf8');
  assert.match(ui, /data-action="navigate" data-id="Duty"/, 'Annual Duty chip sits in the Duty Record tab row');
  assert.match(admin, /data-action="dutyTab"/, 'Annual Duty page shows the same Duty Record tab row');
});
