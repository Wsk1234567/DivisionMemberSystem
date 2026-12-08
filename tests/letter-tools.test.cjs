const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

global.atob = s => Buffer.from(s, 'base64').toString('binary');
global.btoa = s => Buffer.from(s, 'binary').toString('base64');
const pdfLibSrc = fs.readFileSync(path.join(__dirname, '..', 'vendor', 'pdf-lib.min.js'), 'utf8');
const pdfLibModule = { exports: {} };
new Function('exports', 'module', 'self', 'window', 'global', pdfLibSrc)(pdfLibModule.exports, pdfLibModule, global, global, global);
global.PDFLib = pdfLibModule.exports;
const L = require('../src/letter-pdf.js');

// Fictional stand-in base PDFs with the same page sizes as the Word exports.
async function fakeBase(layout, label) {
  const { PDFDocument, StandardFonts } = global.PDFLib;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < layout.pageCount; i++) {
    const page = doc.addPage(layout.pageSize);
    page.drawText(label + ' page ' + (i + 1), { x: 60, y: 100, size: 10, font });
  }
  return doc.save();
}
const pageCount = async bytes => (await global.PDFLib.PDFDocument.load(bytes)).getPageCount();
const consentData = n => ({
  program: 'Test Camp 2026',
  venue: 'Dewan Contoh, Bandar Fiksyen',
  dates: Array.from({ length: n }, (_, i) => ({ date: '2026-12-' + String(14 + i).padStart(2, '0'), start: '09:00', end: '17:00' }))
});
const ncoData = { name: 'Ahmad Contoh', ic: '000101019999', currentRank: 'Lance Corporal', newRank: 'Corporal', letterDate: '2026-06-20', refNo: 3 };

test('consent date rows use Malay month and day names with 12-hour times', () => {
  assert.equal(L.formatConsentRow({ date: '2026-12-14', start: '09:00', end: '17:00' }), '14 DISEMBER 2026 (ISNIN), 9.00AM HINGGA 5.00PM');
  assert.equal(L.formatConsentRow({ date: '2026-12-16', start: '12:30', end: '00:15' }), '16 DISEMBER 2026 (RABU), 12.30PM HINGGA 12.15AM');
  assert.equal(L.formatConsentRow({ date: '2026-08-02' }), '2 OGOS 2026 (AHAD)');
  assert.throws(() => L.formatConsentRow({ date: '2026-02-30' }), /valid date/);
});

test('NCO letter helpers format ordinal dates, refs, IC and ranks', () => {
  assert.equal(L.letterDateText('2026-06-20'), '20th June 2026');
  assert.deepEqual(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-11', '2026-01-12', '2026-01-13', '2026-01-21', '2026-01-22', '2026-01-23'].map(L.letterDateText).map(s => s.split(' ')[0]),
    ['1st', '2nd', '3rd', '11th', '12th', '13th', '21st', '22nd', '23rd']);
  assert.equal(L.formatRef('2026-06-20', 3), 'SJAM/KPT/CNCO/APP/26-3');
  assert.throws(() => L.formatRef('2026-06-20', 0), /Ref number/);
  assert.equal(L.formatIc('000101019999'), '000101-01-9999');
  assert.equal(L.titleCase('AHMAD BIN CONTOH'), 'Ahmad bin Contoh');
  const awards = [{ memberId: 'm1', category: 'Promotion', level: 'Lance Corporal' }, { memberId: 'm1', category: 'Promotion', level: 'Corporal', archived: true }];
  assert.equal(L.currentRank(awards, 'm1'), 'Lance Corporal');
  assert.equal(L.currentRank(awards, 'm2'), 'Cadet');
  assert.equal(L.nextRank('Cadet'), 'Lance Corporal');
  assert.equal(L.nextRank('Cadet Leader'), '');
});

test('consent letter fills 1 to 6 date rows on one page', async () => {
  const base = await fakeBase(L.CONSENT_LAYOUT, 'Consent');
  for (const n of [1, 3, 6]) {
    const bytes = await L.buildConsentPdf(base, consentData(n));
    assert.equal(await pageCount(bytes), 1);
  }
});

test('consent letter refuses missing fields, Chinese text and too many rows', async () => {
  const base = await fakeBase(L.CONSENT_LAYOUT, 'Consent');
  await assert.rejects(L.buildConsentPdf(base, { ...consentData(1), program: '' }), /program name/);
  await assert.rejects(L.buildConsentPdf(base, { ...consentData(1), venue: '礼堂' }), /English letters only/);
  await assert.rejects(L.buildConsentPdf(base, consentData(10)), /Too many lines/);
});

test('NCO letter fills a one-page base and wraps the appointment sentence in two lines', async () => {
  const base = await fakeBase(L.NCO_LAYOUT, 'NCO');
  const bytes = await L.buildNcoPdf(base, ncoData);
  assert.equal(await pageCount(bytes), 1);
  const font = await (await global.PDFLib.PDFDocument.create()).embedFont(global.PDFLib.StandardFonts.Helvetica);
  for (const rank of L.RANKS) {
    const runs = [{ text: 'With reference to the SJAM General Regulations 3-8, we are pleased to promote to the rank of ' + rank + ' with effect from ' }]
      .concat(L.letterDateParts('2026-09-30')).concat([{ text: '.' }]);
    const lines = L.layoutParagraph(runs, font, 11, L.NCO_LAYOUT.paraIndentX, L.NCO_LAYOUT.left, L.NCO_LAYOUT.right);
    assert.equal(lines.length, 2, rank);
    const lastPiece = lines[0][lines[0].length - 1];
    assert.ok(Math.abs(lastPiece.x + font.widthOfTextAtSize(lastPiece.text, 11) - L.NCO_LAYOUT.right) < 0.5, 'first line is justified');
  }
});

test('NCO letter rejects the wrong base PDF and missing data', async () => {
  const consentBase = await fakeBase(L.CONSENT_LAYOUT, 'Consent');
  await assert.rejects(L.buildNcoPdf(consentBase, ncoData), /does not look like/);
  const base = await fakeBase(L.NCO_LAYOUT, 'NCO');
  await assert.rejects(L.buildNcoPdf(base, { ...ncoData, ic: '' }), /NRIC/);
});

test('letter tools are Owner-only in the admin sidebar', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'src', 'admin.js'), 'utf8');
  assert.match(admin, /user && user\.owner && \(mode === 'owner'/);
  assert.match(admin, /function letterToolView\(kind\) \{\n\s+if \(!user \|\| !user\.owner\) return/);
});

test('bundled consent base PDF matches the layout and carries no author metadata', async () => {
  const bytes = fs.readFileSync(path.join(__dirname, '..', 'src', 'letter-templates', 'consent-base.pdf'));
  assert.doesNotMatch(bytes.toString('latin1'), /\/Author|xmpmeta|gmail|HP:/);
  const out = await L.buildConsentPdf(bytes, consentData(3));
  assert.equal(await pageCount(out), 1);
  assert.equal(fs.existsSync(path.join(__dirname, '..', 'src', 'letter-templates', 'nco-base.pdf')), false, 'NCO base must never be committed');
});
