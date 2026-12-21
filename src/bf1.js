(function (root) {
  'use strict';
  // BF1 (SJAM-OPS-01-BF1) Penyata Tahunan dan Rekod — Admin tool (Owner 2026-12-21).
  // Pick the year. The name list is every member Active in that year (Graduated / Withdrawn
  // left out), adults first, then cadets by SJAM ID. Page 2 columns come from the system:
  // BFA/EFA and Home Nursing exam dates, DIM count, Inspection (H/TH, K by hand), Duty hours,
  // Cekap = the system's Efficient (Pending -> blank). Page 1's Keanggotaan table is counted
  // from the same list: Ambulans = lelaki, Perawatan = perempuan, Dewasa = adult, Kadet = cadet.
  // Header boxes, Kes dirawat and Pengangkutan are typed by hand. Hand edits stay in this browser.

  const KAUM = ['M', 'C', 'I', 'L'];
  const KAUM_LABEL = { M: 'Melayu', C: 'Cina', I: 'India', L: 'Lain-lain' };
  const RACE_TO_KAUM = { Melayu: 'M', Cina: 'C', India: 'I', Other: 'L' };
  const RANKS = ['Cadet', 'Lance Corporal', 'Corporal', 'Sergeant', 'Cadet Leader'];
  // Keanggotaan rows of BF1-Pg1 (label, Excel row).
  const JAWATAN = [
    ['Yang Dipertua / Presiden', 14], ['Timbalan Yang Dipertua / Timbalan Presiden', 15], ['Naib Yang Dipertua / Naib Presiden', 16],
    ['Pemerintah Negeri/Wilayah/Kawasan', 17], ['Timbalan Pemerintah Negeri/Wilayah/Kawasan', 18], ['Pegawai Perubatan (Doktor)', 19],
    ['Pegawai Perawatan (Jururawat)', 20], ['Pegawai Turus Negeri/Wilayah/Kawasan', 21], ['Penguasa Bahagian', 22],
    ['Pegawai Bahagian/Pegawai Muda Bahagian', 23], ['Pegawai Waran', 24], ['Staf Sarjan', 25], ['Ketua Kadet', 26], ['Sarjan', 27],
    ['Koperal', 28], ['Lans Koperal', 29], ['Ahli', 30], ['Pegawai/Ahli Simpanan', 31], ['Pembantu (Auxiliaries)', 32]
  ];
  const JAWATAN_NAMES = JAWATAN.map(([name]) => name);
  const RANK_TO_JAWATAN = { 'Cadet Leader': 'Ketua Kadet', Sergeant: 'Sarjan', Corporal: 'Koperal', 'Lance Corporal': 'Lans Koperal', Cadet: 'Ahli' };
  const ADULT_JAWATAN = 'Pegawai Bahagian/Pegawai Muda Bahagian';
  const STATUSES = ['H', 'TH', 'K'];
  // Keanggotaan column groups: Ambulans (L) / Perawatan (P) x Dewasa / Kadet, then M C I L.
  const GROUP_COL = { 'L-Dewasa': 'I', 'L-Kadet': 'M', 'P-Dewasa': 'Q', 'P-Kadet': 'U' };
  const PAGE2 = { first: 9, count: 30 };
  const HEADER_FIELDS = [
    ['negeri', '*Negeri/Wilayah', 'D4', 'PAHANG'], ['kor', '*Kor/Kawasan', 'Q4', 'PAHANG TENGAH'],
    ['bahagian', 'Bahagian', 'C5', 'SMJK TRIANG COMBINED CADET'], ['noDaftar', 'No. Pendaftaran', 'Q5', ''],
    ['alamat', 'Alamat', 'C6', 'SMJK TRIANG'], ['poskod', 'Poskod', 'C7', '28300'], ['bandar', 'Bandar', 'I7', 'BERA'],
    ['tel', 'No. Tel', 'C8', '-'], ['fax', 'Fax', 'H8', '-'], ['email', 'E-mel', 'P8', '-'],
    ['penguasa', 'Nama Penguasa/Pegawai', 'F9', ''], ['penguasaTel', 'No. Tel (Penguasa)', 'S9', '']
  ];
  const EXTRA_FIELDS = [
    ['kesBertugas', 'Kes dirawat: Semasa Bertugas', 'G36'], ['kesTidak', 'Kes dirawat: Semasa Tidak Bertugas', 'G37'],
    ['ambulans', 'Ambulans', 'P36'], ['wd', 'Pacuan 4 Roda (4WD)', 'P37'], ['motosikal', 'Motosikal', 'P38'], ['pentadbiran', 'Kenderaan Pentadbiran', 'P39'],
    ['bot', 'Bot', 'W36'], ['basikal', 'Basikal', 'W37'], ['lain', 'Lain-lain', 'W38']
  ];
  const STORE_KEY = 'tccd-bf1';

  const str = value => String(value == null ? '' : value).trim();
  const yearOf = value => Number(str(value).slice(0, 4));
  function genderFromIc(ic) {
    const digits = str(ic).replace(/\D/g, '');
    if (digits.length !== 12) return '';
    return Number(digits[11]) % 2 ? 'L' : 'P';
  }
  function rankOf(awards, memberId) {
    let best = 0;
    (awards || []).forEach(a => {
      if (!a || a.archived || a.memberId !== memberId || a.category !== 'Promotion') return;
      const i = RANKS.indexOf(str(a.level));
      if (i > best) best = i;
    });
    return RANKS[best];
  }
  // 2025-06-15 -> 15/6/2025 (same as the SJAM sample).
  function shortDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str(iso));
    return m ? Number(m[3]) + '/' + Number(m[2]) + '/' + m[1] : '';
  }
  const efficiencyExam = type => root.KPT && root.KPT.isEfficiencyExam ? root.KPT.isEfficiencyExam(type) : /^(BFA|EFA)\b/i.test(str(type));
  // Latest exam of that kind the member sat in the year (Pass or Fail; Absent does not count).
  function examDate(state, memberId, year, match) {
    const dates = (state.Exams || []).filter(row => !row.archived && row.memberId === memberId && yearOf(row.date) === year && row.attended && row.result !== 'Absent' && match(row.type)).map(row => str(row.date)).sort();
    return dates.length ? dates[dates.length - 1] : '';
  }
  function years(state) {
    const set = new Set([new Date().getFullYear()]);
    ((state && state.Activities) || []).forEach(a => { if (!a.archived && yearOf(a.date)) set.add(yearOf(a.date)); });
    return [...set].sort((a, b) => b - a);
  }
  // Members Active in the year (annual enrolment first, else the member's own status).
  function activeMembers(state, year) {
    return (state.Members || []).map(member => {
      const enrolment = (state.Enrolments || []).find(row => row.memberId === member.id && Number(row.year) === year);
      const inYear = !member.joined || yearOf(member.joined) <= year || !!enrolment;
      const status = enrolment ? enrolment.status : member.status;
      return inYear && status === 'Active' ? { member, form: (enrolment && enrolment.form) || member.form || '' } : null;
    }).filter(Boolean);
  }

  // saved = { header: {...}, members: { [id]: { jawatan, gender, kaum } }, years: { [year]: { status: { [id]: 'K' }, extra: {...} } } }
  function buildRows(state, year, saved) {
    const store = saved || {};
    const memo = store.members || {};
    const yr = ((store.years || {})[year]) || {};
    const summary = root.KPT && root.KPT.summary;
    const rows = activeMembers(state, year).map(({ member, form }) => {
      const keep = memo[member.id] || {};
      const adult = form === 'Adult';
      const s = summary ? summary(state, member.id, year) : { hours: null, dim: 0, inspection: false, efficient: 'Pending' };
      const status = (yr.status || {})[member.id];
      return {
        key: member.id, memberId: member.id, adult,
        name: str(member.name).toUpperCase(), sjamId: str(member.sjamId), ic: str(member.ic),
        jawatan: JAWATAN_NAMES.includes(keep.jawatan) ? keep.jawatan : (adult ? ADULT_JAWATAN : RANK_TO_JAWATAN[rankOf(state.Awards, member.id)]),
        gender: keep.gender || genderFromIc(member.ic),
        kaum: keep.kaum || RACE_TO_KAUM[member.race] || '',
        pcDate: shortDate(examDate(state, member.id, year, efficiencyExam)),
        rawatDate: shortDate(examDate(state, member.id, year, type => /home nursing|perawatan/i.test(str(type)))),
        dim: s.dim || 0,
        status: STATUSES.includes(status) ? status : (s.inspection ? 'H' : 'TH'),
        hours: s.hours == null ? null : s.hours,
        cekap: s.efficient === 'Efficient' ? 'YA' : s.efficient === 'Not efficient' ? 'TIDAK' : ''
      };
    });
    return sortRows(rows);
  }
  function sortRows(rows) {
    const id = row => /^\d+$/.test(row.sjamId) ? Number(row.sjamId) : Infinity;
    return rows.sort((a, b) => (b.adult - a.adult) || id(a) - id(b) || a.sjamId.localeCompare(b.sjamId) || a.name.localeCompare(b.name));
  }

  function tally(rows) {
    const counts = {};
    JAWATAN_NAMES.concat(['JUMLAH']).forEach(j => { counts[j] = {}; Object.keys(GROUP_COL).forEach(g => { counts[j][g] = { M: 0, C: 0, I: 0, L: 0 }; }); });
    const missing = { gender: 0, kaum: 0, sjamId: 0, ic: 0 };
    rows.forEach(row => {
      if (!row.sjamId) missing.sjamId++;
      if (!row.ic) missing.ic++;
      if (!row.gender) { missing.gender++; return; }
      if (!row.kaum) { missing.kaum++; return; }
      const g = row.gender + '-' + (row.adult ? 'Dewasa' : 'Kadet');
      [row.jawatan, 'JUMLAH'].forEach(j => { counts[j][g][row.kaum]++; });
    });
    return { counts, missing, total: rows.length };
  }

  // ---------- Excel ----------
  const escapeXml = value => String(value == null ? '' : value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  function setCell(xml, ref, value) {
    const re = new RegExp('<c r="' + ref + '"([^>]*?)(?:/>|>[\\s\\S]*?</c>)');
    const match = re.exec(xml);
    if (!match) throw new Error('BF1 template has no cell ' + ref + '.');
    const style = (/\bs="\d+"/.exec(match[1]) || [''])[0];
    const attrs = '<c r="' + ref + '"' + (style ? ' ' + style : '');
    let cell;
    if (value === '' || value == null) cell = attrs + '/>';
    else if (typeof value === 'number') cell = attrs + ' t="n"><v>' + value + '</v></c>';
    else cell = attrs + ' t="inlineStr"><is><t xml:space="preserve">' + escapeXml(value) + '</t></is></c>';
    return xml.slice(0, match.index) + cell + xml.slice(match.index + match[0].length);
  }
  const colName = n => { let s = ''; n += 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const colIndex = letters => letters.split('').reduce((t, c) => t * 26 + c.charCodeAt(0) - 64, 0) - 1;
  // Digits become a number (like the SJAM sample) unless a leading 0 would be lost.
  const numberOrText = value => /^[1-9]\d{0,13}$/.test(str(value)) || str(value) === '0' ? Number(value) : str(value);
  const blankZero = n => n ? n : '';
  function fillList(xml, rows) {
    for (let i = 0; i < PAGE2.count; i++) {
      const r = PAGE2.first + i;
      const row = rows[i];
      const v = row ? [numberOrText(row.sjamId), row.name, row.ic, row.kaum, row.pcDate || '-', row.rawatDate, row.dim, row.status, row.hours == null ? '' : row.hours, row.cekap] : ['', '', '', '', '', '', '', '', '', ''];
      ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'].forEach((col, c) => { xml = setCell(xml, col + r, v[c]); });
    }
    return xml;
  }
  async function createWorkbook(report) {
    const Zip = root.KPTFinanceWorkbook;
    const templates = root.KPTFinanceTemplates;
    if (!Zip || !templates || !templates.bf1) throw new Error('The BF1 form is not loaded. Reload the page.');
    const bin = atob(templates.bf1);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const files = await Zip.readZip(bytes);
    const dec = data => new TextDecoder().decode(data);
    const enc = text => new TextEncoder().encode(text);
    const rows = report.rows || [];
    const header = report.header || {};
    const extra = report.extra || {};
    const t = tally(rows);

    let page1 = dec(files.get('xl/worksheets/sheet1.xml'));
    page1 = setCell(page1, 'A3', 'PENYATA TAHUNAN DAN REKOD untuk tahun berakhir 31hb Disember, ' + report.year);
    HEADER_FIELDS.forEach(([key, , ref]) => { page1 = setCell(page1, ref, str(header[key]).toUpperCase() === str(header[key]) ? str(header[key]) : str(header[key])); });
    JAWATAN.concat([['JUMLAH', 33]]).forEach(([name, r]) => Object.keys(GROUP_COL).forEach(g => {
      const start = colIndex(GROUP_COL[g]);
      KAUM.forEach((k, i) => { page1 = setCell(page1, colName(start + i) + r, blankZero(t.counts[name][g][k])); });
    }));
    EXTRA_FIELDS.forEach(([key, , ref]) => { page1 = setCell(page1, ref, numberOrText(extra[key])); });
    files.set('xl/worksheets/sheet1.xml', enc(page1));

    // Page 2: 30 names a sheet; more sheets ("BF1-Pg2 (2)", ...) only when needed.
    const base = dec(files.get('xl/worksheets/sheet2.xml'));
    const pages = Math.max(1, Math.ceil(rows.length / PAGE2.count));
    files.set('xl/worksheets/sheet2.xml', enc(fillList(base, rows.slice(0, PAGE2.count))));
    let workbook = dec(files.get('xl/workbook.xml'));
    let rels = dec(files.get('xl/_rels/workbook.xml.rels'));
    let types = dec(files.get('[Content_Types].xml'));
    const names = ['BF1-Pg1', 'BF1-Pg2'];
    const tags = [];
    for (let p = 1; p < pages; p++) {
      const n = p + 2;
      files.set('xl/worksheets/sheet' + n + '.xml', enc(fillList(base, rows.slice(p * PAGE2.count, (p + 1) * PAGE2.count))));
      const id = 'rIdBf1p' + n;
      const name = 'BF1-Pg2 (' + (p + 1) + ')';
      names.push(name);
      tags.push('<sheet name="' + name + '" sheetId="' + (10 + n) + '" state="visible" r:id="' + id + '"/>');
      rels = rels.replace('</Relationships>', '<Relationship Id="' + id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + n + '.xml"/></Relationships>');
      types = types.replace('</Types>', '<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
    }
    workbook = workbook.replace('</sheets>', tags.join('') + '</sheets>');
    files.set('xl/workbook.xml', enc(workbook));
    files.set('xl/_rels/workbook.xml.rels', enc(rels));
    files.set('[Content_Types].xml', enc(types));
    files.set('docProps/app.xml', enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Microsoft Excel</Application><HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant><vt:variant><vt:i4>' + names.length + '</vt:i4></vt:variant></vt:vector></HeadingPairs><TitlesOfParts><vt:vector size="' + names.length + '" baseType="lpstr">' + names.map(n => '<vt:lpstr>' + n + '</vt:lpstr>').join('') + '</vt:vector></TitlesOfParts></Properties>'));
    return Zip.writeZip(files);
  }
  const fileName = report => 'BF1 Penyata Tahunan ' + report.year + '.xlsx';

  // ---------- UI ----------
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function loadSaved() {
    try { const v = JSON.parse(root.localStorage.getItem(STORE_KEY)); return v && typeof v === 'object' ? v : {}; } catch (error) { return {}; }
  }
  function storeSaved(value) { try { root.localStorage.setItem(STORE_KEY, JSON.stringify(value)); } catch (error) { /* storage unavailable */ } }
  const options = (list, value, labels, empty) => (empty ? '<option value=""' + (value ? '' : ' selected') + '>' + escape(empty) + '</option>' : '') + list.map(v => '<option value="' + escape(v) + '"' + (v === value ? ' selected' : '') + '>' + escape(labels ? labels[v] || v : v) + '</option>').join('');
  function defaultHeader(state) {
    const h = {};
    HEADER_FIELDS.forEach(([key, , , value]) => { h[key] = value; });
    const adult = (state.Members || []).find(m => m.form === 'Adult' && m.status === 'Active');
    if (adult) h.penguasa = str(adult.name).toUpperCase();
    return h;
  }

  function render(host, ctx) {
    if (!ctx || !(ctx.owner || ctx.admin)) { host.innerHTML = '<div class="card"><p>Owner or Admin only.</p></div>'; return; }
    const state = ctx.state || {};
    const yearList = years(state);
    let saved = loadSaved();
    let year = yearList.includes(Number(saved.lastYear)) ? Number(saved.lastYear) : yearList[0];
    let message = '';
    let isError = false;
    let busy = false;
    let rows = [];
    let filter = 'all';
    let search = '';
    const yearStore = () => { saved.years = saved.years || {}; saved.years[year] = saved.years[year] || {}; return saved.years[year]; };
    const header = () => Object.assign(defaultHeader(state), saved.header || {});
    const report = () => ({ year, header: header(), extra: yearStore().extra || {}, rows });
    const refresh = () => { rows = buildRows(state, year, saved); };
    const n = value => value ? String(value) : '';

    function summaryHtml(t) {
      const groups = [['L-Dewasa', 'Dewasa'], ['L-Kadet', 'Kadet'], ['P-Dewasa', 'Dewasa'], ['P-Kadet', 'Kadet']];
      const head = '<tr><th rowspan="2">Keanggotaan</th><th colspan="8">AMBULANS (lelaki)</th><th colspan="8">PERAWATAN (perempuan)</th></tr><tr>' + groups.map(([, l]) => '<th colspan="4">' + l + '</th>').join('') + '</tr><tr><th></th>' + groups.map(() => KAUM.map(k => '<th>' + k + '</th>').join('')).join('') + '</tr>';
      const used = JAWATAN_NAMES.filter(j => groups.some(([g]) => KAUM.some(k => t.counts[j][g][k])));
      const body = used.concat(['JUMLAH']).map(j => '<tr' + (j === 'JUMLAH' ? ' class="bf18-total"' : '') + '><th>' + escape(j) + '</th>' + groups.map(([g]) => KAUM.map(k => '<td>' + n(t.counts[j][g][k]) + '</td>').join('')).join('') + '</tr>').join('');
      return '<div class="card"><h3 style="margin-top:0">Keanggotaan (page 1)</h3><p class="hint">Counted from the name list below. Only rows with people are shown here; the Excel has every row.</p><div class="table-wrap"><table class="bf18-table">' + head + body + '</table></div></div>';
    }
    function warnHtml(t) {
      const lines = [];
      if (t.missing.gender) lines.push(t.missing.gender + ' person(s) have no L/P (no IC in the system). Pick L or P below, or they are not counted on page 1.');
      if (t.missing.kaum) lines.push(t.missing.kaum + ' person(s) have no Kaum. Pick one below, or they are not counted on page 1.');
      if (t.missing.sjamId) lines.push(t.missing.sjamId + ' person(s) have no SJAM ID. Add it in Members, or the box stays empty.');
      if (t.missing.ic) lines.push(t.missing.ic + ' person(s) have no IC. Add it in Members, or the box stays empty.');
      return lines.length ? '<div class="bf18-warn">' + lines.map(line => '<p class="error" style="margin:4px 0">' + escape(line) + '</p>').join('') + '</div>' : '';
    }
    function rowHtml(row, i) {
      const k = escape(row.key);
      const facts = ['DIM ' + row.dim, 'Duty ' + (row.hours == null ? '—' : row.hours + 'h'), 'BFA/EFA ' + (row.pcDate || '-'), row.rawatDate ? 'Home Nursing ' + row.rawatDate : '', 'Cekap ' + (row.cekap || '—')].filter(Boolean).join(' · ');
      return '<div class="bf1-row' + (row.cekap === 'YA' ? '' : ' bf18-away') + '" data-row="' + k + '">' +
        '<span class="bf18-no">' + (i + 1) + '</span>' +
        '<div class="bf18-name"><strong>' + escape(row.name) + '</strong><small class="muted">' + (row.sjamId ? 'SJAM ' + escape(row.sjamId) : 'No SJAM ID') + '</small><small class="muted">' + escape(facts) + '</small></div>' +
        '<label class="bf18-f bf1-jawatan"><span>Keanggotaan</span><select data-f="jawatan">' + options(JAWATAN_NAMES, row.jawatan) + '</select></label>' +
        '<label class="bf18-f bf18-gender"><span>L/P</span><select data-f="gender">' + options(['L', 'P'], row.gender, null, '—') + '</select></label>' +
        '<label class="bf18-f bf18-kaum-f"><span>Kaum</span><select data-f="kaum">' + options(KAUM, row.kaum, KAUM_LABEL, '—') + '</select></label>' +
        '<div class="bf18-status" role="group" aria-label="Perbarisan H / TH / K">' + STATUSES.map(s => '<button type="button" class="chip' + (row.status === s ? ' active' : '') + '" aria-pressed="' + (row.status === s) + '" data-status="' + s + '">' + s + '</button>').join('') + '</div></div>';
    }
    const visible = row => (filter === 'all' || (filter === 'YA' && row.cekap === 'YA') || (filter === 'TIDAK' && row.cekap !== 'YA') || (filter === 'fix' && (!row.gender || !row.kaum || !row.sjamId || !row.ic))) && (!search || row.name.includes(search.toUpperCase()) || row.sjamId.includes(search));
    function filterHtml() {
      const count = key => rows.filter(row => { const f = filter; filter = key; const s = search; search = ''; const v = visible(row); filter = f; search = s; return v; }).length;
      const chip = (key, label) => '<button type="button" class="chip' + (filter === key ? ' active' : '') + '" aria-pressed="' + (filter === key) + '" data-filter="' + key + '">' + label + ' (' + count(key) + ')</button>';
      return '<div class="bf18-filter"><div class="chip-row" role="group" aria-label="Show">' + chip('all', 'All') + chip('YA', 'Cekap YA') + chip('TIDAK', 'Not YA') + chip('fix', 'Missing info') + '</div>' +
        '<label class="field bf18-search"><span>Find a name</span><input type="search" data-search value="' + escape(search) + '" placeholder="Name or SJAM ID"></label></div>';
    }
    function listHtml() {
      const shown = rows.map((row, i) => visible(row) ? rowHtml(row, i) : '').join('');
      return shown || '<p class="muted">Nobody here.</p>';
    }
    let drawing = false;
    function draw() {
      if (drawing) return;
      drawing = true;
      try { drawNow(); } finally { drawing = false; }
    }
    function drawNow() {
      refresh();
      const t = tally(rows);
      const h = header();
      const ex = yearStore().extra || {};
      const pages = Math.max(1, Math.ceil(rows.length / PAGE2.count));
      host.innerHTML = '<div class="letter-tool bf18-tool">' +
        '<div class="card"><div class="bf18-top"><label class="field"><span>Tahun (year ending 31 Disember)</span><select data-year>' + yearList.map(y => '<option value="' + y + '"' + (y === year ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></label></div>' +
        '<details class="bf1-header"><summary>Division details (page 1 top)</summary><p class="hint">Typed once; remembered on this computer.</p><div class="bf1-grid">' +
        HEADER_FIELDS.map(([key, label]) => '<label class="field"><span>' + escape(label) + '</span><input type="text" data-h="' + key + '" value="' + escape(h[key]) + '"></label>').join('') + '</div></details></div>' +
        summaryHtml(t) +
        '<div class="card"><div class="section-heading" style="margin-top:0"><h3 style="margin:0">Name list (' + rows.length + ')</h3></div>' +
        '<p class="hint">Everyone Active in ' + year + '. Exam dates, DIM, Duty hours and Cekap come from the system. Perbarisan: H = came to an Inspection activity, TH = did not; press K for anyone excused. Keanggotaan, L/P and Kaum can be changed; the change is remembered on this computer.</p>' +
        warnHtml(t) + filterHtml() + '<div class="bf18-list">' + listHtml() + '</div></div>' +
        '<div class="card"><h3 style="margin-top:0">Kes dirawat and Pengangkutan (page 1)</h3><p class="hint">The system does not keep these. Type the numbers, or leave empty.</p><div class="bf1-grid">' +
        EXTRA_FIELDS.map(([key, label]) => '<label class="field"><span>' + escape(label) + '</span><input type="text" data-x="' + key + '" value="' + escape(ex[key] == null ? '' : ex[key]) + '"></label>').join('') + '</div>' +
        '<div class="toolbar"><button type="button" class="button primary" data-download' + (busy ? ' disabled' : '') + '>Download BF1 Excel</button></div>' +
        '<p class="hint">' + rows.length + ' names on ' + pages + ' list page' + (pages > 1 ? 's' : '') + ' (30 a page). Tandatangan and Pengesahan are left empty for signing.</p>' +
        '<p data-msg class="' + (isError ? 'error' : 'hint') + '" role="status"' + (message ? '' : ' hidden') + '>' + escape(message) + '</p></div></div>';
    }
    const save = () => storeSaved(saved);
    const rowByKey = key => rows.find(r => r.key === key);

    host.addEventListener('change', event => {
      const el = event.target;
      if (el.matches('[data-year]')) { year = Number(el.value); saved.lastYear = year; save(); message = ''; draw(); return; }
      if (el.dataset.h) { saved.header = Object.assign({}, saved.header, { [el.dataset.h]: el.value.trim() }); save(); return; }
      if (el.dataset.x) { const s = yearStore(); s.extra = Object.assign({}, s.extra, { [el.dataset.x]: el.value.trim() }); save(); return; }
      const line = el.closest('[data-row]');
      if (!line || !el.dataset.f) return;
      const row = rowByKey(line.dataset.row);
      if (!row) return;
      saved.members = saved.members || {};
      saved.members[row.memberId] = Object.assign({}, saved.members[row.memberId], { [el.dataset.f]: el.value });
      save(); draw();
    });
    host.addEventListener('input', event => {
      if (!event.target.matches('[data-search]')) return;
      search = event.target.value.trim();
      const el = host.querySelector('.bf18-list');
      if (el) el.innerHTML = listHtml();
    });
    host.addEventListener('click', async event => {
      const el = event.target.closest('button');
      if (!el || !host.contains(el)) return;
      const line = el.closest('[data-row]');
      if (el.dataset.status && line) {
        const row = rowByKey(line.dataset.row);
        if (!row) return;
        const s = yearStore(); s.status = s.status || {}; s.status[row.memberId] = el.dataset.status;
        save(); draw();
      } else if (el.dataset.filter) {
        filter = el.dataset.filter; draw();
      } else if (el.hasAttribute('data-download')) {
        busy = true; message = 'Making the Excel…'; isError = false; draw();
        try {
          const r = report();
          const bytes = await createWorkbook(r);
          const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = fileName(r);
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          message = 'Downloaded ' + fileName(r) + '.';
        } catch (error) { message = error.message || String(error); isError = true; }
        busy = false; draw();
      }
    });
    draw();
  }

  root.KPTBf1 = { JAWATAN, JAWATAN_NAMES, HEADER_FIELDS, EXTRA_FIELDS, shortDate, genderFromIc, years, activeMembers, buildRows, tally, createWorkbook, fileName, defaultHeader, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KPTBf1;
})(typeof globalThis !== 'undefined' ? globalThis : this);
