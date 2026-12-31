const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

globalThis.PDFLib = require('../vendor/pdf-lib.min.js');
const Zip = require('../src/finance-workbook.js');
const LH = require('../src/letterhead.js');
const KPT = require('../src/domain.js');

// Fictional Letter Head Word file with the same structure as the Owner's template:
// header text boxes (title, motto, President, Officer) + 2-column committee section.
const enc = text => new TextEncoder().encode(text);
const run = (text, bold) => '<w:r><w:rPr>' + (bold ? '<w:b/>' : '') + '<w:sz w:val="14"/></w:rPr><w:t xml:space="preserve">' + text + '</w:t></w:r>';
const para = (...runs) => '<w:p><w:pPr><w:ind w:left="102"/></w:pPr>' + runs.join('') + '</w:p>';
const box = (x, paras) => '<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor><wp:positionH relativeFrom="page"><wp:posOffset>' + x * 12700 + '</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>' + 108 * 12700 + '</wp:posOffset></wp:positionV><wp:extent cx="' + 120 * 12700 + '" cy="' + 20 * 12700 + '"/><wps:txbx><w:txbxContent>' + paras.join('') + '</w:txbxContent></wps:txbx></wp:anchor></w:drawing></mc:Choice></mc:AlternateContent></w:r></w:p>';
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="x" xmlns:wps="y" xmlns:mc="z" xmlns:r="r"';
function fixtureDocx() {
  const header = '<w:hdr ' + NS + '>' +
    box(137, [para(run('St. John Ambulans Malaysia Negeri Pahang Kawasan Pahang Tengah', true)), para(run('SMJK Example Combined Cadet Division', true))]) +
    box(44, [para(run('Perkhidmatan Bagi Manusia For The Service Of Mankind'))]) +
    box(174, [para(run('DIVISIONAL'), run(' '), run('PRESIDENT')), para(run('- Vacant -')), para(run(' '))]) +
    box(337, [para(run('JUNIOR DIVISIONAL OFFICER')), para(run('ALEX TEST'))]) + '</w:hdr>';
  const body = '<w:document ' + NS + '><w:body>' +
    '<w:p><w:r><w:t>line</w:t></w:r></w:p>' +
    '<w:p><w:pPr><w:sectPr><w:cols w:space="720"/></w:sectPr></w:pPr></w:p>' +
    para(run('JUNOR DIVISIONAL OFFICER', true)) + para(run('MR. ALEX TEST')) + para(run('alex.test@example.com'), '<w:r><w:br/></w:r>', run('HP: 010-000 0001')) +
    para(run('DIVISION CADET VOLUNTARY', true)) + para(run('SERVICE COORDINATOR', true)) + para(run('MS. BETTY SAMPLE betty@example.com')) + para(run('HP: 010-000 0002')) +
    para(run('DIVISION STOREKEEPER', true)) + para(run('MR. CHARLIE ONE')) + para(run('MR.DAVID TWOdavidtwo9@example.com'), run('HP: 010-000 0003')) +
    para(run('DIVISION NOTICE BOARD IN CHARGE'), run('MS. EVE FOUR')) + para(run('MS. FIONA FIVE')) + para(run('evefour@example.com HP: 010-000 0004')) +
    '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:cols w:num="2" w:space="720" w:equalWidth="0"><w:col w:w="1909" w:space="659"/><w:col w:w="8912"/></w:cols></w:sectPr>' +
    '</w:body></w:document>';
  return Zip.writeZip(new Map([
    ['[Content_Types].xml', enc('<?xml version="1.0"?><Types/>')],
    ['word/document.xml', enc(body)],
    ['word/header1.xml', enc(header)]
  ]));
}

test('reads President, Officer and the committee column from the Word file', async () => {
  const data = await LH.parseTemplate(await fixtureDocx());
  assert.deepEqual(data.president, { title: 'DIVISIONAL PRESIDENT', name: '- Vacant -' });
  assert.deepEqual(data.officer, { title: 'JUNIOR DIVISIONAL OFFICER', name: 'ALEX TEST' });
  assert.deepEqual(data.positions.map(pos => pos.title), ['JUNIOR DIVISIONAL OFFICER', 'DIVISION CADET VOLUNTARY SERVICE COORDINATOR', 'DIVISION STOREKEEPER', 'DIVISION NOTICE BOARD IN CHARGE']);
  assert.deepEqual(data.positions[0].people, [{ name: 'MR. ALEX TEST', email: 'alex.test@example.com', phone: '010-000 0001' }]);
  assert.deepEqual(data.positions[1].people, [{ name: 'MS. BETTY SAMPLE', email: 'betty@example.com', phone: '010-000 0002' }]);
  // Name glued to the email; contacts belong to the second person.
  assert.deepEqual(data.positions[2].people, [{ name: 'MR. CHARLIE ONE', email: '', phone: '' }, { name: 'MR. DAVID TWO', email: 'davidtwo9@example.com', phone: '010-000 0003' }]);
  // Email matched to its owner by name, even when listed after the second person.
  assert.deepEqual(data.positions[3].people, [{ name: 'MS. EVE FOUR', email: 'evefour@example.com', phone: '010-000 0004' }, { name: 'MS. FIONA FIVE', email: '', phone: '' }]);
});

test('Word output rewrites only the header names and committee column, and reads back the same', async () => {
  const template = await fixtureDocx();
  const data = {
    year: 2027,
    president: { title: 'DIVISIONAL PRESIDENT', name: 'MR. NEW PRESIDENT' },
    officer: { title: 'DIVISIONAL OFFICER', name: 'ALEX TEST' },
    positions: [
      { title: 'DIVISION CHAIRMAN', people: [{ name: 'MS. A & B <TEST>', email: 'a@example.com', phone: '011-111 1111' }] },
      { title: 'NEW POST', people: [{ name: 'MR. C', email: '', phone: '' }, { name: 'MR. D', email: 'd@example.com', phone: '' }] }
    ]
  };
  const out = await LH.buildDocx(template, data);
  const files = await Zip.readZip(out);
  const header = new TextDecoder().decode(files.get('word/header1.xml'));
  assert.match(header, /MR\. NEW PRESIDENT/);
  assert.match(header, /SMJK Example Combined Cadet Division/);   // title lines untouched
  assert.doesNotMatch(header, /- Vacant -/);
  const documentXml = new TextDecoder().decode(files.get('word/document.xml'));
  assert.match(documentXml, /MS\. A &amp; B &lt;TEST&gt;/);
  assert.match(documentXml, /<w:br w:type="column"\/>/);
  assert.match(documentXml, /<w:t>line<\/w:t>/);                  // divider paragraph kept
  assert.match(documentXml, /<w:cols w:num="2"/);                 // two-column layout kept
  assert.doesNotMatch(documentXml, /BETTY/);
  const again = await LH.parseTemplate(out);
  assert.deepEqual(again.president, data.president);
  assert.deepEqual(again.officer, data.officer);
  assert.deepEqual(again.positions.map(pos => pos.title), ['DIVISION CHAIRMAN', 'NEW POST']);
  assert.deepEqual(again.positions[1].people.map(p => p.name), ['MR. C', 'MR. D']);
});

test('PDF output is one US Letter page; long committees shrink to fit', async () => {
  const template = await fixtureDocx();
  const data = await LH.parseTemplate(template);
  const bytes = await LH.buildPdf(template, Object.assign({ year: 2027 }, data));
  const pdf = await PDFLib.PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 1);
  assert.deepEqual(pdf.getPage(0).getSize(), { width: 612, height: 792 });
  assert.equal((await LH.checkFit(data)).scale, 1);
  const many = Object.assign({}, data, { positions: Array.from({ length: 22 }, (_, i) => ({ title: 'DIVISION LONG POSITION NAME NUMBER ' + i, people: [{ name: 'MS. PERSON ' + i, email: 'p' + i + '@example.com', phone: '010-000 00' + i }] })) });
  const fit = await LH.checkFit(many);
  assert.ok(fit.scale < 1 && fit.scale >= LH.MIN_SCALE);
});

test('editing helpers: move, copy from last year, blank', () => {
  const list = [{ title: 'A', people: [] }, { title: 'B', people: [] }, { title: 'C', people: [] }];
  assert.deepEqual(LH.movePosition(list, 2, -1).map(p => p.title), ['A', 'C', 'B']);
  assert.deepEqual(LH.movePosition(list, 0, -1).map(p => p.title), ['A', 'B', 'C']);
  const copy = LH.copyForYear({ year: 2026, president: { title: 'P', name: 'X' }, officer: { title: 'O', name: 'Y' }, positions: [{ title: 'Draft', people: [] }], submitted: { president: { title: 'P', name: 'S' }, officer: { title: 'O', name: 'Y' }, positions: [{ title: 'Official', people: [{ name: 'Z' }] }] } }, 2027);
  assert.equal(copy.year, 2027);
  assert.equal(copy.positions[0].title, 'Official');
  assert.equal(copy.president.name, 'S');
  assert.equal(LH.blankLetterhead(2028).positions.length, 0);
});

test('domain: save draft, submit, conflict, reminder and latest Letter Head', () => {
  let n = 0;
  const context = { actor: 'sec@example.test', now: '2027-01-02T00:00:00.000Z', uuid: () => 'u' + ++n };
  const state = KPT.empty();
  assert.equal(KPT.letterheadDue(state, 2027), true);
  const input = { year: 2027, president: { title: 'DIVISIONAL PRESIDENT', name: '' }, officer: { title: 'DIVISIONAL OFFICER', name: 'X' }, positions: [{ title: '  DIVISION   CHAIRMAN ', people: [{ name: 'MS. A', email: 'a@example.com', phone: '1' }, { name: '', email: '', phone: '' }] }] };
  const row = KPT.letterheadSave(state, { letterhead: input }, context);
  assert.equal(row.id, 'LH-2027');
  assert.equal(row.positions[0].title, 'DIVISION CHAIRMAN');
  assert.equal(row.positions[0].people.length, 1);                 // empty person dropped
  assert.equal(row.submitted, null);
  assert.equal(KPT.letterheadDue(state, 2027), true);              // a draft does not stop the reminder
  assert.throws(() => KPT.letterheadSave(state, { letterhead: Object.assign({}, input, { version: 0 }) }, context), /Conflict/);
  KPT.letterheadSave(state, { submit: true, letterhead: Object.assign({}, input, { version: 1 }) }, context);
  assert.equal(KPT.letterheadDue(state, 2027), false);
  assert.equal(KPT.letterheadInSync(state.letterheads[0]), true);
  // Later edit: reminder stays off, but the official copy is still the submitted one.
  KPT.letterheadSave(state, { letterhead: Object.assign({}, input, { version: 2, officer: { title: 'DIVISIONAL OFFICER', name: 'CHANGED' } }) }, context);
  assert.equal(KPT.letterheadDue(state, 2027), false);
  assert.equal(KPT.letterheadInSync(state.letterheads[0]), false);
  assert.equal(KPT.latestLetterhead(state).officer.name, 'X');
  assert.equal(KPT.latestLetterhead(state, 2026), null);
  assert.equal(KPT.latestLetterhead(state).year, 2027);
  assert.throws(() => KPT.letterheadSave(state, { letterhead: { year: 1999 } }, context), /year/);
  assert.throws(() => KPT.letterheadSave(state, { letterhead: { year: 2028, positions: [{ title: '', people: [{ name: 'A' }] }] } }, context), /title/);
  assert.throws(() => KPT.letterheadSave(state, { submit: true, letterhead: { year: 2029, positions: [] } }, context), /at least one/);
  KPT.validateState(state);
  assert.deepEqual(KPT.upgradeState(Object.assign(KPT.empty(), { letterheads: undefined })).letterheads, []);
});

test('Letter Head contacts reach Owner and Admin only, never the public directory', () => {
  const state = KPT.empty();
  KPT.letterheadSave(state, { letterhead: { year: 2027, positions: [{ title: 'T', people: [{ name: 'MS. A', email: 'private@example.com', phone: '012' }] }] } }, { actor: 'o', now: '2027-01-01T00:00:00Z', uuid: () => 'x' });
  assert.equal(KPT.projectForActor(state, { owner: true, admin: true }).letterheads.length, 1);
  assert.equal(KPT.projectForActor(state, { admin: true, email: 'sec@example.test' }).letterheads.length, 1);
  assert.equal(KPT.projectForActor(state, { treasurer: true, email: 't@example.test' }).letterheads, undefined);
  assert.doesNotMatch(JSON.stringify(KPT.projectPublic(state)), /private@example\.com/);
});

test('Admin workspace shows Letter Head; consent / NCO / Cadet Leader tools are Owner workspace only', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'src', 'admin.js'), 'utf8');
  assert.match(admin, /if \(user && user\.owner && mode === 'owner'\) return base\.concat\(\[letterHeadTool, bf18Tool, bf1Tool\], ownerTools\);/);
  assert.match(admin, /if \(user && \(user\.admin \|\| user\.owner\) && \(mode === 'admin' \|\| !nav\[mode\]\)\) return base\.concat\(\[letterHeadTool, bf18Tool, bf1Tool\]\);/);
  // V2 menu: Letter Head is a tile on the More tools page (every page not on top / under Applications).
  assert.match(admin, /LetterHead: \['Yearly letter head', '每年的信头'\]/);
  assert.match(admin, /const more = allowed\.filter\(key => !top\.includes\(key\) && !apps\.includes\(key\)/);
  const transport = fs.readFileSync(path.join(__dirname, '..', 'src', 'transport.js'), 'utf8');
  const core = fs.readFileSync(path.join(__dirname, '..', 'src', 'fast-data-core.mjs'), 'utf8');
  const code = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'admin', 'Code.gs'), 'utf8');
  assert.match(transport, /'letterheadSave',/);
  assert.match(core, /letterheadActions = new Set\(\['letterheadSave'\]\)/);
  assert.match(code, /request\.action === 'letterheadSave'\) \{\n\s+if \(!actor\.admin\)/);
  // No Word template or committee contacts are bundled into the site.
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'src', 'letterhead.js'), 'utf8'), /@gmail\.com|UEsDB/);
});

// ---------- Phase 2: latest Letter Head on the NCO Letter + Cadet Leader covering letter ----------
const hex = text => '<' + Buffer.from(text, 'latin1').toString('hex').toUpperCase() + '>';
async function oldLetterBase() {
  const { PDFDocument, StandardFonts, PDFName, PDFString } = globalThis.PDFLib;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([612, 792]);
  page.drawText('OLD PRESIDENT NAME', { x: 200, y: 700, size: 8, font });
  page.drawText('OLD CHAIRMAN 010-111 2222', { x: 25, y: 600, size: 7, font });
  page.drawText('old.chair@example.com', { x: 25, y: 590, size: 5, font });
  page.drawText('Ref: TCCD/OLD/1', { x: 147.36, y: 615, size: 11, font });
  page.drawText('Body line stays', { x: 147.36, y: 450, size: 11, font });
  const link = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [25, 588, 90, 596], A: { S: 'URI', URI: PDFString.of('mailto:old.chair@example.com') } });
  page.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(link)]));
  return doc.save();
}
async function allPdfText(bytes) {
  const { PDFDocument, PDFRawStream, decodePDFRawStream } = globalThis.PDFLib;
  const doc = await PDFDocument.load(bytes);
  let text = '';
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    text += obj instanceof PDFRawStream ? obj.dict.toString() + Buffer.from(decodePDFRawStream(obj).decode()).toString('latin1') : obj.toString();
  }
  return text;
}

test('old Letter Head text and e-mail links are taken out of the page; the body is kept byte for byte', async () => {
  const { PDFDocument, PDFRawStream, decodePDFRawStream } = globalThis.PDFLib;
  const doc = await PDFDocument.load(await oldLetterBase());
  const page = doc.getPages()[0];
  const contents = page.node.Contents();
  const list = contents instanceof globalThis.PDFLib.PDFArray ? contents.asArray().map(ref => doc.context.lookup(ref)) : [contents];
  const before = list.map(stream => Buffer.from(stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents()).toString('latin1')).join('\n');
  const report = LH.removeOldLetterhead(doc, page);
  assert.deepEqual(report, { text: 3, images: 0, links: 1, shifted: 0 });
  const after = Buffer.from(decodePDFRawStream(page.node.Contents()).decode()).toString('latin1');
  for (const old of ['OLD PRESIDENT NAME', 'OLD CHAIRMAN 010-111 2222', 'old.chair@example.com']) assert.ok(before.includes(hex(old)) && !after.includes(hex(old)), old);
  const kept = s => s.split('\n').filter(line => !/^<[0-9A-F]+> Tj$/.test(line) || line.includes(hex('Ref: TCCD/OLD/1')) || line.includes(hex('Body line stays')));
  // Everything except the 3 dropped text shows is unchanged and in the same order.
  assert.deepEqual(after.split('\n').filter(Boolean), kept(before).filter(Boolean));
  assert.equal(page.node.get(globalThis.PDFLib.PDFName.of('Annots')).size(), 0);
});

test('a dropped text followed by kept text on the same line is reported, never silently shifted', async () => {
  const { PDFDocument } = globalThis.PDFLib;
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const raw = 'q BT /F1 10 Tf 1 0 0 1 30 600 Tm (OLD) Tj (BODY) Tj ET Q\nBT 1 0 0 1 150 400 Tm [(A) -20 (B)] TJ 0 -12 Td (C) Tj ET\n% comment (not text) Tj\nBI /W 1 /H 1 /BPC 8 /CS /G ID \x00 EI';
  page.node.set(globalThis.PDFLib.PDFName.of('Contents'), doc.context.register(doc.context.flateStream(raw)));
  const report = LH.removeOldLetterhead(doc, page);
  assert.equal(report.text, 1);
  assert.equal(report.shifted, 1);
  const ops = LH.contentOps(new TextEncoder().encode(raw)).map(o => o.op);
  assert.deepEqual(ops, ['q', 'BT', 'Tf', 'Tm', 'Tj', 'Tj', 'ET', 'Q', 'BT', 'Tm', 'TJ', 'Td', 'Tj', 'ET', 'BI']);
});

test('NCO Letter and Cadet Leader covering letter get the latest Letter Head; old contacts are gone from the file', async () => {
  const L = require('../src/letter-pdf.js');
  const bytes = await fixtureDocx();
  const data = await LH.parseTemplate(bytes);
  data.president.name = 'MR. NEW PRESIDENT';
  data.positions[0].people[0] = { name: 'MS. NEW OFFICER', email: 'new.officer@example.com', phone: '010-999 9999' };
  const letterhead = { data, assets: await LH.headerAssets(await LH.readTemplate(bytes)) };
  const nco = { name: 'Ahmad Contoh', ic: '000101019999', currentRank: 'Lance Corporal', newRank: 'Corporal', letterDate: '2026-06-20', refNo: 3 };
  const outputs = [
    await L.buildNcoPdf(await oldLetterBase(), nco, null, { letterhead })
  ];
  const promoBase = async (size, label) => {
    const doc = await globalThis.PDFLib.PDFDocument.create();
    doc.addPage(size).drawText(label, { x: 150, y: 300, size: 10, font: await doc.embedFont('Helvetica') });
    return doc.save();
  };
  const files = await L.buildPromotionFiles({ letter: await oldLetterBase(), adm1: await promoBase([595.32, 841.92], 'ADM1'), adm2: await promoBase([595.44, 841.68], 'ADM2') },
    { date: '2026-12-10', applicants: [{ recommendFor: 'Cadet Leader', name: 'Ahmad', ic: '000101019999', gender: 'Male', currentRank: 'Sergeant', sjamId: 'X1', position: 'Member', joinDate: '2020-01-01', phone: '010', email: 'a@example.com', dutyHours: '10', sss: 100, certNo: '', contributions: '' }] },
    { letterhead });
  outputs.push(files.letter);
  for (const out of outputs) {
    const text = await allPdfText(out);
    for (const old of ['OLD PRESIDENT NAME', 'OLD CHAIRMAN 010-111 2222', 'old.chair@example.com']) assert.ok(!text.includes(hex(old)), old);
    assert.ok(!/mailto:old\.chair/.test(text), 'old e-mail link removed');
    assert.ok(text.includes(hex('Body line stays')), 'body kept');
    assert.ok(text.includes(hex('MR. NEW PRESIDENT')), 'new President drawn');
    assert.ok(text.includes(hex('new.officer@example.com')), 'new committee drawn');
  }
  // Without a Letter Head the letter is the base as before.
  const plain = await allPdfText(await L.buildNcoPdf(await oldLetterBase(), nco));
  assert.ok(plain.includes(hex('OLD CHAIRMAN 010-111 2222')));
});

test('the Owner letter tools receive the latest submitted Letter Head', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'src', 'admin.js'), 'utf8');
  assert.match(admin, /letterhead: KPT\.latestLetterhead \? KPT\.latestLetterhead\(state, klYear\(\)\) : null/);
  const ui = fs.readFileSync(path.join(__dirname, '..', 'src', 'letter-tools-ui.js'), 'utf8');
  assert.match(ui, /buildNcoPdf\(template\.bytes, state, null, letterheadOption\(lhInfo, useLetterhead\)\)/);
  assert.match(ui, /adm2: templates\.promoAdm2\.bytes \}, state, letterheadOption\(lhInfo, useLetterhead\)\)/);
  assert.doesNotMatch(ui.slice(ui.indexOf('function renderConsent'), ui.indexOf('function renderNco')), /letterhead/i, 'Parent Consent Letter is left as it is');
});
