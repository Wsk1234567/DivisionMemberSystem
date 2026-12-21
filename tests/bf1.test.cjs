const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'build-finance-templates.cjs')], { stdio: 'ignore' });
require('../src/finance-templates.js');
const Zip = require('../src/finance-workbook.js');
const KPT = require('../src/domain.js');
const BF = require('../src/bf1.js');

// Fictional members only.
function fixture(count) {
  const Members = [];
  const Attendance = [];
  const Awards = [];
  const Exams = [];
  const DutyRecords = [];
  const races = ['Melayu', 'Cina', 'India', 'Other'];
  const Activities = [{ id: 'INSP', name: 'Annual Inspection', date: '2025-12-06', tags: ['DIM', 'Inspection'], archived: false }];
  for (let d = 1; d <= 12; d++) Activities.push({ id: 'D' + d, name: 'DIM ' + d, date: '2025-' + String(d).padStart(2, '0') + '-10', tags: ['DIM'], archived: false });
  for (let i = 0; i < count; i++) {
    const id = 'M' + i;
    Members.push({ id, name: 'Test Person ' + String(i).padStart(3, '0'), ic: '0801010100' + String(i % 10).padStart(2, '0'), sjamId: String(900100 - i), race: races[i % 4], form: i === 0 ? 'Adult' : 'Form 3', joined: '2025-01-01', status: 'Active' });
  }
  return { Members, Attendance, Awards, Exams, DutyRecords, Duty: [], Enrolments: [], Activities };
}
// Member M1: fully efficient with a BFA exam. Member M2: same but only an AFA exam.
function efficientSetup(state) {
  ['M1', 'M2'].forEach(memberId => {
    state.Activities.forEach(a => state.Attendance.push({ id: 'A-' + memberId + a.id, activityId: a.id, memberId, present: true }));
    for (let d = 1; d <= 6; d++) state.DutyRecords.push({ id: 'R-' + memberId + d, memberId, activityId: '', date: '2025-03-0' + d, year: 2025, hours: 10, note: '' });
  });
  state.Exams.push({ id: 'E1', memberId: 'M1', activityId: '', type: 'BFA (Renew)', date: '2025-06-15', result: 'Pass', attended: true, certificate: '', archived: false });
  state.Exams.push({ id: 'E2', memberId: 'M2', activityId: '', type: 'AFA', date: '2025-06-15', result: 'Pass', attended: true, certificate: '', archived: false });
  state.Exams.push({ id: 'E3', memberId: 'M2', activityId: '', type: 'Home Nursing', date: '2025-07-01', result: 'Fail', attended: true, certificate: '', archived: false });
}

test('Efficient: only BFA / EFA exams count; Owner override wins and keeps the rule result', () => {
  const state = fixture(4);
  efficientSetup(state);
  assert.equal(KPT.summary(state, 'M1', 2025).efficient, 'Efficient');
  const m2 = KPT.summary(state, 'M2', 2025);
  assert.equal(m2.exam, false);
  assert.equal(m2.efficient, 'Pending', 'AFA / Home Nursing are not evidence either way');
  assert.ok(KPT.isEfficiencyExam('EFA (Recert)') && KPT.isEfficiencyExam('BFA') && !KPT.isEfficiencyExam('AFA') && !KPT.isEfficiencyExam('Home Nursing'));
  state.Enrolments.push({ id: 'EN1', memberId: 'M2', year: 2025, form: 'Form 3', status: 'Active', effOverride: 'Efficient', effReason: 'Sick, exam missed' });
  const over = KPT.summary(state, 'M2', 2025);
  assert.equal(over.efficient, 'Efficient');
  assert.equal(over.ruleEfficient, 'Pending');
  // A failed BFA does not count: the year is Not efficient, and BF1 writes no date.
  state.Exams.push({ id: 'E4', memberId: 'M1', activityId: '', type: 'EFA', date: '2025-08-01', result: 'Fail', attended: true, certificate: '', archived: false });
  state.Exams.find(row => row.id === 'E1').result = 'Fail';
  assert.equal(KPT.summary(state, 'M1', 2025).efficient, 'Not efficient');
  state.Exams.find(row => row.id === 'E1').result = 'Pending';
  state.Exams.pop();
  assert.equal(KPT.summary(state, 'M1', 2025).efficient, 'Pending');
  state.Exams.find(row => row.id === 'E1').result = 'Pass';
  assert.equal(over.override, 'Efficient');
  assert.equal(over.overrideReason, 'Sick, exam missed');
});

function liveState() {
  const state = KPT.empty();
  state.Members.push(KPT.normalize('Members', { id: 'S1', version: 1, name: 'Test Person', status: 'Active', form: 'Form 3' }));
  state.Enrolments.push(KPT.normalize('Enrolments', { id: 'EN1', version: 1, memberId: 'S1', year: 2025, form: 'Form 3', status: 'Active' }));
  return state;
}
const ctx = extra => Object.assign({ actor: 'someone@example.com', now: '2025-12-01T00:00:00Z', uuid: () => 'U' + Math.random().toString(36).slice(2) }, extra);

test('Efficient override: Owner only, reason needed, other saves keep it', () => {
  const state = liveState();
  const row = Object.assign({}, state.Enrolments[0], { effOverride: 'Efficient', effReason: '' });
  assert.throws(() => KPT.mutate(state, { action: 'save', table: 'Enrolments', row, revision: state.revision }, ctx({ isOwner: true })), /reason/);
  row.effReason = 'Special case';
  assert.throws(() => KPT.mutate(state, { action: 'save', table: 'Enrolments', row, revision: state.revision }, ctx({ isOwner: false })), /Only the Owner/);
  const next = KPT.mutate(state, { action: 'save', table: 'Enrolments', row, revision: state.revision }, ctx({ isOwner: true }));
  assert.equal(next.Enrolments[0].effOverride, 'Efficient');
  // A Secretary saving the member keeps the override.
  const member = Object.assign({}, next.Members[0], { name: 'Test Person Two' });
  const after = KPT.mutate(next, { action: 'save', table: 'Members', row: member, revision: next.revision, year: 2025 }, ctx({ isOwner: false }));
  assert.equal(after.Enrolments[0].effOverride, 'Efficient');
  assert.equal(after.Enrolments[0].effReason, 'Special case');
});

test('BF1 rows: Active only, adult first then SJAM ID, system columns', () => {
  const state = fixture(5);
  efficientSetup(state);
  state.Members.push({ id: 'OLD', name: 'Graduated Person', ic: '', sjamId: '1', race: 'Cina', form: 'Form 5', joined: '2020-01-01', status: 'Graduated' });
  state.Members.push({ id: 'WD', name: 'Left Person', ic: '', sjamId: '2', race: 'Cina', form: 'Form 2', joined: '2020-01-01', status: 'Active' });
  state.Enrolments.push({ id: 'EW', memberId: 'WD', year: 2025, form: 'Form 2', status: 'Withdrawn' });
  state.Awards.push({ id: 'W1', memberId: 'M3', category: 'Promotion', level: 'Sergeant', archived: false });
  const rows = BF.buildRows(state, 2025, { years: { 2025: { status: { M4: 'K' } } } });
  assert.deepEqual(rows.map(r => r.memberId), ['M0', 'M4', 'M3', 'M2', 'M1']);
  const m1 = rows.find(r => r.memberId === 'M1');
  assert.equal(m1.name, 'TEST PERSON 001');
  assert.equal(m1.ic, '080101010001');
  assert.equal(m1.pcDate, '15/6/2025');
  assert.equal(m1.dim, 13);
  assert.equal(m1.status, 'H');
  assert.equal(m1.hours, 60);
  assert.equal(m1.cekap, 'YA');
  const m2 = rows.find(r => r.memberId === 'M2');
  assert.equal(m2.pcDate, '', 'AFA is not a Pertolongan Cemas (BFA/EFA) date here');
  assert.equal(m2.rawatDate, '', 'Home Nursing was a Fail: no date');
  assert.equal(m2.cekap, '', 'Pending stays blank');
  assert.equal(rows.find(r => r.memberId === 'M4').status, 'K');
  assert.equal(rows.find(r => r.memberId === 'M0').jawatan, 'Pegawai Bahagian/Pegawai Muda Bahagian');
  assert.equal(rows.find(r => r.memberId === 'M3').jawatan, 'Sarjan');
  assert.equal(rows.find(r => r.memberId === 'M4').jawatan, 'Ahli');
  const t = BF.tally(rows);
  // M0 adult, IC ends 00 -> P (Perawatan Dewasa), race Melayu.
  assert.equal(t.counts['Pegawai Bahagian/Pegawai Muda Bahagian']['P-Dewasa'].M, 1);
  // M1 ends 01 -> L, Cina.
  assert.equal(t.counts.Ahli['L-Kadet'].C, 1);
  const total = Object.values(t.counts.JUMLAH).reduce((sum, g) => sum + g.M + g.C + g.I + g.L, 0);
  assert.equal(total, 5);
});

const sheetNames = files => [...new TextDecoder().decode(files.get('xl/workbook.xml')).matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]);
const report = (state, header) => ({ year: 2025, header: header || BF.defaultHeader(state), extra: { kesBertugas: '3', ambulans: '1' }, rows: BF.buildRows(state, 2025, {}) });

test('BF1 Excel: header, Keanggotaan counts, list page; 30 names a page', async () => {
  const state = fixture(12);
  efficientSetup(state);
  const files = await Zip.readZip(await BF.createWorkbook(report(state)));
  assert.deepEqual(sheetNames(files), ['BF1-Pg1', 'BF1-Pg2']);
  const p1 = new TextDecoder().decode(files.get('xl/worksheets/sheet1.xml'));
  assert.match(p1, /<c r="A3"[^>]*t="inlineStr"><is><t xml:space="preserve">PENYATA TAHUNAN DAN REKOD untuk tahun berakhir 31hb Disember, 2025<\/t>/);
  assert.match(p1, /<c r="D4"[^>]*><is><t xml:space="preserve">PAHANG<\/t>/);
  assert.match(p1, /<c r="F9"[^>]*><is><t xml:space="preserve">TEST PERSON 000<\/t>/);
  assert.match(p1, /<c r="G36"[^>]*t="n"><v>3<\/v>/);
  assert.match(p1, /<c r="Q23"[^>]*t="n"><v>1<\/v>/, 'adult M0: Perawatan Dewasa, Melayu, Pegawai Bahagian');
  assert.doesNotMatch(p1, /LEE CHEE WEE/);
  const p2 = new TextDecoder().decode(files.get('xl/worksheets/sheet2.xml'));
  assert.match(p2, /<c r="C9"[^>]*><is><t xml:space="preserve">TEST PERSON 000<\/t>/);
  assert.match(p2, /<c r="K\d+"[^>]*><is><t xml:space="preserve">YA<\/t>/);
  assert.match(p2, /<c r="F\d+"[^>]*><is><t xml:space="preserve">15\/6\/2025<\/t>/);

  const big = fixture(65);
  const files2 = await Zip.readZip(await BF.createWorkbook(report(big)));
  assert.deepEqual(sheetNames(files2), ['BF1-Pg1', 'BF1-Pg2', 'BF1-Pg2 (2)', 'BF1-Pg2 (3)']);
  const last = new TextDecoder().decode(files2.get('xl/worksheets/sheet4.xml'));
  assert.match(last, /<c r="C13"[^>]*><is>/);
  assert.match(last, /<c r="C14"[^>]*\/>/);
});

test('SJAM ID drops the state prefix on BF1 and BF18', () => {
  const BF18 = require('../src/bf18.js');
  const state = fixture(2);
  state.Members[1].sjamId = 'PH11-012345';
  assert.equal(BF.buildRows(state, 2025, {}).find(r => r.memberId === 'M1').sjamId, '012345');
  state.Activities[0].tags = ['Inspection'];
  assert.equal(BF18.buildRows(state, state.Activities[0], {}).find(r => r.memberId === 'M1').sjamId, '012345');
});
