(function (root) {
  'use strict';
  // Owner letter tools: Parent Consent Letter + NCO Letter of Appointment.
  // Fills a base PDF (the Owner's Word template saved as PDF) with pdf-lib.
  // Pure client-side: nothing is uploaded or stored on the server.
  // Coordinates are PDF points, bottom-left origin, measured from the base PDFs.

  function getLib() {
    if (root.PDFLib) return root.PDFLib;
    throw new Error('pdf-lib is not loaded.');
  }

  // ---------- Layouts (calibrated against the Owner's Word-exported base PDFs) ----------

  const CONSENT_LAYOUT = {
    pageCount: 1,
    pageSize: [595.32, 841.92],
    font: { size: 11, squeeze: 83, bold: true }, // Helvetica-Bold at 83% ≈ Arial Narrow Bold widths
    valueX: 210.24,
    valueRight: 555,
    lineHeight: 14,
    minLineHeight: 11,
    contentBottom: 104,  // lowest ink in the base PDF (No.Ic Ibu/Bapa/Penjaga)
    pageBottom: 28,      // never push content below this
    // Table rows that grow with their value. Each band is the full row strip
    // (label included); baseline is the label's baseline in the base PDF.
    bands: [
      { key: 'program', top: 470, bottom: 454.7, baseline: 460.2 },
      { key: 'dates', top: 436.65, bottom: 418.55, baseline: 424.1 },
      { key: 'venue', top: 418.55, bottom: 398.25, baseline: 406.0 }
    ]
  };

  const NCO_LAYOUT = {
    pageCount: 1,
    pageSize: [612, 792],
    size: 11,
    left: 147.36,
    right: 570.3,
    lines: {
      ref: 615.1,
      date: 589.8,
      name: 564.5,
      nric: 551.9,
      re: 476.0,
      para: 450.6
    },
    reX: 150.4,
    paraIndentX: 202.44,
    paraLineHeight: 12.6,
    paraMaxLines: 2
  };

  // ---------- Text helpers ----------

  const MALAY_MONTHS = ['JANUARI', 'FEBRUARI', 'MAC', 'APRIL', 'MEI', 'JUN', 'JULAI', 'OGOS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DISEMBER'];
  const MALAY_DAYS = ['AHAD', 'ISNIN', 'SELASA', 'RABU', 'KHAMIS', 'JUMAAT', 'SABTU'];
  const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const RANKS = ['Lance Corporal', 'Corporal', 'Sergeant', 'Cadet Leader'];

  // English/Malay only: the base PDF fonts are WinAnsi (no CJK).
  function latin(value, label) {
    const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    const bad = text.match(/[^ -~ -ÿ–—‘’“”…]/);
    if (bad) throw new Error((label ? label + ': ' : '') + 'character "' + bad[0] + '" is not supported. Use English letters only.');
    return text;
  }

  function parseDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return null;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return d;
  }

  // "09:00" -> "9.00AM", "13:30" -> "1.30PM", "00:15" -> "12.15AM"
  function formatTime(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
    if (!m || +m[1] > 23 || +m[2] > 59) return '';
    const h = +m[1];
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + '.' + m[2] + (h < 12 ? 'AM' : 'PM');
  }

  // { date: '2026-12-14', start: '09:00', end: '17:00' } -> "14 DISEMBER 2026 (ISNIN), 9.00AM HINGGA 5.00PM"
  function formatConsentRow(row) {
    const d = parseDate(row && row.date);
    if (!d) throw new Error('Each date row needs a valid date.');
    let text = d.getUTCDate() + ' ' + MALAY_MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear() + ' (' + MALAY_DAYS[d.getUTCDay()] + ')';
    const start = formatTime(row.start);
    const end = formatTime(row.end);
    if (start && end) text += ', ' + start + ' HINGGA ' + end;
    else if (start) text += ', ' + start;
    return text;
  }

  function ordinalSuffix(n) {
    const v = n % 100;
    if (v >= 11 && v <= 13) return 'th';
    return { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
  }

  // '2026-06-20' -> [{text:'20'}, {text:'th', sup:true}, {text:' June 2026'}]
  function letterDateParts(iso) {
    const d = parseDate(iso);
    if (!d) throw new Error('Enter a valid date.');
    const day = d.getUTCDate();
    return [{ text: String(day) }, { text: ordinalSuffix(day), sup: true }, { text: ' ' + EN_MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear() }];
  }
  const letterDateText = iso => letterDateParts(iso).map(p => p.text).join('');

  function formatRef(dateIso, seq) {
    const d = parseDate(dateIso);
    const n = Number(seq);
    if (!d) throw new Error('Enter a valid letter date.');
    if (!Number.isInteger(n) || n < 1 || n > 999) throw new Error('Ref number must be a whole number from 1.');
    return 'SJAM/KPT/CNCO/APP/' + String(d.getUTCFullYear()).slice(-2) + '-' + n;
  }

  function formatIc(value) {
    const raw = String(value == null ? '' : value).trim();
    const digits = raw.replace(/[\s-]/g, '');
    return /^\d{12}$/.test(digits) ? digits.slice(0, 6) + '-' + digits.slice(6, 8) + '-' + digits.slice(8) : raw;
  }

  // "TAN ZHE JIANG" -> "Tan Zhe Jiang" (keeps short particles like "bin"/"a/l" lower-case).
  function titleCase(value) {
    return String(value == null ? '' : value).toLowerCase().replace(/\s+/g, ' ').trim()
      .split(' ').map(w => /^(bin|binti|bt|a\/l|a\/p|anak|ak)$/.test(w) ? w : w.replace(/(^|[-'(])([a-z])/g, (m, a, b) => a + b.toUpperCase())).join(' ');
  }

  // Highest Promotion award -> current rank; none -> 'Cadet'.
  function currentRank(awards, memberId) {
    let best = -1;
    (awards || []).forEach(a => {
      if (!a || a.archived || a.memberId !== memberId || a.category !== 'Promotion') return;
      const i = RANKS.indexOf(String(a.level || '').trim());
      if (i > best) best = i;
    });
    return best < 0 ? 'Cadet' : RANKS[best];
  }
  function nextRank(rank) {
    if (rank === 'Cadet') return RANKS[0];
    const i = RANKS.indexOf(rank);
    return i >= 0 && i < RANKS.length - 1 ? RANKS[i + 1] : '';
  }

  // Greedy word wrap.
  function wrapText(text, font, size, width) {
    const words = String(text || '').split(' ').filter(Boolean);
    const lines = [];
    let line = '';
    words.forEach(word => {
      const next = line ? line + ' ' + word : word;
      if (!line || font.widthOfTextAtSize(next, size) <= width) line = next;
      else { lines.push(line); line = word; }
    });
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  // ---------- PDF helpers ----------

  async function loadBase(bytes, layout, label) {
    const { PDFDocument } = getLib();
    let doc;
    try { doc = await PDFDocument.load(bytes); } catch (e) { throw new Error(label + ' base PDF could not be read.'); }
    const pages = doc.getPages();
    const { width, height } = pages[0].getSize();
    if (pages.length !== layout.pageCount || Math.abs(width - layout.pageSize[0]) > 3 || Math.abs(height - layout.pageSize[1]) > 3) {
      throw new Error('This does not look like the ' + label + ' base PDF (expected ' + layout.pageCount + ' page(s)). Upload the right file.');
    }
    return doc;
  }

  function drawSqueezed(page, text, opts) {
    const { setCharacterSqueeze } = getLib();
    if (opts.squeeze && opts.squeeze !== 100) page.pushOperators(setCharacterSqueeze(opts.squeeze));
    page.drawText(text, opts);
    if (opts.squeeze && opts.squeeze !== 100) page.pushOperators(setCharacterSqueeze(100));
  }

  // ---------- Parent Consent Letter ----------

  function consentValues(data) {
    const program = latin(data && data.program, 'Program name').toUpperCase();
    const venue = latin(data && data.venue, 'Venue').toUpperCase();
    const rows = (data && data.dates || []).filter(r => r && (r.date || r.start || r.end));
    if (!program) throw new Error('Enter the program name.');
    if (!venue) throw new Error('Enter the venue.');
    if (!rows.length) throw new Error('Add at least one date.');
    return { program, venue, dates: rows.map(formatConsentRow) };
  }

  async function buildConsentPdf(templateBytes, data, layout) {
    layout = layout || CONSENT_LAYOUT;
    const values = consentValues(data);
    const { PDFDocument, StandardFonts, rgb } = getLib();
    const base = await loadBase(templateBytes, layout, 'Parent Consent Letter');
    const out = await PDFDocument.create();
    const font = await out.embedFont(layout.font.bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica);
    const size = layout.font.size;
    const squeeze = layout.font.squeeze || 100;
    const scaleW = squeeze / 100;
    const width = (layout.valueRight - layout.valueX) / scaleW; // squeezed text fits more

    // Lines per band (program/venue wrap; dates one per row).
    const bandLines = layout.bands.map(band => {
      if (band.key === 'dates') return values.dates;
      return wrapText(values[band.key], font, size, width);
    });
    let lineHeight = layout.lineHeight;
    const extraLines = bandLines.reduce((sum, lines) => sum + lines.length - 1, 0);
    const room = layout.contentBottom - layout.pageBottom;
    if (extraLines * lineHeight > room) lineHeight = room / extraLines;
    if (lineHeight < layout.minLineHeight) throw new Error('Too many lines to fit on the letter. Shorten the text or use fewer date rows.');
    const fontSize = Math.min(size, lineHeight * 0.8);

    const basePage = base.getPages()[0];
    const [pw, ph] = [basePage.getWidth(), basePage.getHeight()];
    const page = out.addPage([pw, ph]);
    const black = rgb(0, 0, 0);
    // Cut page 1 into strips: fixed parts move down by the lines added above them.
    const strips = [];
    let cursor = ph;
    let shift = 0;
    layout.bands.forEach((band, i) => {
      const extra = (bandLines[i].length - 1) * lineHeight;
      strips.push({ top: cursor, bottom: band.top, shift });
      strips.push({ top: band.top, bottom: band.bottom, shift: shift + extra / 2, band, lines: bandLines[i], baseline: band.baseline - shift });
      shift += extra;
      cursor = band.bottom;
    });
    strips.push({ top: cursor, bottom: 0, shift });
    for (const strip of strips) {
      if (strip.top - strip.bottom < 0.5) continue;
      const embedded = await out.embedPage(basePage, { left: 0, right: pw, top: strip.top, bottom: strip.bottom });
      page.drawPage(embedded, { x: 0, y: strip.bottom - strip.shift });
      if (strip.band) {
        strip.lines.forEach((line, n) => {
          drawSqueezed(page, line, { x: layout.valueX, y: strip.baseline - n * lineHeight, size: fontSize, font, color: black, squeeze });
        });
      }
    }
    const copied = await out.copyPages(base, base.getPageIndices().slice(1));
    copied.forEach(p => out.addPage(p));
    out.setTitle('Parent Consent Letter - ' + values.program);
    return out.save();
  }

  // ---------- NCO Letter of Appointment ----------

  function ncoValues(data) {
    const d = data || {};
    const name = latin(d.name, 'Name');
    const ic = latin(formatIc(d.ic), 'NRIC');
    const fromRank = latin(d.currentRank, 'Current rank');
    const toRank = latin(d.newRank, 'New rank');
    if (!name) throw new Error('Enter the member name.');
    if (!ic) throw new Error('Enter the NRIC.');
    if (!toRank) throw new Error('Choose the new rank.');
    const ref = formatRef(d.letterDate, d.refNo);
    return { name, ic, fromRank, toRank, ref, letterDate: d.letterDate, effectiveDate: d.effectiveDate || d.letterDate };
  }

  // Lay out runs ({text, sup}) as a justified paragraph. Returns lines of positioned pieces.
  function layoutParagraph(runs, font, size, firstX, left, right) {
    const supSize = size * 0.58;
    const widthOf = piece => font.widthOfTextAtSize(piece.text, piece.sup ? supSize : size);
    // Split runs into words; a word may hold several pieces ("20" + "th").
    const words = [];
    let current = [];
    runs.forEach(run => {
      const parts = run.text.split(/( )/);
      parts.forEach(part => {
        if (part === ' ') { if (current.length) words.push(current); current = []; }
        else if (part) current.push({ text: part, sup: !!run.sup });
      });
    });
    if (current.length) words.push(current);
    const space = font.widthOfTextAtSize(' ', size);
    const lines = [];
    let line = [];
    let lineWidth = 0;
    let startX = firstX;
    words.forEach(word => {
      const w = word.reduce((s, p) => s + widthOf(p), 0);
      const avail = right - startX;
      if (line.length && lineWidth + space + w > avail) {
        lines.push({ words: line, width: lineWidth, startX });
        line = []; lineWidth = 0; startX = left;
      }
      lineWidth += (line.length ? space : 0) + w;
      line.push({ pieces: word, width: w });
    });
    if (line.length) lines.push({ words: line, width: lineWidth, startX, last: true });
    return lines.map((ln, i) => {
      const gaps = ln.words.length - 1;
      const justify = !ln.last && i < lines.length - 1 && gaps > 0;
      const gap = justify ? space + (right - ln.startX - ln.width) / gaps : space;
      let x = ln.startX;
      const pieces = [];
      ln.words.forEach(word => {
        word.pieces.forEach(p => { pieces.push({ text: p.text, sup: p.sup, x }); x += widthOf(p); });
        x += gap;
      });
      return pieces;
    });
  }

  function drawRuns(page, runs, x, y, font, size, color) {
    const supSize = size * 0.58;
    runs.forEach(run => {
      const s = run.sup ? supSize : size;
      page.drawText(run.text, { x, y: run.sup ? y + size * 0.33 : y, size: s, font, color });
      x += font.widthOfTextAtSize(run.text, s);
    });
  }

  // options.letterhead = { data, assets }: put the latest submitted Letter Head on the letter.
  async function buildNcoPdf(templateBytes, data, layout, options) {
    layout = layout || NCO_LAYOUT;
    const v = ncoValues(data);
    const { StandardFonts, rgb, PDFDocument } = getLib();
    const base = await loadBase(templateBytes, layout, 'NCO Letter');
    let doc = base;
    let page = base.getPages()[0];
    if (options && options.letterhead) {
      doc = await PDFDocument.create();
      page = await letterheadPage(doc, base, options.letterhead);
    }
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const size = layout.size;
    const black = rgb(0, 0, 0);
    const y = layout.lines;
    drawRuns(page, [{ text: 'Ref: ' + v.ref }], layout.left, y.ref, font, size, black);
    drawRuns(page, [{ text: 'Date: ' }].concat(letterDateParts(v.letterDate)), layout.left, y.date, font, size, black);
    drawRuns(page, [{ text: (v.fromRank ? v.fromRank + ' ' : '') + v.name }], layout.left, y.name, font, size, black);
    drawRuns(page, [{ text: '(NRIC: ' + v.ic + ')' }], layout.left, y.nric, font, size, black);
    drawRuns(page, [{ text: 'Re: Letter of Appointment – ' + v.toRank }], layout.reX, y.re, bold, size, black);
    const runs = [{ text: 'With reference to the SJAM General Regulations 3-8, we are pleased to promote to the rank of ' + v.toRank + ' with effect from ' }]
      .concat(letterDateParts(v.effectiveDate)).concat([{ text: '.' }]);
    const lines = layoutParagraph(runs, font, size, layout.paraIndentX, layout.left, layout.right);
    if (lines.length > layout.paraMaxLines) throw new Error('The appointment sentence is too long for the letter.');
    const supSize = size * 0.58;
    lines.forEach((pieces, i) => {
      const baseY = y.para - i * layout.paraLineHeight;
      pieces.forEach(p => page.drawText(p.text, { x: p.x, y: p.sup ? baseY + size * 0.33 : baseY, size: p.sup ? supSize : size, font, color: black }));
    });
    doc.setTitle('NCO Letter of Appointment - ' + v.name);
    return doc.save();
  }

  // ---------- Cadet NCO Promotion Application (Covering Letter + ADM-01 + ADM-02) ----------
  // Three Owner Word templates saved as PDF. The empties already carry the
  // Divisional Officer's signature and the committee sidebar, so they are
  // uploaded once per browser (IndexedDB), never bundled into the public repo.

  const PROMO_RANKS = ['Cadet Leader', 'Cadet Sergeant'];
  const PROMO_CURRENT = ['Sergeant', 'Corporal', 'Lance Corporal'];
  const PROMO_SSS = [100, 200, 500, 750, 1000];
  const PROMO_ITEMS = ['Division Covering Letter', 'Support Document & Letter (eg: Certificate)', 'Recommendation Letter From School', 'Application Form (SJAMKPT/CADET/ADM-02)', 'Copies of BFC4 (Updated)'];

  const PROMO_LETTER_LAYOUT = {
    pageCount: 1,
    pageSize: [612, 792],
    size: 11.04,
    // "Date :" sits right-aligned at the end of the line in the Word file.
    date: { right: 532.6, baseline: 613.08, gap: 9.2, cover: [495, 609.5, 540, 625] },
    // Paragraph 2 lines 2..4 are re-typeset (line 1 "2. We are pleased ... would like to" is kept).
    para: { left: 147.36, right: 593.1, baseline: 406.96, lineHeight: 12.65, maxLines: 3, cover: [144, 378.6, 600, 416.6] }
  };

  const PROMO_ADM1_LAYOUT = {
    pageCount: 1,
    pageSize: [595.32, 841.92],
    dateBox: { x: 450, baseline: 625.68, size: 11, right: 536 },
    dateLine: { x: 151.32, baseline: 281.76, size: 12 },
    yesX: 371.8, noX: 407.2,
    commentX: 428, commentRight: 539,
    itemX: 113.75, numberX: 85.68,
    rows: [572.52, 550.2, 527.76, 505.44, 483.12, 460.8, 438.48]
  };

  const PROMO_ADM2_LAYOUT = {
    pageCount: 1,
    pageSize: [595.44, 841.68],
    boxes: {
      'Cadet Leader': [153, 624.49, 178.5, 646.24],
      'Cadet Sergeant': [261.75, 624.49, 287.25, 646.24],
      Male: [480.75, 551.05, 495, 567.45],
      Female: [534.25, 551, 548.5, 567.4],
      Sergeant: [144.75, 499.65, 170.25, 514.25],
      Corporal: [354.75, 496.65, 380.25, 514],
      'Lance Corporal': [144.75, 474.8, 170.25, 491.85],
      100: [175.2, 361.01, 190.2, 379.01],
      200: [261.75, 361.62, 276.15, 380.81],
      500: [342.15, 359.26, 357.6, 379.12],
      750: [430.2, 359.81, 445.65, 380.21],
      1000: [174, 336.22, 188.7, 355.62]
    },
    name: { backing: true, x: 174.6, baseline: 584.04, size: 12, right: 536 },
    ic: { backing: true, x: 152.6, baseline: 558.96, size: 10, right: 272 },
    sjamId: { backing: true, x: 330.7, baseline: 558.96, size: 10, right: 402 },
    position: { backing: true, x: 162.8, baseline: 448.32, size: 12, right: 342 },
    joinDate: { x: 439.23, baseline: 451.34, size: 11.04, right: 540 },
    phone: { backing: true, x: 181.6, baseline: 417.96, size: 12, right: 334 },
    email: { backing: true, x: 384.2, baseline: 420.96, size: 12, right: 540 },
    hours: { x: 340.6, baseline: 392.16, size: 10, right: 408 },
    cert: { x: 285.71, baseline: 314.52, size: 11.04, right: 540 },
    contrib: { x: 65.16, right: 500, baseline: 261.6, lineHeight: 23, minLineHeight: 11.5, size: 9.96, bottom: 184 },
    date: { x: 130.34, baseline: 78.25, size: 11.04 }
  };

  const pad2 = n => String(n).padStart(2, '0');
  function requireDate(iso, label) {
    const d = parseDate(iso);
    if (!d) throw new Error('Enter a valid ' + label + '.');
    return d;
  }
  // Formats copied from the Owner's samples.
  const promoLetterDate = iso => { const d = requireDate(iso, 'application date'); return pad2(d.getUTCDate()) + '/' + pad2(d.getUTCMonth() + 1) + '/' + String(d.getUTCFullYear()).slice(-2); };
  const promoChecklistDate = iso => { const d = requireDate(iso, 'application date'); return d.getUTCDate() + ' ' + EN_MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const promoFormDate = iso => { const d = requireDate(iso, 'application date'); return d.getUTCDate() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); };
  const promoJoinDate = iso => { const d = parseDate(iso); return d ? pad2(d.getUTCDate()) + '/' + pad2(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() : latin(iso, 'Join date'); };

  // Malaysian NRIC: last digit odd = male, even = female.
  function genderFromIc(ic) {
    const digits = String(ic || '').replace(/\D/g, '');
    if (digits.length !== 12) return '';
    return Number(digits[11]) % 2 ? 'Male' : 'Female';
  }
  // Highest SSS award ("SSS 200 - Blue") -> 200; none -> null.
  function currentSssTier(awards, memberId) {
    let best = null;
    (awards || []).forEach(a => {
      if (!a || a.archived || a.memberId !== memberId || a.category !== 'Special Service Shield') return;
      const m = /(\d{3,4})/.exec(String(a.level || '') + ' ' + String(a.name || ''));
      const tier = m ? Number(m[1]) : NaN;
      if (PROMO_SSS.includes(tier) && (best == null || tier > best)) best = tier;
    });
    return best;
  }
  // Current rank (from Promotion awards) -> the ADM-02 "Recommend For" choice.
  function promoTarget(rank) {
    if (rank === 'Sergeant') return 'Cadet Leader';
    if (rank === 'Corporal') return 'Cadet Sergeant';
    return '';
  }
  function promoCertRef(dateIso, seq) {
    const d = parseDate(dateIso);
    return d ? d.getUTCFullYear() + '-' + seq : '';
  }

  function promoSentence(applicants) {
    return applicants.map(a => '1 Cadet NCO for ' + a.recommendFor).join(' and ');
  }

  function promotionValues(data) {
    const d = data || {};
    const date = d.date;
    requireDate(date, 'application date');
    const applicants = (d.applicants || []).filter(Boolean);
    if (!applicants.length) throw new Error('Add at least one applicant.');
    if (applicants.length > 2) throw new Error('One application can hold at most 1 Cadet Leader and 1 Cadet Sergeant.');
    const seen = new Set();
    const list = applicants.map((a, i) => {
      const label = 'Applicant ' + (i + 1);
      const recommendFor = String(a.recommendFor || '');
      if (!PROMO_RANKS.includes(recommendFor)) throw new Error(label + ': choose Cadet Leader or Cadet Sergeant.');
      if (seen.has(recommendFor)) throw new Error('Only 1 applicant can be recommended for ' + recommendFor + '.');
      seen.add(recommendFor);
      const name = latin(a.name, label + ' name');
      if (!name) throw new Error(label + ': enter the name.');
      const gender = ['Male', 'Female'].includes(a.gender) ? a.gender : '';
      const currentRank = PROMO_CURRENT.includes(a.currentRank) ? a.currentRank : '';
      const sss = a.sss === '' || a.sss == null ? null : Number(a.sss);
      if (sss != null && !PROMO_SSS.includes(sss)) throw new Error(label + ': SSS must be 100, 200, 500, 750 or 1000.');
      const hoursText = a.dutyHours === '' || a.dutyHours == null ? '' : String(a.dutyHours).trim();
      if (hoursText && !(Number(hoursText) >= 0)) throw new Error(label + ': Duty hours must be a number.');
      return {
        recommendFor, name, gender, currentRank, sss,
        ic: latin(a.ic, label + ' NRIC').replace(/[\s-]/g, ''),
        sjamId: latin(a.sjamId, label + ' SJAM ID'),
        position: latin(a.position, label + ' position'),
        joinDate: a.joinDate ? promoJoinDate(a.joinDate) : '',
        phone: latin(a.phone, label + ' contact no.'),
        email: latin(a.email, label + ' email'),
        dutyHours: hoursText ? String(Math.round(Number(hoursText) * 100) / 100) : '',
        certNo: latin(a.certNo, label + ' certificate number'),
        contributions: String(a.contributions == null ? '' : a.contributions).split(/\r?\n/).map(line => latin(line, label + ' contributions')).filter(Boolean)
      };
    });
    // Cadet Leader first, as in the covering letter.
    list.sort((x, y) => PROMO_RANKS.indexOf(x.recommendFor) - PROMO_RANKS.indexOf(y.recommendFor));
    const items = PROMO_ITEMS.map((label, i) => {
      const item = (d.checklist || [])[i] || {};
      return { label, answer: ['YES', 'NO'].includes(item.answer) ? item.answer : '', comment: latin(item.comment, 'Checklist comment') };
    });
    const extra = (d.extraItems || []).slice(0, 2).map(item => ({
      label: latin(item && item.label, 'Checklist item'),
      answer: item && ['YES', 'NO'].includes(item.answer) ? item.answer : '',
      comment: latin(item && item.comment, 'Checklist comment')
    })).filter(item => item.label || item.answer || item.comment);
    return { date, applicants: list, items, extra };
  }

  // Shrink text until it fits [x, right].
  function fitSize(font, text, size, width, min) {
    let s = size;
    while (s > (min || 6) && font.widthOfTextAtSize(text, s) > width) s -= 0.25;
    return s;
  }
  function drawFit(page, text, box, font, color) {
    if (!text) return;
    const size = fitSize(font, text, box.size, box.right - box.x);
    if (box.backing) {
      const { rgb } = getLib();
      page.drawRectangle({ x: box.x - 1, y: box.baseline - size * 0.25, width: font.widthOfTextAtSize(text, size) + 2, height: size * 1.05, color: rgb(1, 1, 1) });
    }
    page.drawText(text, { x: box.x, y: box.baseline, size, font, color });
  }
  function drawCross(page, rect, font, color) {
    if (!rect) return;
    const [x0, y0, x1, y1] = rect;
    const size = Math.min(11, (y1 - y0) * 0.75);
    const w = font.widthOfTextAtSize('X', size);
    page.drawText('X', { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - size * 0.33, size, font, color });
  }
  // Draw the base page as a Form XObject on a fresh page, so the Word PDF's own
  // graphics state (clips, transforms) cannot shift or hide what we add.
  async function clonePage(out, base) {
    const src = base.getPages()[0];
    const { width, height } = src.getSize();
    const embedded = await out.embedPage(src);
    const page = out.addPage([width, height]);
    page.drawPage(embedded, { x: 0, y: 0 });
    return page;
  }
  // Phase 2 (Owner 2026-12-31): the letter's own old Letter Head text is taken out of
  // the page, then the latest submitted Letter Head is drawn. The body is not touched.
  async function letterheadPage(out, base, letterhead) {
    const LH = root.KPTLetterhead;
    if (!LH || !LH.removeOldLetterhead) throw new Error('The Letter Head helper is not loaded. Reload the page.');
    const report = LH.removeOldLetterhead(base, base.getPages()[0]);
    if (report.shifted) throw new Error('The new Letter Head cannot be put on this base PDF without moving its text. Untick "Use the latest Letter Head" to use the base PDF as it is.');
    const page = await clonePage(out, base);
    await LH.stampLetterhead(out, page, letterhead.data, letterhead.assets);
    return page;
  }
  const whiteOut = (page, rgb, [x0, y0, x1, y1]) => page.drawRectangle({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, color: rgb(1, 1, 1) });

  async function drawPromoLetter(out, base, v, letterhead) {
    const L = PROMO_LETTER_LAYOUT;
    const { StandardFonts, rgb } = getLib();
    const page = letterhead ? await letterheadPage(out, base, letterhead) : await clonePage(out, base);
    const font = await out.embedFont(StandardFonts.Helvetica);
    const black = rgb(0, 0, 0);
    // Date line.
    whiteOut(page, rgb, L.date.cover);
    const value = promoLetterDate(v.date);
    const valueX = L.date.right - font.widthOfTextAtSize(value, L.size);
    const label = 'Date :';
    page.drawText(label, { x: valueX - L.date.gap - font.widthOfTextAtSize(label, L.size), y: L.date.baseline, size: L.size, font, color: black });
    page.drawText(value, { x: valueX, y: L.date.baseline, size: L.size, font, color: black });
    // Paragraph 2, from "recommend promotion of ..." to "attention.".
    whiteOut(page, rgb, L.para.cover);
    const text = 'recommend promotion of ' + promoSentence(v.applicants) + ' from our division. Herewith enclosed item / document as requested in checklist (SJAMKPT/CADET/ADM-01) to your attention.';
    const lines = layoutParagraph([{ text }], font, L.size, L.para.left, L.para.left, L.para.right);
    if (lines.length > L.para.maxLines) throw new Error('The covering letter paragraph is too long.');
    lines.forEach((pieces, i) => pieces.forEach(p => page.drawText(p.text, { x: p.x, y: L.para.baseline - i * L.para.lineHeight, size: L.size, font, color: black })));
  }

  async function drawPromoChecklist(out, base, v) {
    const L = PROMO_ADM1_LAYOUT;
    const { StandardFonts, rgb } = getLib();
    const page = await clonePage(out, base);
    const font = await out.embedFont(StandardFonts.Helvetica);
    const bold = await out.embedFont(StandardFonts.HelveticaBold);
    const black = rgb(0, 0, 0);
    const checklistDate = promoChecklistDate(v.date);
    drawFit(page, checklistDate, { x: L.dateBox.x, baseline: L.dateBox.baseline, size: L.dateBox.size, right: L.dateBox.right }, font, black);
    page.drawText(checklistDate, { x: L.dateLine.x, y: L.dateLine.baseline, size: L.dateLine.size, font: bold, color: black });
    const rows = v.items.concat(v.extra);
    rows.forEach((item, i) => {
      const y = L.rows[i];
      if (i >= PROMO_ITEMS.length) { // the template numbers its 5 rows 1, 2, 3, 3, 4
        page.drawText(i + '.', { x: L.numberX, y, size: 11.04, font, color: black });
        drawFit(page, item.label, { x: L.itemX, baseline: y, size: 11.04, right: 350 }, font, black);
      }
      if (item.answer) {
        const cx = item.answer === 'YES' ? L.yesX : L.noX;
        page.drawText('/', { x: cx - font.widthOfTextAtSize('/', 11.04) / 2, y, size: 11.04, font, color: black });
      }
      drawFit(page, item.comment, { x: L.commentX, baseline: y, size: 10, right: L.commentRight }, font, black);
    });
  }

  async function drawPromoForm(out, base, v, a) {
    const L = PROMO_ADM2_LAYOUT;
    const { StandardFonts, rgb } = getLib();
    const page = await clonePage(out, base);
    const times = await out.embedFont(StandardFonts.TimesRoman);
    const timesBold = await out.embedFont(StandardFonts.TimesRomanBold);
    const helv = await out.embedFont(StandardFonts.Helvetica);
    const black = rgb(0, 0, 0);
    drawCross(page, L.boxes[a.recommendFor], times, black);
    drawFit(page, a.name, L.name, times, black);
    drawFit(page, a.ic, L.ic, helv, black);
    drawFit(page, a.sjamId, L.sjamId, helv, black);
    if (a.gender) drawCross(page, L.boxes[a.gender], times, black);
    if (a.currentRank) drawCross(page, L.boxes[a.currentRank], times, black);
    drawFit(page, a.position, L.position, times, black);
    drawFit(page, a.joinDate, L.joinDate, times, black);
    drawFit(page, a.phone, L.phone, times, black);
    drawFit(page, a.email, L.email, times, black);
    drawFit(page, a.dutyHours, L.hours, times, black);
    if (a.sss) drawCross(page, L.boxes[a.sss], times, black);
    drawFit(page, a.certNo, L.cert, times, black);
    // Contributions: wrap each typed paragraph; squeeze line spacing if long.
    const c = L.contrib;
    const lines = [];
    a.contributions.forEach(par => wrapText(par, times, c.size, c.right - c.x).forEach(line => lines.push(line)));
    if (lines.length) {
      const room = c.baseline - c.bottom;
      const lineHeight = lines.length > 1 ? Math.min(c.lineHeight, room / (lines.length - 1)) : c.lineHeight;
      if (lineHeight < c.minLineHeight) throw new Error(a.name + ': Contributions & Achievement is too long for the box. Shorten it.');
      lines.forEach((line, i) => page.drawText(line, { x: c.x, y: c.baseline - i * lineHeight, size: c.size, font: times, color: black }));
    }
    page.drawText(promoFormDate(v.date), { x: L.date.x, y: L.date.baseline, size: L.date.size, font: timesBold, color: black });
  }

  // templates: { letter, adm1, adm2 } base PDF bytes. Returns 3 separate PDFs:
  // { letter, adm1, adm2 }; adm2 holds one form per applicant (Cadet Leader first).
  // options.letterhead = { data, assets }: the covering letter gets the latest Letter Head
  // (ADM-01 and ADM-02 are SJAM forms without a Letter Head).
  async function buildPromotionFiles(templates, data, options) {
    const v = promotionValues(data);
    const t = templates || {};
    if (!t.letter || !t.adm1 || !t.adm2) throw new Error('Upload all 3 base PDFs first.');
    const { PDFDocument } = getLib();
    const letter = await loadBase(t.letter, PROMO_LETTER_LAYOUT, 'Covering Letter');
    const adm1 = await loadBase(t.adm1, PROMO_ADM1_LAYOUT, 'ADM-01 Checklist');
    const adm2 = await loadBase(t.adm2, PROMO_ADM2_LAYOUT, 'ADM-02 Application Form');
    const names = v.applicants.map(a => a.name).join(', ');
    const letterOut = await PDFDocument.create();
    await drawPromoLetter(letterOut, letter, v, options && options.letterhead);
    letterOut.setTitle('Cadet Promotion Application Letter TCCD - ' + names);
    const adm1Out = await PDFDocument.create();
    await drawPromoChecklist(adm1Out, adm1, v);
    adm1Out.setTitle('SJAMKPT ADM-1');
    const adm2Out = await PDFDocument.create();
    for (const a of v.applicants) await drawPromoForm(adm2Out, adm2, v, a);
    adm2Out.setTitle('SJAMKPT ADM-2');
    return {
      names,
      letter: await letterOut.save(),
      adm1: await adm1Out.save(),
      adm2: await adm2Out.save()
    };
  }

  const api = {
    CONSENT_LAYOUT, NCO_LAYOUT, RANKS,
    formatTime, formatConsentRow, ordinalSuffix, letterDateParts, letterDateText, formatRef, formatIc, titleCase,
    currentRank, nextRank, wrapText, layoutParagraph, consentValues, ncoValues,
    buildConsentPdf, buildNcoPdf,
    PROMO_RANKS, PROMO_CURRENT, PROMO_SSS, PROMO_ITEMS, PROMO_LETTER_LAYOUT, PROMO_ADM1_LAYOUT, PROMO_ADM2_LAYOUT,
    promoLetterDate, promoChecklistDate, promoFormDate, promoJoinDate, genderFromIc, currentSssTier, promoTarget, promoCertRef, promoSentence,
    promotionValues, buildPromotionFiles
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KPTLetterPDF = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
