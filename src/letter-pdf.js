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

  async function buildNcoPdf(templateBytes, data, layout) {
    layout = layout || NCO_LAYOUT;
    const v = ncoValues(data);
    const { StandardFonts, rgb } = getLib();
    const doc = await loadBase(templateBytes, layout, 'NCO Letter');
    const page = doc.getPages()[0];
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

  const api = {
    CONSENT_LAYOUT, NCO_LAYOUT, RANKS,
    formatTime, formatConsentRow, ordinalSuffix, letterDateParts, letterDateText, formatRef, formatIc, titleCase,
    currentRank, nextRank, wrapText, layoutParagraph, consentValues, ncoValues,
    buildConsentPdf, buildNcoPdf
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KPTLetterPDF = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
