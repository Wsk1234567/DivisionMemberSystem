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
  assert.match(admin, /user && user\.owner && mode === 'owner'\) return base\.concat\(\[announcementTool, letterHeadTool, bf18Tool, bf1Tool\], ownerTools\)/);
  assert.match(admin, /function letterToolView\(kind\) \{\n\s+if \(!user \|\| !user\.owner\) return/);
});

// ---------- Cadet Leader Application ----------
const promoBases = async () => ({
  letter: await fakeBase(L.PROMO_LETTER_LAYOUT, 'Letter'),
  adm1: await fakeBase(L.PROMO_ADM1_LAYOUT, 'ADM-01'),
  adm2: await fakeBase(L.PROMO_ADM2_LAYOUT, 'ADM-02')
});
const promoApplicant = (recommendFor, extra) => ({ recommendFor, name: 'Contoh Fiksyen', ic: '000101019999', gender: 'Male', currentRank: 'Sergeant', dutyHours: '121.5', sss: 200, certNo: '2026-1', contributions: 'Line one.\nLine two.', ...extra });

test('promotion application date formats follow the Owner samples', () => {
  assert.equal(L.promoLetterDate('2026-12-10'), '10/12/26');
  assert.equal(L.promoChecklistDate('2025-02-06'), '6 February 2025');
  assert.equal(L.promoFormDate('2025-02-06'), '6/2/2025');
  assert.equal(L.promoJoinDate('2020-02-05'), '05/02/2020');
  assert.equal(L.promoCertRef('2026-03-01', 2), '2026-2');
});

test('promotion helpers read gender from NRIC, SSS tier and next rank', () => {
  assert.equal(L.genderFromIc('091021102281'), 'Male');
  assert.equal(L.genderFromIc('080101-06-0002'), 'Female');
  assert.equal(L.genderFromIc('123'), '');
  const awards = [
    { memberId: 'm1', category: 'Special Service Shield', level: 'SSS 100 - Green' },
    { memberId: 'm1', category: 'Special Service Shield', level: 'SSS 200 - Blue' },
    { memberId: 'm1', category: 'Special Service Shield', level: 'SSS 500 - Purple', archived: true },
    { memberId: 'm2', category: 'Special Service Shield', level: 'SSS 1000 - Emas' }
  ];
  assert.equal(L.currentSssTier(awards, 'm1'), 200);
  assert.equal(L.currentSssTier(awards, 'm2'), 1000);
  assert.equal(L.currentSssTier(awards, 'm3'), null);
  assert.equal(L.promoTarget('Sergeant'), 'Cadet Leader');
  assert.equal(L.promoTarget('Corporal'), 'Cadet Sergeant');
  assert.equal(L.promoTarget('Lance Corporal'), '');
});

test('covering letter sentence names 1 Cadet NCO per rank, Cadet Leader first', () => {
  const v = L.promotionValues({ date: '2026-12-10', applicants: [promoApplicant('Cadet Sergeant'), promoApplicant('Cadet Leader')] });
  assert.deepEqual(v.applicants.map(a => a.recommendFor), ['Cadet Leader', 'Cadet Sergeant']);
  assert.equal(L.promoSentence(v.applicants), '1 Cadet NCO for Cadet Leader and 1 Cadet NCO for Cadet Sergeant');
  assert.equal(L.promoSentence([v.applicants[0]]), '1 Cadet NCO for Cadet Leader');
});

test('promotion tool returns 3 separate PDFs, ADM-2 holds one form per applicant', async () => {
  const bases = await promoBases();
  const one = await L.buildPromotionFiles(bases, { date: '2026-12-10', applicants: [promoApplicant('Cadet Leader', { name: 'Ahmad' })] });
  assert.equal(one.names, 'Ahmad');
  assert.deepEqual([await pageCount(one.letter), await pageCount(one.adm1), await pageCount(one.adm2)], [1, 1, 1]);
  const two = await L.buildPromotionFiles(bases, { date: '2026-12-10', applicants: [promoApplicant('Cadet Sergeant', { name: 'Siti', gender: 'Female', currentRank: 'Corporal', sss: '' }), promoApplicant('Cadet Leader', { name: 'Ahmad' })], extraItems: [{ label: 'Extra', answer: 'YES' }] });
  assert.equal(two.names, 'Ahmad, Siti');
  const letter = await global.PDFLib.PDFDocument.load(two.letter);
  assert.equal(Math.round(letter.getPages()[0].getWidth()), 612);
  assert.equal(letter.getTitle(), 'Cadet Promotion Application Letter TCCD - Ahmad, Siti');
  assert.equal(await pageCount(two.adm1), 1);
  assert.equal(await pageCount(two.adm2), 2);
});

test('promotion PDF refuses two applicants for the same rank, missing bases and bad data', async () => {
  const bases = await promoBases();
  await assert.rejects(L.buildPromotionFiles(bases, { date: '2026-12-10', applicants: [promoApplicant('Cadet Leader'), promoApplicant('Cadet Leader')] }), /Only 1 applicant/);
  await assert.rejects(L.buildPromotionFiles(bases, { date: '2026-12-10', applicants: [] }), /at least one/);
  await assert.rejects(L.buildPromotionFiles({ ...bases, adm2: null }, { date: '2026-12-10', applicants: [promoApplicant('Cadet Leader')] }), /all 3 base PDFs/);
  await assert.rejects(L.buildPromotionFiles({ ...bases, adm1: bases.letter }, { date: '2026-12-10', applicants: [promoApplicant('Cadet Leader')] }), /does not look like/);
  await assert.rejects(L.buildPromotionFiles(bases, { date: '2026-12-10', applicants: [promoApplicant('Cadet Leader', { name: '陈' })] }), /English letters only/);
  await assert.rejects(L.buildPromotionFiles(bases, { date: '2026-12-10', applicants: [promoApplicant('Cadet Leader', { contributions: 'word '.repeat(400) })] }), /too long/);
});

test('Cadet Leader Application is an Owner-only tool', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'src', 'admin.js'), 'utf8');
  assert.match(admin, /\['CadetLeaderApp', 'Cadet Leader Application'\]/);
  assert.match(admin, /CadetLeaderApp: \(\) => letterToolView\('renderPromotionApp'\)/);
});

// ---------- Saved Cadet Leader Applications (Owner-only records) ----------
const KPT = require('../src/domain.js');
const promoCtx = () => { let n = 0; return { actor: 'owner@example.test', now: '2026-12-10T10:00:00.000Z', uuid: () => 'u' + ++n }; };
const promoRecord = extra => ({ date: '2026-12-10', applicants: [promoApplicant('Cadet Leader', { name: 'Ahmad', phone: '012-0000000' })], checklist: [{ answer: 'YES' }], extraItems: [], ...extra });

test('promotion applications save, edit with version check, and delete (hide)', () => {
  const state = KPT.empty();
  const ctx = promoCtx();
  const row = KPT.promoAppSave(state, { application: promoRecord() }, ctx);
  assert.equal(row.version, 1);
  assert.equal(state.promoApplications.length, 1);
  assert.equal(state.revision, 1);
  assert.equal(state.promoApplications[0].applicants[0].phone, '012-0000000');
  const edited = KPT.promoAppSave(state, { application: promoRecord({ id: row.id, version: 1, date: '2026-12-11' }) }, ctx);
  assert.equal(edited.version, 2);
  assert.equal(state.promoApplications.length, 1);
  assert.throws(() => KPT.promoAppSave(state, { application: promoRecord({ id: row.id, version: 1 }) }, ctx), /Conflict/);
  assert.throws(() => KPT.promoAppRemove(state, { id: row.id, version: 1 }, ctx), /Conflict/);
  KPT.promoAppRemove(state, { id: row.id, version: 2 }, ctx);
  assert.equal(state.promoApplications[0].archived, true);
  assert.throws(() => KPT.promoAppSave(state, { application: promoRecord({ id: row.id, version: 3 }) }, ctx), /not found/);
});

test('promotion applications reject bad data', () => {
  const state = KPT.empty();
  const ctx = promoCtx();
  assert.throws(() => KPT.promoAppSave(state, { application: promoRecord({ date: '10/12/2026' }) }, ctx), /YYYY-MM-DD/);
  assert.throws(() => KPT.promoAppSave(state, { application: promoRecord({ applicants: [] }) }, ctx), /1 or 2/);
  assert.throws(() => KPT.promoAppSave(state, { application: promoRecord({ applicants: [promoApplicant('Cadet Leader'), promoApplicant('Cadet Leader')] }) }, ctx), /Only 1 applicant/);
  assert.throws(() => KPT.promoAppSave(state, { application: promoRecord({ applicants: [promoApplicant('Cadet Leader', { name: ' ' })] }) }, ctx), /needs a name/);
});

test('saved promotion applications stay Owner-only and out of the public directory', () => {
  const state = KPT.empty();
  KPT.promoAppSave(state, { application: promoRecord() }, promoCtx());
  assert.equal(KPT.projectForActor(state, { owner: true }).promoApplications.length, 1);
  assert.equal(KPT.projectForActor(state, { admin: true, email: 'sec@example.test' }).promoApplications, undefined);
  assert.equal(KPT.projectForActor(state, { treasurer: true, email: 't@example.test' }).promoApplications, undefined);
  assert.doesNotMatch(JSON.stringify(KPT.projectPublic(state)), /012-0000000|promo/i);
  assert.deepEqual(KPT.upgradeState({ ...KPT.empty(), promoApplications: undefined }).promoApplications, []);
  const code = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'admin', 'Code.gs'), 'utf8');
  assert.match(code, /ownerOnlyActions = \[[^\]]*'promoAppSave', 'promoAppRemove'\]/);
});

test('letter base PDFs live in a private Drive folder served only to the Owner', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'admin', 'Code.gs'), 'utf8');
  assert.match(code, /\['letterTemplateList', 'letterTemplateGet', 'letterTemplateSave'\]\.includes\(request\.action\)\) \{\n\s+const templateActor = identity_\(false, true, apiEmail\);/);
  // Only the Letter Head Word file is open to Admins; every other kind stays Owner-only.
  assert.match(code, /LETTER_TEMPLATE_ADMIN_KINDS = \['letterhead'\]/);
  assert.match(code, /if \(!templateActor\.owner && !\(templateActor\.admin && \(adminKind \|\| request\.action === 'letterTemplateList'\)\)\) throw new Error\('Only the owner can perform this action\.'\);/);
  assert.match(code, /setSharing\(DriveApp\.Access\.PRIVATE, DriveApp\.Permission\.NONE\)/);
  assert.match(code, /LETTER_TEMPLATE_KINDS = \['consent', 'nco', 'promoLetter', 'promoAdm1', 'promoAdm2', 'letterhead'\]/);
  const ui = fs.readFileSync(path.join(__dirname, '..', 'src', 'letter-tools-ui.js'), 'utf8');
  assert.match(ui, /action: 'letterTemplateGet'/);
  assert.match(ui, /action: 'letterTemplateSave'/);
  // No base PDF bytes are bundled into the public site.
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'src', 'letter-pdf.js'), 'utf8'), /JVBERi0/);
});
