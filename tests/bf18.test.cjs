const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'build-finance-templates.cjs')], { stdio: 'ignore' });
require('../src/finance-templates.js');
const Zip = require('../src/finance-workbook.js');
const BF = require('../src/bf18.js');

// Fictional members only.
function fixture(count) {
  const Members = [];
  const Attendance = [];
  const Awards = [];
  const races = ['Melayu', 'Cina', 'India', 'Other'];
  for (let i = 0; i < count; i++) {
    const id = 'M' + i;
    Members.push({ id, name: 'Test Person ' + String(i).padStart(3, '0'), ic: '0801010100' + String(i % 10).padStart(2, '0'), sjamId: String(900000 + i), race: races[i % 4], form: i === 0 ? 'Adult' : 'Form 3', joined: '2025-01-01', status: 'Active' });
    Attendance.push({ id: 'A' + i, activityId: 'INSP', memberId: id, present: i % 3 !== 1 });
  }
  Members.push({ id: 'OLD', name: 'Graduated Person', ic: '', sjamId: '', race: '', form: 'Form 5', joined: '2020-01-01', status: 'Graduated' });
  Awards.push({ id: 'W1', memberId: 'M2', category: 'Promotion', level: 'Sergeant', archived: false });
  return { Members, Attendance, Awards, Enrolments: [], Activities: [{ id: 'INSP', name: 'Annual Inspection', date: '2025-12-06', tags: ['DIM', 'Inspection'], archived: false }, { id: 'D1', name: 'DIM', date: '2025-11-01', tags: ['DIM'], archived: false }] };
}

test('BF18 roster: Inspection attendance gives H/TH, adults are Pegawai, ranks and counts', () => {
  const state = fixture(6);
  assert.deepEqual(BF.inspections(state).map(a => a.id), ['INSP']);
  const rows = BF.buildRows(state, state.Activities[0], { activities: { INSP: { status: { M3: 'K' } } } });
  assert.equal(rows.length, 6, 'graduated member without attendance is left out');
  assert.equal(rows[0].memberId, 'M0');
  assert.equal(rows[0].category, 'Ahli Dewasa');
  assert.equal(rows[0].pangkat, '');
  assert.equal(rows[1].memberId, 'M2');
  assert.equal(rows[1].pangkat, 'Sergeant');
  assert.equal(rows.find(r => r.memberId === 'M1').pangkat, '');
  assert.equal(rows.find(r => r.memberId === 'M1').status, 'TH');
  assert.equal(rows.find(r => r.memberId === 'M3').status, 'K');
  assert.equal(rows.find(r => r.memberId === 'M4').kaum, 'M');
  assert.equal(rows.find(r => r.memberId === 'M0').gender, 'P');
  assert.equal(rows.find(r => r.memberId === 'M1').gender, 'L');
  const t = BF.tally(rows);
  assert.equal(t.kedatangan.JUMLAH.JUMLAH.L + t.kedatangan.JUMLAH.JUMLAH.P, 6);
  assert.equal(t.kedatangan.K['Ahli Kadet'].L, 1);
  assert.equal(t.kaum.JUMLAH.JUMLAH, 6);
  assert.equal(t.exempt, 1);
  assert.equal(BF.malayDate('2025-12-06'), '6 DISEMBER 2025');
});

const report = (state, saved) => ({ date: '2025-12-06', perbarisan: BF.DIVISION.perbarisan, kawasan: BF.DIVISION.kawasan, negeri: BF.DIVISION.negeri, tempat: 'SMJK TRIANG', exempt: '', rows: BF.buildRows(state, state.Activities[0], saved || {}) });
const sheetNames = files => [...new TextDecoder().decode(files.get('xl/workbook.xml')).matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]);

test('BF18 Excel: small list stays on page 1 and the Pg2 sheet is removed', async () => {
  const state = fixture(12);
  const files = await Zip.readZip(await BF.createWorkbook(report(state)));
  assert.deepEqual(sheetNames(files), ['BF18 (Pg1 &amp; Last)']);
  assert.ok(!files.has('xl/worksheets/sheet2.xml'));
  const xml = new TextDecoder().decode(files.get('xl/worksheets/sheet1.xml'));
  assert.match(xml, /<c r="B9"[^>]*t="inlineStr"><is><t xml:space="preserve">pada 6 DISEMBER 2025<\/t>/);
  assert.match(xml, /<c r="A55" s="\d+" t="inlineStr"><is><t xml:space="preserve">900000<\/t>/);
  assert.match(xml, /<c r="BE17" s="\d+"><v>\d+<\/v><\/c>/);
  assert.match(xml, /<brk id="46"/);
});

test('BF18 Excel: more than 40 names adds BF18 (Pg2) pages', async () => {
  const state = fixture(105);
  const files = await Zip.readZip(await BF.createWorkbook(report(state)));
  assert.deepEqual(sheetNames(files), ['BF18 (Pg1 &amp; Last)', 'BF18 (Pg2)', 'BF18 (Pg3)']);
  const pg3 = new TextDecoder().decode(files.get('xl/worksheets/sheet3.xml'));
  assert.match(pg3, /<c r="A9" s="\d+" t="inlineStr">/);
  const types = new TextDecoder().decode(files.get('[Content_Types].xml'));
  assert.match(types, /sheet3\.xml/);
});
