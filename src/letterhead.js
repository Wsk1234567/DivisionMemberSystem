(function (root) {
  'use strict';
  // Letter Head generator (Admin → Tools → Letter Head).
  // The Owner's own "Letter head" Word file is the template: logos, title lines and
  // page layout come from it unchanged. The system rewrites only the Divisional
  // President, the Divisional Officer and the committee column on the left.
  // Output: a .docx (type the letter on the right, as before) and a PDF.
  // Everything runs in the browser; the template stays in the private Google Drive.

  const EMU = 12700;                                 // Word drawing units per point
  const PAGE = { width: 612, height: 792 };           // US Letter, same as the Word file
  const SIDEBAR = {
    x: 24.2,           // left margin (380 twips) + indent (102 twips)
    width: 88,         // column 1909 twips minus indent, a little air before the line
    top: 157.5,        // first committee title line (top of text)
    bottom: 778,       // page bottom margin (280 twips)
    lineX: 124,        // vertical divider (Group 2 anchor in the Word file)
    lineTop: 141
  };
  // Base sizes in points; the whole column shrinks together when there are many posts.
  const SIZES = { title: 7, name: 7, email: 5, phone: 7, gap: 7.5, lead: 1.18 };
  const MIN_SCALE = 0.62;
  const NAME_PREFIX = /^(?:MR|MS|MRS|MDM|DR|MISS|CIK|ENCIK|PUAN|TUAN|PN|EN|DATO|DATIN|PROF|CAPT|LT|IR|HJ|HAJI|HAJAH|USTAZ|USTAZAH)\b\.?/;
  // Split "TITLE MS. NAME" and "TITLEMS. NAME" (Word sometimes glues them) before the name.
  const NAME_PREFIX_INNER = /\s(?=(?:MR|MS|MRS|MDM|DR|MISS|CIK|ENCIK|PUAN|TUAN)\.)|(?<=[A-Z]{4})(?=(?:MR|MS|MRS|MDM|DR)\.\s?[A-Z])/;
  const EMAIL = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/g;
  const PHONE = /(?:HP|H\/P|TEL)\s*[:.]?\s*(\+?[0-9][0-9 \-]{5,}[0-9])/gi;

  const xmlEscape = value => String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const xmlUnescape = value => String(value).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
  const clean = value => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  const utf8 = { enc: text => new TextEncoder().encode(text), dec: bytes => new TextDecoder('utf-8').decode(bytes) };

  function zipLib() {
    const lib = root.KPTFinanceWorkbook;
    if (!lib || !lib.readZip || !lib.writeZip) throw new Error('ZIP helper is not loaded.');
    return lib;
  }
  function pdfLib() {
    if (root.PDFLib) return root.PDFLib;
    throw new Error('pdf-lib is not loaded.');
  }

  // ---------- Word XML helpers ----------

  // Top-level <w:p>/<w:tbl>/<w:sectPr> elements of a body string, with offsets.
  function topLevel(xml) {
    const tok = /<(\/?)w:(p|tbl|sectPr)\b[^>]*?(\/?)>/g;
    const out = [];
    let depth = 0;
    let start = 0;
    let name = '';
    let m;
    while ((m = tok.exec(xml))) {
      if (m[3]) { if (depth === 0) out.push({ tag: m[2], start: m.index, end: tok.lastIndex, xml: m[0] }); continue; }
      if (!m[1]) { if (depth === 0) { start = m.index; name = m[2]; } depth++; }
      else { depth--; if (depth === 0) out.push({ tag: name, start, end: tok.lastIndex, xml: xml.slice(start, tok.lastIndex) }); }
    }
    return out;
  }
  // Text of one paragraph as lines (<w:br/> and <w:cr/> start a new line; tabs become spaces).
  function paragraphLines(pXml) {
    let text = '';
    const re = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:t\/>|<w:br(?:\s[^>]*)?\/>|<w:cr\/>|<w:tab\/>/g;
    let m;
    while ((m = re.exec(pXml))) {
      if (m[1] != null) text += xmlUnescape(m[1]);
      else if (/^<w:br|^<w:cr/.test(m[0])) text += /w:type="(?:column|page)"/.test(m[0]) ? '' : '\n';
      else if (m[0] === '<w:tab/>') text += ' ';
    }
    return text.split('\n');
  }
  const paragraphText = pXml => paragraphLines(pXml).join(' ');
  // Replace the text of a paragraph, keeping its paragraph and first-run formatting.
  function setParagraphText(pXml, text, center) {
    const open = pXml.match(/^<w:p\b[^>]*>/)[0];
    let pPr = (pXml.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [''])[0];
    if (center) {
      // Centre in the whole text box (the template indents some lines). jc sits before rPr in pPr.
      const base = (pPr || '<w:pPr></w:pPr>').replace(/<w:ind\b[^>]*\/>/g, '').replace(/<w:jc\b[^>]*\/>/g, '');
      pPr = base.indexOf('<w:rPr>') >= 0 ? base.replace('<w:rPr>', '<w:jc w:val="center"/><w:rPr>') : base.replace('</w:pPr>', '<w:jc w:val="center"/></w:pPr>');
    }
    const firstRun = pXml.slice(pPr.length ? pXml.indexOf(pPr) + pPr.length : open.length).match(/<w:r\b[^>]*>(?:(?!<\/w:r>)[\s\S])*?<w:t\b/);
    const rPr = firstRun ? (firstRun[0].match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0] : '';
    return open + pPr + '<w:r>' + rPr + '<w:t xml:space="preserve">' + xmlEscape(text) + '</w:t></w:r></w:p>';
  }
  function textBoxes(headerXml) {
    const out = [];
    const re = /<w:txbxContent>([\s\S]*?)<\/w:txbxContent>/g;
    let m;
    while ((m = re.exec(headerXml))) {
      const inner = m[1];
      const paras = topLevel(inner).filter(item => item.tag === 'p');
      out.push({ start: m.index + '<w:txbxContent>'.length, end: m.index + '<w:txbxContent>'.length + inner.length, inner, paras, texts: paras.map(p => clean(paragraphText(p.xml))) });
    }
    return out;
  }
  const boxRole = texts => {
    const first = String(texts[0] || '').toUpperCase();
    if (/PRESIDENT/.test(first)) return 'president';
    if (/OFFICER/.test(first)) return 'officer';
    if (/ST\.?\s*JOHN/.test(first)) return 'title';
    if (/PERKHIDMATAN|SERVICE OF MANKIND/.test(texts.join(' ').toUpperCase())) return 'motto';
    return '';
  };

  // ---------- Reading the template ----------

  async function readTemplate(bytes) {
    if (!bytes || bytes[0] !== 0x50 || bytes[1] !== 0x4B) throw new Error('The Letter Head template must be a Word (.docx) file.');
    const files = await zipLib().readZip(bytes);
    const documentXml = files.get('word/document.xml');
    if (!documentXml) throw new Error('This Word file has no document body.');
    const headers = [...files.keys()].filter(name => /^word\/header\d*\.xml$/.test(name)).sort();
    return { files, headers, document: utf8.dec(documentXml) };
  }
  // Committee column = the paragraphs after the first section break, up to the final <w:sectPr>.
  function sidebarRange(documentXml) {
    const bodyStart = documentXml.indexOf('<w:body>') + '<w:body>'.length;
    const bodyEnd = documentXml.lastIndexOf('</w:body>');
    const items = topLevel(documentXml.slice(bodyStart, bodyEnd));
    const breakIndex = items.findIndex(item => item.tag === 'p' && /<w:sectPr\b/.test(item.xml));
    const finalSect = items.length - 1 - items.slice().reverse().findIndex(item => item.tag === 'sectPr');
    if (breakIndex < 0 || finalSect >= items.length || finalSect <= breakIndex) throw new Error('This Word file does not look like the Letter Head (no committee column found).');
    return { start: bodyStart + items[breakIndex].end, end: bodyStart + items[finalSect].start, items: items.slice(breakIndex + 1, finalSect) };
  }

  // Read the header names and the committee column, so the first year can start from the Word file.
  function parseCommittee(lines) {
    const positions = [];
    let current = null;
    let lastWasTitle = false;
    const nameWords = name => clean(name).replace(NAME_PREFIX, '').toLowerCase().split(/[^a-z]+/).filter(word => word.length >= 3);
    const addPerson = name => { if (!current) { current = { title: '', people: [] }; positions.push(current); } const person = { name, email: '', phone: '' }; current.people.push(person); return person; };
    let lastEmailPerson = null;
    const addEmail = email => {
      if (!current) return;
      let best = null;
      let bestScore = 0;
      current.people.forEach(person => {
        if (person.email) return;
        const score = nameWords(person.name).filter(word => email.toLowerCase().includes(word)).length;
        if (score >= bestScore && score > 0) { best = person; bestScore = score; }
      });
      if (!best) best = current.people.filter(p => !p.email).pop() || addPerson('');
      best.email = email;
      lastEmailPerson = best;
    };
    const addPhone = phone => {
      if (!current) return;
      const target = lastEmailPerson && !lastEmailPerson.phone && current.people.includes(lastEmailPerson) ? lastEmailPerson : (current.people.filter(p => !p.phone).pop() || addPerson(''));
      target.phone = phone;
    };
    lines.forEach(raw => {
      // Pull emails and phones out first; what is left is titles and names.
      const parts = [];
      const marks = [];
      String(raw).replace(EMAIL, (m, offset) => { marks.push({ offset, length: m.length, kind: 'email', value: m }); return m; });
      String(raw).replace(PHONE, (m, number, offset) => { marks.push({ offset, length: m.length, kind: 'phone', value: clean(number) }); return m; });
      marks.sort((a, b) => a.offset - b.offset);
      let cursor = 0;
      marks.forEach(mark => { if (mark.offset < cursor) return; parts.push({ kind: 'text', value: raw.slice(cursor, mark.offset) }); parts.push(mark); cursor = mark.offset + mark.length; });
      parts.push({ kind: 'text', value: raw.slice(cursor) });
      parts.forEach(part => {
        if (part.kind === 'email') { addEmail(part.value); lastWasTitle = false; return; }
        if (part.kind === 'phone') { addPhone(part.value); lastWasTitle = false; return; }
        const text = clean(part.value);
        if (!text) return;
        text.split(NAME_PREFIX_INNER).map(clean).filter(Boolean).forEach(piece => {
          if (NAME_PREFIX.test(piece)) {
            lastEmailPerson = null;
            addPerson(piece.replace(/^((?:[A-Z]+)\.)(?=\S)/, '$1 '));
            lastWasTitle = false;
          } else if (/^[A-Z0-9 &/().,'-]+$/.test(piece) && /[A-Z]{2}/.test(piece)) {
            const title = piece.replace(/\bJUNOR\b/g, 'JUNIOR');
            if (lastWasTitle && current) current.title = clean(current.title + ' ' + title);
            else { current = { title, people: [] }; positions.push(current); lastEmailPerson = null; }
            lastWasTitle = true;
          }
        });
      });
    });
    return positions.filter(pos => pos.title || pos.people.length).map(pos => ({ title: pos.title, people: pos.people.map(p => ({ name: clean(p.name), email: p.email, phone: p.phone })) }));
  }

  async function parseTemplate(bytes) {
    const tpl = await readTemplate(bytes);
    const out = { president: { title: 'DIVISIONAL PRESIDENT', name: '' }, officer: { title: 'JUNIOR DIVISIONAL OFFICER', name: '' }, positions: [] };
    tpl.headers.forEach(name => {
      textBoxes(utf8.dec(tpl.files.get(name))).forEach(box => {
        const role = boxRole(box.texts);
        if (role === 'president' || role === 'officer') out[role] = { title: box.texts[0] || out[role].title, name: box.texts.slice(1).filter(Boolean)[0] || '' };
      });
    });
    const range = sidebarRange(tpl.document);
    const lines = [];
    range.items.filter(item => item.tag === 'p').forEach(item => paragraphLines(item.xml).forEach(line => lines.push(line)));
    out.positions = parseCommittee(lines);
    return out;
  }

  // ---------- Layout (shared by Word and PDF so both shrink the same way) ----------

  function wrapWords(text, width, measure) {
    const words = clean(text).split(' ').filter(Boolean);
    const lines = [];
    let line = '';
    words.forEach(word => {
      const next = line ? line + ' ' + word : word;
      if (!line || measure(next) <= width) { line = next; return; }
      lines.push(line);
      line = word;
    });
    if (line) lines.push(line);
    // A single word wider than the column (long emails) is cut where it overflows.
    return lines.flatMap(item => {
      if (measure(item) <= width) return [item];
      const pieces = [];
      let piece = '';
      [...item].forEach(char => { if (piece && measure(piece + char) > width) { pieces.push(piece); piece = char; } else piece += char; });
      if (piece) pieces.push(piece);
      return pieces;
    });
  }
  function personLines(person) {
    const out = [];
    if (person.name) out.push({ kind: 'name', text: person.name });
    if (person.email) out.push({ kind: 'email', text: person.email });
    if (person.phone) out.push({ kind: 'phone', text: 'HP: ' + person.phone });
    return out;
  }
  // fonts: { regular: { widthOfTextAtSize }, bold: {...} } (pdf-lib StandardFonts).
  function layoutSidebar(data, fonts, opts) {
    const area = (opts && opts.area) || (SIDEBAR.bottom - SIDEBAR.top);
    const build = scale => {
      const blocks = [];
      let height = 0;
      (data.positions || []).forEach((pos, index) => {
        const lines = [];
        const add = (kind, text) => {
          const size = SIZES[kind] * scale;
          const font = kind === 'title' ? fonts.bold : fonts.regular;
          wrapWords(text, SIDEBAR.width, value => font.widthOfTextAtSize(value, size)).forEach(line => lines.push({ kind, text: line, size }));
        };
        add('title', pos.title);
        (pos.people || []).forEach(person => personLines(person).forEach(line => add(line.kind, line.text)));
        const blockHeight = lines.reduce((sum, line) => sum + line.size * SIZES.lead, 0);
        height += blockHeight + (index ? SIZES.gap * scale : 0);
        blocks.push({ lines, height: blockHeight });
      });
      return { blocks, height, scale };
    };
    let result = build(1);
    if (result.height > area) {
      let scale = Math.max(MIN_SCALE, area / result.height);
      result = build(scale);
      while (result.height > area && scale > MIN_SCALE) { scale = Math.max(MIN_SCALE, scale - 0.02); result = build(scale); }
    }
    result.overflow = result.height > area + 0.5;
    return result;
  }
  async function standardFonts() {
    const { PDFDocument, StandardFonts } = pdfLib();
    const doc = await PDFDocument.create();
    return { doc, regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
  }

  // ---------- Word output ----------

  const halfPoints = size => Math.max(6, Math.round(size * 2));
  function runXml(kind, text, size) {
    const sz = halfPoints(size);
    // Word is strict about the order inside rPr: rFonts, b, bCs, color, sz, szCs, u.
    const props = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>' + (kind === 'title' ? '<w:b/><w:bCs/>' : '') +
      '<w:color w:val="' + (kind === 'email' ? '0000FF' : '000000') + '"/><w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/>' + (kind === 'email' ? '<w:u w:val="single"/>' : '');
    return '<w:r><w:rPr>' + props + '</w:rPr><w:t xml:space="preserve">' + xmlEscape(text) + '</w:t></w:r>';
  }
  function paraXml(kind, text, size, before) {
    const sz = halfPoints(size);
    const pPr = '<w:pPr><w:spacing w:before="' + Math.round(before || 0) + '" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:left="102" w:right="0"/><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="' + sz + '"/><w:szCs w:val="' + sz + '"/></w:rPr></w:pPr>';
    return '<w:p>' + pPr + (text ? runXml(kind, text, size) : '') + '</w:p>';
  }
  function sidebarXml(data, layout) {
    const scale = layout.scale;
    const out = [];
    (data.positions || []).forEach((pos, index) => {
      // Word wraps the title itself; one paragraph per title / name / email / phone.
      out.push(paraXml('title', pos.title, SIZES.title * scale, index ? SIZES.gap * scale * 20 : 0));
      (pos.people || []).forEach(person => personLines(person).forEach(line => out.push(paraXml(line.kind, line.text, SIZES[line.kind] * scale, 0))));
    });
    // Column break: the cursor lands in the right column, ready for the letter.
    out.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:br w:type="column"/></w:r></w:p>');
    out.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:pPr></w:p>');
    return out.join('');
  }
  function rewriteHeader(xml, data) {
    const boxes = textBoxes(xml);
    let out = '';
    let cursor = 0;
    boxes.forEach(box => {
      const role = boxRole(box.texts);
      if (role !== 'president' && role !== 'officer') return;
      const head = data[role] || {};
      const values = [clean(head.title), clean(head.name) || (role === 'president' ? '- Vacant -' : '')];
      let inner = '';
      let at = 0;
      let written = 0;
      box.paras.forEach(p => {
        inner += box.inner.slice(at, p.start);
        if (written < 2) inner += setParagraphText(p.xml, values[written++] || '', true);
        else inner += p.xml;
        at = p.end;
      });
      inner += box.inner.slice(at);
      out += xml.slice(cursor, box.start) + inner;
      cursor = box.end;
    });
    return out + xml.slice(cursor);
  }
  // The President box in the template is narrow (71 pt) and would cut a real name.
  // Widen it to PRESIDENT_BOX_PT, keeping its centre (DrawingML and the VML fallback).
  const PRESIDENT_BOX_PT = 150;
  function widenPresidentBox(xml) {
    return xml.replace(/<mc:AlternateContent>[\s\S]*?<\/mc:AlternateContent>/g, block => {
      const boxes = textBoxes(block);
      if (!boxes.length || boxRole(boxes[0].texts) !== 'president') return block;
      const ext = block.match(/<wp:extent cx="(\d+)"/);
      if (!ext) return block;
      const oldCx = +ext[1];
      const newCx = Math.max(oldCx, PRESIDENT_BOX_PT * EMU);
      const shift = Math.round((newCx - oldCx) / 2);
      if (!shift) return block;
      return block
        .replace(/(<wp:positionH relativeFrom="page"><wp:posOffset>)(-?\d+)/, (m, a, v) => a + (+v - shift))
        .split('cx="' + oldCx + '"').join('cx="' + newCx + '"')
        .replace(/margin-left:([\d.]+)pt;([^"]*?)width:([\d.]+)pt/, (m, left, mid, width) => 'margin-left:' + (+left - shift / EMU).toFixed(1) + 'pt;' + mid + 'width:' + (newCx / EMU).toFixed(1) + 'pt');
    });
  }
  async function buildDocx(templateBytes, data, fonts) {
    const tpl = await readTemplate(templateBytes);
    fonts = fonts || await standardFonts();
    const layout = layoutSidebar(data, fonts);
    const files = new Map(tpl.files);
    tpl.headers.forEach(name => files.set(name, utf8.enc(widenPresidentBox(rewriteHeader(utf8.dec(tpl.files.get(name)), data)))));
    const range = sidebarRange(tpl.document);
    const documentXml = tpl.document.slice(0, range.start) + sidebarXml(data, layout) + tpl.document.slice(range.end);
    files.set('word/document.xml', utf8.enc(documentXml));
    // Drop links of the old committee emails (mailto:) that the new column no longer uses.
    const relsName = 'word/_rels/document.xml.rels';
    if (files.get(relsName)) {
      const rels = utf8.dec(files.get(relsName)).replace(/<Relationship\b[^>]*\/>/g, rel => {
        const id = (rel.match(/\bId="([^"]+)"/) || [])[1];
        return /relationships\/hyperlink"/.test(rel) && id && documentXml.indexOf('"' + id + '"') < 0 ? '' : rel;
      });
      files.set(relsName, utf8.enc(rels));
    }
    return zipLib().writeZip(files);
  }

  // ---------- PDF output ----------

  // Logos and fixed header text, read from the template header (positions in points from the top-left).
  async function headerAssets(tpl) {
    const assets = { images: [], boxes: [], rects: [] };
    for (const name of tpl.headers) {
      const xml = utf8.dec(tpl.files.get(name));
      const relsName = name.replace('word/', 'word/_rels/') + '.rels';
      const rels = tpl.files.get(relsName) ? utf8.dec(tpl.files.get(relsName)) : '';
      const anchors = xml.match(/<wp:anchor\b[\s\S]*?<\/wp:anchor>/g) || [];
      anchors.forEach(anchor => {
        const h = anchor.match(/<wp:positionH relativeFrom="page"><wp:posOffset>(-?\d+)<\/wp:posOffset>/);
        const v = anchor.match(/<wp:positionV relativeFrom="page"><wp:posOffset>(-?\d+)<\/wp:posOffset>/);
        const ext = anchor.match(/<wp:extent cx="(\d+)" cy="(\d+)"/);
        if (!h || !v || !ext) return;
        const box = { x: +h[1] / EMU, top: +v[1] / EMU, width: +ext[1] / EMU, height: +ext[2] / EMU };
        const embed = anchor.match(/<a:blip\b[^>]*r:embed="([^"]+)"/);
        if (embed) {
          const rel = rels.match(new RegExp('<Relationship\\b[^>]*Id="' + embed[1] + '"[^>]*>')) || [];
          const target = (String(rel[0] || '').match(/Target="([^"]+)"/) || [])[1];
          const file = target && tpl.files.get('word/' + target.replace(/^\.\//, '').replace(/^\//, ''));
          if (file) assets.images.push(Object.assign(box, { bytes: file, type: /\.png$/i.test(target) ? 'png' : /\.jpe?g$/i.test(target) ? 'jpg' : '' }));
          return;
        }
        const boxes = textBoxes(anchor);
        if (!boxes.length) {
          // Solid filled bars (the thin rule under the header).
          const fill = anchor.match(/<a:prstGeom prst="rect">[\s\S]*?<a:solidFill><a:srgbClr val="([0-9A-Fa-f]{6})"\/>/);
          if (fill && box.height <= 6) assets.rects.push(Object.assign(box, { color: fill[1] }));
          return;
        }
        const role = boxRole(boxes[0].texts);
        if (role && !assets.boxes.some(item => item.role === role)) assets.boxes.push(Object.assign(box, { role, texts: boxes[0].texts }));
      });
    }
    return assets;
  }
  const pdfSafe = text => String(text || '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');

  // Draws the whole Letter Head on a page. Phase 2 letters reuse this with their own page.
  async function drawLetterhead(doc, page, data, assets, fonts) {
    const { rgb, setCharacterSqueeze } = pdfLib();
    const H = page.getHeight();
    const black = rgb(0, 0, 0);
    const centered = (text, cx, baselineTop, font, size, squeeze) => {
      text = pdfSafe(text);
      if (!text) return;
      const w = font.widthOfTextAtSize(text, size) * (squeeze || 100) / 100;
      if (squeeze && squeeze !== 100 && setCharacterSqueeze) page.pushOperators(setCharacterSqueeze(squeeze));
      page.drawText(text, { x: cx - w / 2, y: H - baselineTop, size, font, color: black });
      if (squeeze && squeeze !== 100 && setCharacterSqueeze) page.pushOperators(setCharacterSqueeze(100));
    };
    for (const image of assets.images) {
      if (!image.type) continue;
      const embedded = image.type === 'png' ? await doc.embedPng(image.bytes) : await doc.embedJpg(image.bytes);
      page.drawImage(embedded, { x: image.x, y: H - image.top - image.height, width: image.width, height: image.height });
    }
    (assets.rects || []).forEach(bar => {
      const hex = parseInt(bar.color, 16);
      page.drawRectangle({ x: bar.x, y: H - bar.top - Math.max(bar.height, 0.5), width: bar.width, height: Math.max(bar.height, 0.5), color: rgb((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255) });
    });
    const box = role => assets.boxes.find(item => item.role === role);
    const title = box('title');
    if (title) {
      // Arial Bold 18 at 80% width in the Word file; Helvetica-Bold at 82% matches the printed width.
      const lines = title.texts.flatMap(text => wrapWords(text, title.width - 14, value => fonts.bold.widthOfTextAtSize(pdfSafe(value), 18) * 0.82));
      lines.slice(0, 3).forEach((line, i) => centered(line, title.x + title.width / 2, title.top + 19.7 + i * 21.4, fonts.bold, 18, 82));
    }
    const motto = box('motto');
    if (motto) {
      const lines = motto.texts.flatMap(text => wrapWords(text, motto.width, value => fonts.regular.widthOfTextAtSize(pdfSafe(value), 7) * 0.86));
      // The Word text box shows 3 lines; the rest is hidden there too.
      lines.slice(0, Math.max(1, Math.floor((motto.height + 1) / 8.5))).forEach((line, i) => centered(line, motto.x + motto.width / 2, motto.top + 8.7 + i * 8.5, fonts.regular, 7, 86));
    }
    ['president', 'officer'].forEach(role => {
      const b = box(role);
      const head = data[role] || {};
      if (!b) return;
      const name = clean(head.name) || (role === 'president' ? '- Vacant -' : '');
      centered(clean(head.title), b.x + b.width / 2, b.top + 8.6, fonts.regular, 7.5, 80);
      centered(name, b.x + b.width / 2, b.top + 17.8, fonts.regular, 7.5, 95);
    });
    page.drawLine({ start: { x: SIDEBAR.lineX, y: H - SIDEBAR.lineTop }, end: { x: SIDEBAR.lineX, y: 6 }, thickness: 0.75, color: black });
    const layout = layoutSidebar(data, fonts);
    let top = SIDEBAR.top;
    layout.blocks.forEach((block, index) => {
      if (index) top += SIZES.gap * layout.scale;
      block.lines.forEach(line => {
        const font = line.kind === 'title' ? fonts.bold : fonts.regular;
        const baseline = top + line.size * 0.9;
        const text = pdfSafe(line.text);
        page.drawText(text, { x: SIDEBAR.x, y: H - baseline, size: line.size, font, color: line.kind === 'email' ? rgb(0, 0, 1) : black });
        if (line.kind === 'email') page.drawLine({ start: { x: SIDEBAR.x, y: H - baseline - 0.8 }, end: { x: SIDEBAR.x + font.widthOfTextAtSize(text, line.size), y: H - baseline - 0.8 }, thickness: 0.3, color: rgb(0, 0, 1) });
        top += line.size * SIZES.lead;
      });
    });
    return layout;
  }
  async function buildPdf(templateBytes, data) {
    const { PDFDocument, StandardFonts } = pdfLib();
    const tpl = await readTemplate(templateBytes);
    const doc = await PDFDocument.create();
    doc.setTitle('Letter Head ' + (data.year || ''));
    doc.setProducer('TCCD Member System');
    doc.setCreator('TCCD Member System');
    const fonts = { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
    const page = doc.addPage([PAGE.width, PAGE.height]);
    await drawLetterhead(doc, page, data, await headerAssets(tpl), fonts);
    return doc.save();
  }
  // ---------- Phase 2: put the latest Letter Head on an existing letter ----------
  // The letters (NCO Letter, Cadet Leader covering letter) are the Owner's Word files
  // saved as PDF, with an old Letter Head printed on them. Old header and committee
  // text is taken OUT of the page content (so old names and phones cannot be selected
  // or copied), the area is painted white, and the latest Letter Head is drawn on top.
  // Everything else in the page content is copied byte for byte, so the body does not move.
  const OLD_REGIONS = { headerBelowTop: 142, columnRight: 124 };
  const inOldLetterhead = (x, y, H) => y > H - OLD_REGIONS.headerBelowTop || x < OLD_REGIONS.columnRight;

  const WS = new Set([0, 9, 10, 12, 13, 32]);
  const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);
  // Splits a content stream into operations: { operands: [tokens], op, start, end } (byte offsets).
  function contentOps(bytes) {
    const ops = [];
    let operands = [];
    let opStart = -1;
    let i = 0;
    const n = bytes.length;
    const latin = (a, b) => { let s = ''; for (let k = a; k < b; k++) s += String.fromCharCode(bytes[k]); return s; };
    const skipWs = () => {
      while (i < n) {
        if (WS.has(bytes[i])) { i++; continue; }
        if (bytes[i] === 37) { while (i < n && bytes[i] !== 10 && bytes[i] !== 13) i++; continue; }
        break;
      }
    };
    const readToken = () => {
      const c = bytes[i];
      const start = i;
      if (c === 40) { // (literal string)
        let depth = 0;
        for (; i < n; i++) {
          if (bytes[i] === 92) { i++; continue; }
          if (bytes[i] === 40) depth++;
          else if (bytes[i] === 41 && --depth === 0) { i++; break; }
        }
        return { type: 'string', text: latin(start, i) };
      }
      if (c === 60 && bytes[i + 1] === 60) { // << dict >>
        let depth = 0;
        while (i < n) {
          if (bytes[i] === 40) { readToken(); continue; }
          if (bytes[i] === 60 && bytes[i + 1] === 60) { depth++; i += 2; continue; }
          if (bytes[i] === 62 && bytes[i + 1] === 62) { depth--; i += 2; if (!depth) break; continue; }
          i++;
        }
        return { type: 'dict', text: latin(start, i) };
      }
      if (c === 60) { while (i < n && bytes[i] !== 62) i++; i++; return { type: 'hex', text: latin(start, i) }; }
      if (c === 91) { // [ array ]
        i++;
        const items = [];
        for (;;) {
          skipWs();
          if (i >= n) break;
          if (bytes[i] === 93) { i++; break; }
          items.push(readToken());
        }
        return { type: 'array', items };
      }
      if (c === 47) { i++; while (i < n && !WS.has(bytes[i]) && !DELIM.has(bytes[i])) i++; return { type: 'name', text: latin(start, i) }; }
      if (c === 41 || c === 62 || c === 93 || c === 123 || c === 125) { i++; return { type: 'junk', text: latin(start, i) }; }
      while (i < n && !WS.has(bytes[i]) && !DELIM.has(bytes[i])) i++;
      const text = latin(start, i);
      if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return { type: 'number', value: parseFloat(text) };
      return { type: 'op', text };
    };
    for (;;) {
      skipWs();
      if (i >= n) break;
      if (opStart < 0) opStart = i;
      const token = readToken();
      if (token.type !== 'op') { operands.push(token); continue; }
      if (token.text === 'BI') { // inline image: skip to "EI" after the binary data
        let pos = i;
        while (pos < n - 2 && !(WS.has(bytes[pos]) && bytes[pos + 1] === 73 && bytes[pos + 2] === 68 && WS.has(bytes[pos + 3]))) pos++;
        pos += 4;
        while (pos < n - 2 && !(WS.has(bytes[pos - 1]) && bytes[pos] === 69 && bytes[pos + 1] === 73 && (pos + 2 >= n || WS.has(bytes[pos + 2])))) pos++;
        i = Math.min(n, pos + 2);
        ops.push({ operands, op: 'BI', start: opStart, end: i });
      } else {
        ops.push({ operands, op: token.text, start: opStart, end: i });
      }
      operands = [];
      opStart = -1;
    }
    return ops;
  }
  const mul = (m, k) => [m[0] * k[0] + m[1] * k[2], m[0] * k[1] + m[1] * k[3], m[2] * k[0] + m[3] * k[2], m[2] * k[1] + m[3] * k[3], m[4] * k[0] + m[5] * k[2] + k[4], m[4] * k[1] + m[5] * k[3] + k[5]];
  const ID = [1, 0, 0, 1, 0, 0];
  const nums = (operands, count) => operands.slice(-count).map(t => t.type === 'number' ? t.value : 0);

  // Bytes of a string operand: (literal) or <hex>.
  function stringBytes(token) {
    if (!token) return [];
    if (token.type === 'hex') {
      const h = token.text.slice(1, -1).replace(/[^0-9a-fA-F]/g, '');
      const out = [];
      for (let k = 0; k < h.length; k += 2) out.push(parseInt((h[k] + (h[k + 1] || '0')), 16));
      return out;
    }
    if (token.type !== 'string') return [];
    const t = token.text.slice(1, -1);
    const out = [];
    const esc = { n: 10, r: 13, t: 9, b: 8, f: 12 };
    for (let k = 0; k < t.length; k++) {
      const c = t[k];
      if (c !== '\\') { out.push(c.charCodeAt(0) & 255); continue; }
      const d = t[++k];
      if (d === undefined) break;
      if (esc[d] !== undefined) out.push(esc[d]);
      else if (/[0-7]/.test(d)) {
        let oct = d;
        while (oct.length < 3 && /[0-7]/.test(t[k + 1] || '')) oct += t[++k];
        out.push(parseInt(oct, 8) & 255);
      } else if (d === '\r') { if (t[k + 1] === '\n') k++; }
      else if (d !== '\n') out.push(d.charCodeAt(0) & 255);
    }
    return out;
  }

  // Returns the stream without text (and images) that sit in the old Letter Head area.
  // xobjects(name) -> { kind: 'image'|'form', matrix?, process?(ctm) }.
  // fonts(name) -> { width(code) in 1/1000 em, twoByte } or null when widths are unknown.
  function stripContent(bytes, ctm0, H, xobjects, report, fonts) {
    const ops = contentOps(bytes);
    const drop = new Set();
    const stack = [];
    let ctm = ctm0.slice();
    let tm = ID, tlm = ID;
    let ts = { leading: 0, font: null, size: 0, tc: 0, tw: 0, th: 1 };
    // When a font's widths are unknown the pen position after a show is unknown too:
    // the next show without a new position continues the same line (same height, further right).
    let unknownAfter = null; // null | 'kept' | 'dropped'
    const origin = () => { const m = mul(tm, ctm); return [m[4], m[5]]; };
    const lineMove = (tx, ty) => { tlm = mul([1, 0, 0, 1, tx, ty], tlm); tm = tlm; unknownAfter = null; };
    const advance = operand => {
      const font = ts.font && fonts ? fonts(ts.font) : null;
      if (!font) return false;
      let tx = 0;
      const glyphs = token => {
        const b = stringBytes(token);
        for (let k = 0; k < b.length; k += font.twoByte ? 2 : 1) {
          const code = font.twoByte ? (b[k] << 8) | (b[k + 1] || 0) : b[k];
          tx += (font.width(code) / 1000 * ts.size + ts.tc + (!font.twoByte && code === 32 ? ts.tw : 0)) * ts.th;
        }
      };
      if (operand && operand.type === 'array') operand.items.forEach(item => { if (item.type === 'number') tx -= item.value / 1000 * ts.size * ts.th; else glyphs(item); });
      else glyphs(operand);
      tm = mul([1, 0, 0, 1, tx, 0], tm);
      return true;
    };
    const show = (index, operand) => {
      const [x, y] = origin();
      const header = y > H - OLD_REGIONS.headerBelowTop;
      let dropIt;
      if (unknownAfter === 'kept') dropIt = header;
      else if (unknownAfter === 'dropped' && !header) { report.shifted++; dropIt = false; }
      else dropIt = inOldLetterhead(x, y, H);
      if (dropIt) { drop.add(index); report.text++; }
      const known = advance(operand);
      unknownAfter = unknownAfter || !known ? (dropIt ? 'dropped' : 'kept') : null;
    };
    ops.forEach((o, index) => {
      switch (o.op) {
        case 'q': stack.push([ctm, Object.assign({}, ts)]); break;
        case 'Q': if (stack.length) { const top = stack.pop(); ctm = top[0]; ts = top[1]; } break;
        case 'cm': ctm = mul(nums(o.operands, 6), ctm); break;
        case 'BT': tm = tlm = ID; unknownAfter = null; break;
        case 'Tm': tm = tlm = nums(o.operands, 6); unknownAfter = null; break;
        case 'Td': lineMove(...nums(o.operands, 2)); break;
        case 'TD': { const [tx, ty] = nums(o.operands, 2); ts.leading = -ty; lineMove(tx, ty); break; }
        case 'TL': ts.leading = nums(o.operands, 1)[0]; break;
        case 'Tc': ts.tc = nums(o.operands, 1)[0]; break;
        case 'Tw': ts.tw = nums(o.operands, 1)[0]; break;
        case 'Tz': ts.th = nums(o.operands, 1)[0] / 100; break;
        case 'Tf': ts.font = ((o.operands[0] || {}).text || '').slice(1); ts.size = nums(o.operands, 1)[0]; break;
        case 'T*': lineMove(0, -ts.leading); break;
        case 'Tj': case 'TJ': show(index, o.operands[o.operands.length - 1]); break;
        case "'": lineMove(0, -ts.leading); show(index, o.operands[o.operands.length - 1]); break;
        case '"': { const [aw, ac] = nums(o.operands.slice(0, 2), 2); ts.tw = aw; ts.tc = ac; lineMove(0, -ts.leading); show(index, o.operands[o.operands.length - 1]); break; }
        case 'Do': {
          const name = (o.operands[o.operands.length - 1] || {}).text;
          const x = name && xobjects(name.slice(1));
          if (!x) break;
          if (x.kind === 'image') {
            const m = mul([1, 0, 0, 1, 0.5, 0.5], ctm); // centre of the unit square
            if (inOldLetterhead(m[4], m[5], H)) { drop.add(index); report.images++; }
          } else if (x.kind === 'form') {
            x.process(mul(x.matrix || ID, ctm));
          }
          break;
        }
        case 'BI': {
          const m = mul([1, 0, 0, 1, 0.5, 0.5], ctm);
          if (inOldLetterhead(m[4], m[5], H)) { drop.add(index); report.images++; }
          break;
        }
        default: break;
      }
    });
    if (!drop.size) return null;
    const parts = [];
    let from = 0;
    ops.forEach((o, index) => {
      if (!drop.has(index)) return;
      parts.push(bytes.subarray(from, o.start));
      // Keep a space so neighbouring tokens never join together.
      parts.push(new Uint8Array([10]));
      from = o.end;
    });
    parts.push(bytes.subarray(from));
    const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    parts.forEach(p => { out.set(p, at); at += p.length; });
    return out;
  }

  function streamBytes(lib, stream) {
    if (stream instanceof lib.PDFRawStream) return lib.decodePDFRawStream(stream).decode();
    if (stream.getContents) return stream.getContents();
    throw new Error('Unknown PDF stream.');
  }
  // Removes the old Letter Head text from one page of a loaded PDF (in place).
  // Returns a report; report.shifted > 0 means some body text would move, so the caller must not use the result.
  function removeOldLetterhead(doc, page) {
    const lib = pdfLib();
    const { PDFName, PDFArray, PDFDict, PDFRawStream, PDFNumber } = lib;
    const H = page.getHeight();
    const report = { text: 0, images: 0, links: 0, shifted: 0 };
    const done = new Set();
    const lookup = value => doc.context.lookup(value);
    const num = value => { const v = lookup(value); return v instanceof PDFNumber ? v.asNumber() : 0; };
    const arr = value => { const v = lookup(value); return v instanceof PDFArray ? v.asArray() : null; };
    const fontCache = new Map();
    const fontsFor = resources => name => {
      const dict = resources && lookup(resources.get(PDFName.of('Font')));
      const ref = dict instanceof PDFDict ? dict.get(PDFName.of(name)) : null;
      const font = ref && lookup(ref);
      if (!(font instanceof PDFDict)) return null;
      if (fontCache.has(font)) return fontCache.get(font);
      let info = null;
      const subtype = String(font.get(PDFName.of('Subtype')) || '');
      if (subtype === '/Type0') {
        const cid = lookup((arr(font.get(PDFName.of('DescendantFonts'))) || [])[0]);
        if (/^\/Identity-[HV]$/.test(String(font.get(PDFName.of('Encoding')))) && cid instanceof PDFDict) {
          const dw = cid.get(PDFName.of('DW')) ? num(cid.get(PDFName.of('DW'))) : 1000;
          const map = new Map();
          const w = arr(cid.get(PDFName.of('W'))) || [];
          for (let k = 0; k < w.length;) {
            const first = num(w[k]);
            const next = arr(w[k + 1]);
            if (next) { next.forEach((v, j) => map.set(first + j, num(v))); k += 2; }
            else { const last = num(w[k + 1]); const width = num(w[k + 2]); for (let c = first; c <= last; c++) map.set(c, width); k += 3; }
          }
          info = { twoByte: true, width: code => (map.has(code) ? map.get(code) : dw) };
        }
      } else if (subtype !== '/Type3') {
        const widths = arr(font.get(PDFName.of('Widths')));
        if (widths) {
          const first = num(font.get(PDFName.of('FirstChar')));
          const descriptor = lookup(font.get(PDFName.of('FontDescriptor')));
          const missing = descriptor instanceof PDFDict && descriptor.get(PDFName.of('MissingWidth')) ? num(descriptor.get(PDFName.of('MissingWidth'))) : 0;
          const list = widths.map(num);
          info = { twoByte: false, width: code => (code >= first && code - first < list.length ? list[code - first] : missing) };
        }
      }
      fontCache.set(font, info);
      return info;
    };
    const xobjectsFor = resources => name => {
      const xo = resources && lookup(resources.get(PDFName.of('XObject')));
      const ref = xo && xo.get(PDFName.of(name));
      const obj = ref && lookup(ref);
      if (!obj || !obj.dict) return null;
      const subtype = String(obj.dict.get(PDFName.of('Subtype')) || '');
      if (subtype === '/Image') return { kind: 'image' };
      if (subtype !== '/Form') return null;
      const matrix = lookup(obj.dict.get(PDFName.of('Matrix')));
      return {
        kind: 'form',
        matrix: matrix instanceof PDFArray ? matrix.asArray().map(v => (lookup(v) instanceof PDFNumber ? lookup(v).asNumber() : 0)) : ID,
        process: ctm => {
          const key = ref.toString() + ctm.map(v => v.toFixed(2)).join(',');
          if (done.has(key)) return;
          done.add(key);
          const inner = lookup(obj.dict.get(PDFName.of('Resources'))) || resources;
          const result = stripContent(streamBytes(lib, obj), ctm, H, xobjectsFor(inner), report, fontsFor(inner));
          if (!result) return;
          const dict = obj.dict.clone(doc.context);
          dict.delete(PDFName.of('Filter'));
          dict.delete(PDFName.of('DecodeParms'));
          dict.set(PDFName.of('Length'), PDFNumber.of(result.length));
          doc.context.assign(ref, PDFRawStream.of(dict, result));
        }
      };
    };
    const contents = page.node.Contents();
    const streams = !contents ? [] : contents instanceof PDFArray ? contents.asArray().map(lookup) : [contents];
    const joined = [];
    streams.forEach(s => { joined.push(streamBytes(lib, s)); joined.push(new Uint8Array([10])); });
    const bytes = new Uint8Array(joined.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    joined.forEach(p => { bytes.set(p, at); at += p.length; });
    const result = stripContent(bytes, ID, H, xobjectsFor(page.node.Resources()), report, fontsFor(page.node.Resources()));
    if (result) page.node.set(PDFName.of('Contents'), doc.context.register(doc.context.flateStream(result)));
    // Old e-mail links in the committee column.
    const annots = lookup(page.node.get(PDFName.of('Annots')));
    if (annots instanceof PDFArray) {
      const keep = annots.asArray().filter(ref => {
        const a = lookup(ref);
        const rect = a instanceof PDFDict && lookup(a.get(PDFName.of('Rect')));
        if (!(rect instanceof PDFArray)) return true;
        const [x0, y0, x1, y1] = rect.asArray().map(v => lookup(v).asNumber());
        const hit = Math.min(x0, x1) < OLD_REGIONS.columnRight || Math.min(y0, y1) > H - OLD_REGIONS.headerBelowTop;
        if (hit) report.links++;
        return !hit;
      });
      if (keep.length !== annots.size()) page.node.set(PDFName.of('Annots'), doc.context.obj(keep));
    }
    return report;
  }

  // White over the old Letter Head area, then the latest Letter Head.
  async function stampLetterhead(doc, page, data, assets) {
    const { rgb, StandardFonts } = pdfLib();
    const H = page.getHeight();
    const W = page.getWidth();
    const white = rgb(1, 1, 1);
    page.drawRectangle({ x: 0, y: H - OLD_REGIONS.headerBelowTop + 2.6, width: W, height: OLD_REGIONS.headerBelowTop - 2.6, color: white });
    page.drawRectangle({ x: 0, y: 0, width: OLD_REGIONS.columnRight - 0.1, height: H - OLD_REGIONS.headerBelowTop + 2.6, color: white });
    const fonts = { regular: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) };
    return drawLetterhead(doc, page, data, assets, fonts);
  }

  async function checkFit(data) {
    const fonts = await standardFonts();
    const layout = layoutSidebar(data, fonts);
    return { scale: layout.scale, overflow: layout.overflow };
  }

  // ---------- Editing helpers (used by the UI and tests) ----------

  function blankLetterhead(year) {
    return { year, version: 0, president: { title: 'DIVISIONAL PRESIDENT', name: '' }, officer: { title: 'JUNIOR DIVISIONAL OFFICER', name: '' }, positions: [] };
  }
  function copyForYear(source, year) {
    const base = source && (source.submitted || source);
    if (!base) return blankLetterhead(year);
    return { year, version: 0, president: Object.assign({}, base.president), officer: Object.assign({}, base.officer), positions: (base.positions || []).map(pos => ({ title: pos.title, people: (pos.people || []).map(p => Object.assign({}, p)) })) };
  }
  function movePosition(positions, index, delta) {
    const to = index + delta;
    if (to < 0 || to >= positions.length) return positions;
    const list = positions.slice();
    const [item] = list.splice(index, 1);
    list.splice(to, 0, item);
    return list;
  }
  const fileName = (year, ext) => 'Letter Head ' + year + '.' + ext;

  const api = { PAGE, SIDEBAR, SIZES, MIN_SCALE, parseCommittee, parseTemplate, readTemplate, layoutSidebar, buildDocx, buildPdf, drawLetterhead, headerAssets, checkFit, removeOldLetterhead, stampLetterhead, contentOps, OLD_REGIONS, blankLetterhead, copyForYear, movePosition, fileName, wrapWords, sidebarRange };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KPTLetterhead = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
