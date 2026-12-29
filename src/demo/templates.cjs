'use strict';
// Fictional base files for the letter tools of the demo site. The real base files
// hold a real signature, names and phone numbers, so the demo never uses them.
const { PDFDocument, StandardFonts, rgb } = require('../../vendor/pdf-lib.min.js');
const zip = require('../finance-workbook.js');
const real = require('../finance-templates.js');

const utf8 = text => new TextEncoder().encode(text);
const text = bytes => new TextDecoder().decode(bytes);
const b64 = bytes => Buffer.from(bytes).toString('base64');
const black = rgb(0, 0, 0);
const grey = rgb(0.45, 0.45, 0.45);
const COMMITTEE = ['DIVISIONAL OFFICER|MS. SAMPLE OFFICER', 'DIVISION CHAIRMAN|MR. SAMPLE 001', 'DIVISION SECRETARY|MS. SAMPLE 022', 'DIVISION TREASURER|MR. SAMPLE 035', 'DIVISION STOREKEEPER|MS. SAMPLE 018'];

async function logoBytes() { return new Uint8Array((await zip.readZip(Buffer.from(real.reimbursement, 'base64'))).get('xl/media/image1.jpeg')); }

async function sheet(size) {
  const doc = await PDFDocument.create();
  doc.setTitle('Sample form (fictional)');
  const page = doc.addPage(size);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await doc.embedJpg(await logoBytes());
  const put = (value, x, y, s, f) => page.drawText(value, { x, y, size: s || 11, font: f || font, color: black });
  const mid = (value, y, s, f, cx) => put(value, (cx || size[0] / 2) - (f || font).widthOfTextAtSize(value, s) / 2, y, s, f);
  const line = (x1, y1, x2, y2, w) => page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: w || 0.7, color: black });
  const box = ([x0, y0, x1, y1]) => page.drawRectangle({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, borderColor: black, borderWidth: 0.9, opacity: 0 });
  page.drawText('SAMPLE FORM - fictional names, for demo only', { x: 24, y: 14, size: 7, font, color: grey });
  return { doc, page, font, bold, logo, put, mid, line, box };
}

function letterFrame(s) {
  s.page.drawImage(s.logo, { x: 45, y: 702, width: 66, height: 66 });
  s.mid('St. John Ambulans Malaysia Negeri Pahang', 752, 15, s.bold, 345);
  s.mid('Kawasan Pahang Tengah', 734, 15, s.bold, 345);
  s.mid('SMJK Triang Combined Cadet Division', 716, 15, s.bold, 345);
  s.mid('DIVISIONAL PRESIDENT', 690, 7, s.font, 230); s.mid('SAMPLE PRESIDENT', 681, 7, s.font, 230);
  s.mid('DIVISIONAL OFFICER', 690, 7, s.font, 420); s.mid('SAMPLE OFFICER', 681, 7, s.font, 420);
  s.line(24, 654, 588, 654, 1.2); s.line(124, 654, 124, 30);
  let y = 630;
  COMMITTEE.forEach((entry, n) => {
    const [title, name] = entry.split('|');
    s.put(title, 24, y, 6.4, s.bold); s.put(name, 24, y - 8.5, 6.4); s.put('committee' + (n + 1) + '@example.com', 24, y - 16, 5); s.put('HP: 010-000 000' + (n + 1), 24, y - 24.5, 6.4);
    y -= 42;
  });
}
function letterEnd(s, y) {
  s.put('Yours in the Service of Mankind,', 147.36, y);
  s.put('(sample - no signature)', 147.36, y - 36, 9);
  ['Sample Officer', 'Divisional Officer', 'SMJK Triang Combined Cadet Division', 'St. John Ambulans Malaysia'].forEach((row, n) => s.put(row, 147.36, y - 60 - n * 13, 11, n ? s.font : s.bold));
}

async function samplePdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([420, 300]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('SAMPLE DOCUMENT', { x: 110, y: 170, size: 20, font });
  page.drawText('Fictional file used in the demo system.', { x: 110, y: 145, size: 11, font });
  return b64(await doc.save());
}
async function consent() {
  const s = await sheet([595.32, 841.92]);
  s.page.drawImage(s.logo, { x: 48, y: 720, width: 72, height: 72 });
  s.mid('St. John Ambulans Malaysia Negeri Pahang', 770, 14, s.bold, 330); s.mid('Kawasan Pahang Tengah', 748, 14, s.bold, 330);
  s.line(48, 700, 548, 700, 1.4);
  s.mid('SURAT AKUAN KEBENARAN IBU BAPA (SAMPLE)', 670, 13, s.bold);
  [['Saya,', 640], ['Beralamat di', 616], ['No. Telefon', 592], ['Nama Anak', 568], ['Tingkatan', 544]].forEach(([label, y]) => { s.put(label, 58, y); s.line(150, y - 2, 540, y - 2, 0.5); });
  s.put('Saya dengan ini memberi kebenaran kepada anak / jagaan saya untuk menyertai:', 58, 500, 10.5);
  s.put('Nama Program:', 58, 460.2); s.put('Pengelola:', 58, 442); s.put('SMJK TRIANG COMBINED CADET DIVISION', 210.24, 442, 9.6, s.bold); s.put('Tarikh/Masa:', 58, 424.1); s.put('Tempat Program:', 58, 406);
  ['2.   Saya difahamkan bahawa keselamatan peserta diberi perhatian sewajarnya.', '3.   Saya mengakui bahawa pelajar di atas ADA / TIDAK ADA* mengidap penyakit kronik.', '4.   Saya bersetuju anak/jagaan saya melibatkan diri dalam rakaman gambar.'].forEach((row, n) => s.put(row, 58, 360 - n * 30, 10));
  s.line(58, 166, 220, 166); s.put('Tandatangan Ibu/Bapa/Penjaga', 58, 152, 10); s.put('Nama Ibu/Bapa/Penjaga:', 58, 130, 10); s.put('No.Ic Ibu/Bapa/Penjaga:', 58, 108, 10);
  return b64(await s.doc.save());
}
async function nco() {
  const s = await sheet([612, 792]);
  letterFrame(s);
  ['SMJK Triang Combined Cadet Division', 'Kawasan Pahang Tengah', 'St. John Ambulans Malaysia'].forEach((row, n) => s.put(row, 147.36, 539.3 - n * 12.6));
  ['You are hereby charged with the obligation to carry out the responsibilities', 'and duties as required under the SJAM General Regulations.', '', 'You are to discharge your duties diligently and to observe and obey all orders', 'given to you from time to time.'].forEach((row, n) => { if (row) s.put(row, 147.36, 402 - n * 13, 10.8); });
  letterEnd(s, 300);
  return b64(await s.doc.save());
}
async function promoLetter() {
  const s = await sheet([612, 792]);
  letterFrame(s);
  ['Sample Staff Officer', 'Area Staff Officer (Cadets)', 'St. John Ambulans Malaysia', 'Kawasan Pahang Tengah'].forEach((row, n) => s.put(row, 147.36, 580 - n * 13, 11, n ? s.font : s.bold));
  s.put('Dear Sir / Madam,', 147.36, 508); s.put('APPLICATION FOR CADET NCO PROMOTION', 147.36, 482, 11, s.bold); s.put('We refer to above matter.', 147.36, 457);
  s.put('2.    We are pleased to inform that our division would like to', 147.36, 420, 11.04);
  s.put('3.    We wish this application will be approved and processed.', 147.36, 354, 11.04); s.put('Thank you.', 147.36, 330);
  letterEnd(s, 300);
  return b64(await s.doc.save());
}
function formHead(s, code) {
  s.page.drawImage(s.logo, { x: 268, y: 764, width: 58, height: 58 }); s.put(code, 430, 800, 9);
  s.mid('ST. JOHN AMBULANS MALAYSIA', 748, 11, s.bold); s.mid('KAWASAN PAHANG TENGAH', 735, 11, s.bold); s.mid('SMJK TRIANG COMBINED CADET DIVISION', 722, 11, s.bold);
}
async function promoAdm1() {
  const s = await sheet([595.32, 841.92]);
  formHead(s, 'SJAMKPT/CADET/ADM-01');
  s.mid('APPLICATION FOR CADET NCO PROMOTION', 690, 11, s.bold); s.mid('CHECKLIST', 670, 11, s.bold);
  s.put('DATE :', 408, 625.68, 11, s.bold); s.box([446, 617, 540, 640]);
  const top = 612; const rowH = 22.32; const cols = [78, 106, 356, 389, 424, 542];
  for (let n = 0; n <= 8; n++) s.line(cols[0], top - n * rowH, cols[5], top - n * rowH);
  cols.forEach(x => s.line(x, top, x, top - 8 * rowH));
  [['No.', 82], ['ITEM', 210], ['YES', 361], ['NO', 399], ['COMMENT', 456]].forEach(([label, x]) => s.put(label, x, top - 15.5, 10, s.bold));
  const rows = [572.52, 550.2, 527.76, 505.44, 483.12];
  ['Division Covering Letter', 'Support Document & Letter (eg: Certificate)', 'Recommendation Letter From School', 'Application Form (SJAMKPT/CADET/ADM-02)', 'Copies of BFC4 (Updated)'].forEach((label, n) => { s.put(n + 1 + '.', 85.68, rows[n]); s.put(label, 113.75, rows[n], 10.5); });
  s.line(78, 340, 240, 340, 0.6); s.put('(Officer Signature)', 82, 326, 10, s.bold);
  s.put('Name          :  Sample Officer', 78, 310, 11, s.bold); s.put('Division      :  SMJK Triang Combined Cadet Division', 78, 296, 11, s.bold); s.put('Date            :', 78, 281.76, 11, s.bold);
  return b64(await s.doc.save());
}
async function promoAdm2(layoutBoxes) {
  const s = await sheet([595.44, 841.68]);
  formHead(s, 'SJAMKPT/CADET/ADM-02');
  s.mid('PROMOTION OF CADET NCO - APPLICATION FORM', 694, 11, s.bold); s.put('Please Fill in BLOCK LETTERS', 62, 662, 10);
  Object.values(layoutBoxes).forEach(s.box);
  const label = (value, x, y, size) => s.put(value, x, y, size || 10);
  label('Recommend For :', 62, 631); label('Cadet Leader', 184, 631); label('Cadet Sergeant', 293, 631);
  s.put('A. Applicant Detail', 62, 606, 11, s.bold);
  label('Name (as in NRIC) :', 62, 584.04); s.line(172, 581, 540, 581, 0.4);
  label('N.R.I.C No. :', 62, 558.96); s.line(150, 556, 274, 556, 0.4); label('SJAM ID:', 284, 558.96); s.line(329, 556, 404, 556, 0.4); label('Gender : Male', 412, 556); label('Female', 499, 556);
  label('Division Name :   SMJK Triang Combined Cadet Division', 62, 532);
  label('Current Rank :', 62, 503); label('Cdt Sergeant', 176, 503); label('Cdt Corporal', 386, 503); label('Cdt Lance Corporal', 176, 479);
  label('Position in Division :', 62, 448.32); s.line(161, 445, 344, 445, 0.4); label('Join Date SJAM :', 352, 451.34); s.line(437, 448, 540, 448, 0.4);
  label('Contact No. :', 62, 417.96); s.line(180, 415, 336, 415, 0.4); label('Email:', 350, 420.96); s.line(382, 418, 540, 418, 0.4);
  label('Total Duty Hours Accumulated On The Date of Application:', 62, 392.16); s.box([334, 387, 412, 405]); label('Hours.', 420, 392.16);
  label('Current SSS Achieved:', 62, 366); label('100hrs', 193, 366); label('200hrs', 279, 366); label('500hrs', 361, 366); label('750hrs', 449, 366); label('1000hrs', 192, 341);
  label('Certificate Number/Reference: SJAM/KPT/CNCO/', 62, 314.52, 9.4);
  s.put('B. Contributions & Achievement:', 62, 284, 11, s.bold);
  s.line(62, 136, 220, 136, 0.6); s.put('(Officer Signature)', 66, 123, 10, s.bold);
  s.put('Name     :   Sample Officer', 62, 106, 11, s.bold); s.put('Division  :   SMJK Triang Combined Cadet Division', 62, 92, 11, s.bold); s.put('Date       :', 62, 78.25, 11, s.bold);
  return b64(await s.doc.save());
}

// A small Word file with the same parts the Letter Head tool reads and rewrites.
async function letterheadDocx() {
  const emu = pt => Math.round(pt * 12700);
  const run = (value, size, bold) => '<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>' + (bold ? '<w:b/>' : '') + '<w:sz w:val="' + size * 2 + '"/></w:rPr><w:t xml:space="preserve">' + value + '</w:t></w:r></w:p>';
  let id = 1;
  const anchor = (x, y, w, h, graphic) => { id++; return '<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="' + id + '" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>' + emu(x) + '</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>' + emu(y) + '</wp:posOffset></wp:positionV><wp:extent cx="' + emu(w) + '" cy="' + emu(h) + '"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="' + id + '" name="Item ' + id + '"/><wp:cNvGraphicFramePr/>' + graphic + '</wp:anchor></w:drawing></w:r>'; };
  const shape = (w, h, fill, inner) => '<a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr' + (inner ? ' txBox="1"' : '') + '/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + emu(w) + '" cy="' + emu(h) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' + (fill ? '<a:solidFill><a:srgbClr val="' + fill + '"/></a:solidFill>' : '<a:noFill/>') + '<a:ln><a:noFill/></a:ln></wps:spPr>' + (inner ? '<wps:txbx><w:txbxContent>' + inner + '</w:txbxContent></wps:txbx>' : '') + '<wps:bodyPr lIns="0" tIns="0" rIns="0" bIns="0"/></wps:wsp></a:graphicData></a:graphic>';
  const textBox = (x, y, w, h, inner) => '<w:p>' + anchor(x, y, w, h, shape(w, h, '', inner)).replace('<w:r>', '<w:r><mc:AlternateContent><mc:Choice Requires="wps">').replace(/<\/w:r>$/, '</mc:Choice></mc:AlternateContent></w:r>') + '</w:p>';
  const picture = '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="logo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + emu(66) + '" cy="' + emu(66) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>';
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const header = xml + '<w:hdr ' + ns + '><w:p>' + anchor(42, 22, 66, 66, picture) + '</w:p>'
    + textBox(125, 24, 440, 70, run('St. John Ambulans Malaysia Negeri Pahang', 18, true) + run('Kawasan Pahang Tengah', 18, true) + run('SMJK Triang Combined Cadet Division', 18, true))
    + textBox(24, 92, 104, 27, run('Perkhidmatan Bagi Manusia', 7) + run('For The Service Of Mankind', 7) + run('Pro Utilitate Hominum', 7))
    + textBox(180, 106, 150, 22, run('DIVISIONAL PRESIDENT', 7) + run('SAMPLE PRESIDENT', 7))
    + textBox(380, 106, 150, 22, run('DIVISIONAL OFFICER', 7) + run('SAMPLE OFFICER', 7))
    + '<w:p>' + anchor(20, 138, 572, 1.5, shape(572, 1.5, '000000', '')) + '</w:p></w:hdr>';
  const page = '<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="3150" w:right="380" w:bottom="280" w:left="380" w:header="300" w:footer="200" w:gutter="0"/>';
  const side = value => '<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:ind w:left="102"/></w:pPr><w:r><w:rPr><w:sz w:val="14"/></w:rPr><w:t>' + value + '</w:t></w:r></w:p>';
  const document = xml + '<w:document ' + ns + '><w:body><w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="rId1"/><w:type w:val="continuous"/>' + page + '</w:sectPr></w:pPr></w:p>'
    + COMMITTEE.map(entry => entry.split('|').map(side).join('')).join('')
    + '<w:sectPr><w:headerReference w:type="default" r:id="rId1"/><w:type w:val="continuous"/>' + page + '<w:cols w:num="2" w:equalWidth="0"><w:col w:w="1909" w:space="400"/><w:col w:w="9171"/></w:cols></w:sectPr></w:body></w:document>';
  const rel = (n, type, target) => '<Relationship Id="rId' + n + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + type + '" Target="' + target + '"/>';
  const rels = body => xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + body + '</Relationships>';
  return b64(await zip.writeZip(new Map([
    ['[Content_Types].xml', utf8(xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>')],
    ['_rels/.rels', utf8(rels(rel(1, 'officeDocument', 'word/document.xml')))],
    ['word/document.xml', utf8(document)], ['word/_rels/document.xml.rels', utf8(rels(rel(1, 'header', 'header1.xml')))],
    ['word/header1.xml', utf8(header)], ['word/_rels/header1.xml.rels', utf8(rels(rel(1, 'image', 'media/logo.jpeg')))],
    ['word/media/logo.jpeg', await logoBytes()]
  ])));
}

// The Excel forms carry a few real sponsor and author names. Replace them.
const scrub = value => {
  let sponsor = 0;
  return value.replace(/(<t(?:\s[^>]*)?>)([^<]*)(<\/t>)/g, (all, open, body, close) => {
    if (/Ahli Majlis|^\s*(Mr|Mrs|Ms|En\.)\s|Rukun Tetangga/i.test(body)) return open + 'Sample Sponsor ' + ++sponsor + close;
    if (/Kedai Runcit/i.test(body)) return open + 'Sample Shop' + close;
    if (/Jalan Besar/i.test(body)) return open + 'Sample address, Pahang' + close;
    return open + body.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, 'area@example.com') + close;
  });
};
async function financeTemplates() {
  const out = {};
  for (const key of Object.keys(real)) {
    const files = await zip.readZip(Buffer.from(real[key], 'base64'));
    for (const [name, bytes] of files) {
      if (!/\.(xml|rels|vml)$/.test(name)) continue;
      let value = text(bytes);
      if (name === 'xl/sharedStrings.xml') value = scrub(value);
      if (name.startsWith('docProps/')) value = value.replace(/(<(?:dc:creator|cp:lastModifiedBy|Manager|Company)>)[^<]*/g, '$1Demo');
      files.set(name, utf8(value));
    }
    out[key] = b64(await zip.writeZip(files));
  }
  return out;
}

async function letterTemplates(layoutBoxes) {
  const updatedAt = '2026-11-30T02:00:00.000Z';
  const entry = (name, base64) => ({ name, base64, updatedAt });
  return {
    consent: entry('Parent Consent Letter (sample).pdf', await consent()), nco: entry('NCO Letter (sample).pdf', await nco()),
    promoLetter: entry('Covering Letter (sample).pdf', await promoLetter()), promoAdm1: entry('ADM-1 (sample).pdf', await promoAdm1()), promoAdm2: entry('ADM-2 (sample).pdf', await promoAdm2(layoutBoxes)),
    letterhead: entry('Letter Head (sample).docx', await letterheadDocx())
  };
}

module.exports = { samplePdf, letterTemplates, financeTemplates };
