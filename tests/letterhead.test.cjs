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
  assert.match(admin, /if \(user && user\.owner && mode === 'owner'\) return base\.concat\(\[announcementTool, letterHeadTool, bf18Tool, bf1Tool\], ownerTools\);/);
  assert.match(admin, /if \(user && \(user\.admin \|\| user\.owner\) && \(mode === 'admin' \|\| !nav\[mode\]\)\) return base\.concat\(\[announcementTool, letterHeadTool, bf18Tool, bf1Tool\]\);/);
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
