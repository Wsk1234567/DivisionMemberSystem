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
  // Owner 2026-12-21: SJAM forms show only the number, e.g. PH11-012345 -> 012345.
  const sjamNumber = value => str(value).replace(/^[A-Za-z]{1,4}\s*\d{0,4}\s*[-\/]\s*/, '');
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
  // Latest PASSED exam of that kind in the year (Owner 2026-12-21: Fail gets no date).
  function examDate(state, memberId, year, match) {
    const dates = (state.Exams || []).filter(row => !row.archived && row.memberId === memberId && yearOf(row.date) === year && row.result === 'Pass' && match(row.type)).map(row => str(row.date)).sort();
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
        name: str(member.name).toUpperCase(), sjamId: sjamNumber(member.sjamId), ic: str(member.ic),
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
      [counts[row.jawatan] ? row.jawatan : 'Ahli', 'JUMLAH'].forEach(j => { if (counts[j][g] && counts[j][g][row.kaum] != null) counts[j][g][row.kaum]++; });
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
  // Owner 2026-12-21: the page starts empty. "Transfer" copies that year's system data into a
  // BF1 draft (kept in this browser); every box of the draft can then be checked and changed.
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function loadSaved() {
    try { const v = JSON.parse(root.localStorage.getItem(STORE_KEY)); return v && typeof v === 'object' ? v : {}; } catch (error) { return {}; }
  }
  function storeSaved(value) { try { root.localStorage.setItem(STORE_KEY, JSON.stringify(value)); } catch (error) { /* storage unavailable */ } }
  const options = (list, value, labels, empty) => (empty != null ? '<option value=""' + (value ? '' : ' selected') + '>' + escape(empty) + '</option>' : '') + list.map(v => '<option value="' + escape(v) + '"' + (v === value ? ' selected' : '') + '>' + escape(labels ? labels[v] || v : v) + '</option>').join('');
  function defaultHeader(state) {
    const h = {};
    HEADER_FIELDS.forEach(([key, , , value]) => { h[key] = value; });
    const adult = (state.Members || []).find(m => m.form === 'Adult' && m.status === 'Active');
    if (adult) h.penguasa = str(adult.name).toUpperCase();
    return h;
  }
  // A transferred draft row: plain values only, so every box can be edited.
  const ROW_KEYS = ['memberId', 'adult', 'name', 'sjamId', 'ic', 'jawatan', 'gender', 'kaum', 'pcDate', 'rawatDate', 'dim', 'status', 'hours', 'cekap'];
  const toDraft = row => { const d = { key: row.key }; ROW_KEYS.forEach(k => { d[k] = row[k]; }); return d; };
  const needsCheck = row => !row.gender || !row.kaum || !row.sjamId || !row.ic || !row.name;
  const stamp = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ', ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

  function render(host, ctx) {
    if (!ctx || !(ctx.owner || ctx.admin)) { host.innerHTML = '<div class="card"><p>Owner or Admin only.</p></div>'; return; }
    const L = (en, zh) => (ctx.lang ? ctx.lang(en, zh) : en);
    const state = ctx.state || {};
    const avatar = seed => root.TCCD_BRAND && root.TCCD_BRAND.avatarFor ? '<img class="bf1-ava" src="' + root.TCCD_BRAND.avatarFor(seed) + '" alt="">' : '<span class="bf1-ava"></span>';
    const yearList = years(state);
    let saved = loadSaved();
    let year = yearList.includes(Number(saved.lastYear)) ? Number(saved.lastYear) : yearList[0];
    let tab = 'list';
    let filter = 'all';
    let search = '';
    let open = '';
    let message = '';
    let isError = false;
    let busy = false;
    const yearStore = () => { saved.years = saved.years || {}; saved.years[year] = saved.years[year] || {}; return saved.years[year]; };
    const draft = () => yearStore().draft || null;
    const save = () => storeSaved(saved);
    const header = () => Object.assign(defaultHeader(state), saved.header || {});

    function transfer() {
      const rows = buildRows(state, year, {}).map(toDraft);
      const old = draft();
      yearStore().draft = { takenAt: new Date().toISOString(), rows, extra: old ? old.extra || {} : {}, added: 0 };
      save();
    }
    function heroHtml(d) {
      const ya = d.rows.filter(r => r.cekap === 'YA').length;
      const fix = d.rows.filter(needsCheck).length;
      const tile = (key, num, label, tone) => '<button type="button" class="bf1-stat ' + tone + (filter === key && tab === 'list' ? ' on' : '') + '" data-filter="' + key + '"><strong>' + num + '</strong><span>' + escape(label) + '</span></button>';
      return '<section class="bf1-hero"><div class="bf1-hero-top"><div><small>SJAM-OPS-01-BF1</small><h2>BF1 · ' + year + '</h2><p>' + escape(L('Transferred ', 'Transfer 于 ')) + escape(stamp(d.takenAt)) + '</p></div>' +
        '<div class="bf1-hero-actions"><button type="button" class="bf1-btn gold" data-download' + (busy ? ' disabled' : '') + '>⬇ ' + escape(L('Download Excel', '下载 Excel')) + '</button>' +
        '<button type="button" class="bf1-btn ghost" data-transfer>↻ ' + escape(L('Transfer again', '重新 Transfer')) + '</button></div></div>' +
        '<div class="bf1-stats">' + tile('all', d.rows.length, L('names', '人'), 'blue') + tile('YA', ya, 'Cekap YA', 'green') + tile('fix', fix, L('to check', '要检查'), fix ? 'amber' : 'grey') + '</div>' +
        (message ? '<p class="bf1-msg' + (isError ? ' err' : '') + '" role="status">' + escape(message) + '</p>' : '') + '</section>';
    }
    function tabsHtml() {
      const t = (key, label) => '<button type="button" class="chip' + (tab === key ? ' active' : '') + '" data-tab="' + key + '">' + label + '</button>';
      return '<div class="chip-row bf1-tabs">' + t('list', '👥 ' + L('Name list', '名单')) + t('page1', '📊 ' + L('Page 1 counts', '第 1 页人数')) + t('more', '🚑 ' + L('Cases & transport', 'Kes & Pengangkutan')) + t('division', '🏫 ' + L('Division', 'Division 资料')) + '</div>';
    }
    const pillCekap = v => '<span class="bf1-tag ' + (v === 'YA' ? 'ok' : v === 'TIDAK' ? 'no' : 'na') + '">' + (v || '—') + '</span>';
    function cardHtml(row, i) {
      const k = escape(row.key);
      const isOpen = open === row.key;
      const sub = [row.sjamId ? 'SJAM ' + row.sjamId : L('no SJAM ID', '没有 SJAM ID'), row.jawatan, (row.gender === 'L' ? 'Ambulans' : row.gender === 'P' ? 'Perawatan' : '?') + (row.adult ? ' · Dewasa' : '')].map(escape).join(' · ');
      const head = '<button type="button" class="bf1-card-head" data-open="' + k + '" aria-expanded="' + isOpen + '"><span class="bf1-no">' + (i + 1) + '</span>' + avatar(row.memberId || row.key) +
        '<span class="bf1-who"><strong>' + escape(row.name || L('(new person)', '（新的人）')) + (needsCheck(row) ? ' <em class="bf1-dot" title="check">!</em>' : '') + '</strong><small>' + sub + '</small></span>' +
        '<span class="bf1-tags"><span class="bf1-tag">DIM ' + escape(row.dim) + '</span><span class="bf1-tag">' + (row.hours == null || row.hours === '' ? '—' : escape(row.hours)) + 'h</span><span class="bf1-tag ' + (row.status === 'H' ? 'ok' : row.status === 'K' ? 'na' : 'no') + '">' + escape(row.status) + '</span>' + pillCekap(row.cekap) + '</span></button>';
      if (!isOpen) return '<article class="bf1-card" data-row="' + k + '">' + head + '</article>';
      const f = (field, label, control) => '<label class="bf1-f"><span>' + escape(label) + '</span>' + control + '</label>';
      const input = (field, type) => '<input type="' + (type || 'text') + '" data-f="' + field + '" value="' + escape(row[field] == null ? '' : row[field]) + '">';
      const sel = (field, list, labels, empty) => '<select data-f="' + field + '">' + options(list, row[field], labels, empty) + '</select>';
      const chips = (field, list) => '<div class="bf1-seg">' + list.map(v => '<button type="button" class="chip' + (str(row[field]) === v ? ' active' : '') + '" data-set="' + field + '" data-v="' + v + '">' + (v || '—') + '</button>').join('') + '</div>';
      return '<article class="bf1-card open" data-row="' + k + '">' + head + '<div class="bf1-edit">' +
        f('name', L('Name', '名字'), input('name')) + f('sjamId', 'SJAM ID', input('sjamId')) + f('ic', 'IC', input('ic')) +
        f('jawatan', 'Keanggotaan', sel('jawatan', JAWATAN_NAMES)) + f('adult', 'Dewasa / Kadet', '<select data-f="adult"><option value="0"' + (row.adult ? '' : ' selected') + '>Kadet</option><option value="1"' + (row.adult ? ' selected' : '') + '>Dewasa</option></select>') +
        f('gender', 'L / P', chips('gender', ['L', 'P'])) + f('kaum', 'Kaum', sel('kaum', KAUM, KAUM_LABEL, '—')) +
        f('pcDate', L('First aid exam (BFA/EFA)', '急救考试 BFA/EFA'), input('pcDate')) + f('rawatDate', L('Perawatan exam', 'Perawatan 考试'), input('rawatDate')) +
        f('dim', 'DIM', input('dim', 'number')) + f('hours', L('Duty hours', 'Duty 时数'), input('hours', 'number')) +
        f('status', 'Perbarisan', chips('status', STATUSES)) + f('cekap', 'Cekap', chips('cekap', ['YA', 'TIDAK', ''])) +
        '<div class="bf1-edit-foot"><button type="button" class="button small danger" data-remove="' + k + '">' + escape(L('Remove from BF1', '从 BF1 拿掉')) + '</button><button type="button" class="button small" data-open="' + k + '">' + escape(L('Done', '好了')) + '</button></div></div></article>';
    }
    const visible = row => (filter === 'all' || (filter === 'YA' && row.cekap === 'YA') || (filter === 'fix' && needsCheck(row))) && (!search || str(row.name).includes(search.toUpperCase()) || str(row.sjamId).includes(search));
    function listHtml(d) {
      const cards = d.rows.map((row, i) => visible(row) ? cardHtml(row, i) : '').join('');
      return '<div class="bf1-toolbar"><input type="search" class="bf1-search" data-search placeholder="🔍 ' + escape(L('Name or SJAM ID', '名字或 SJAM ID')) + '" value="' + escape(search) + '"><button type="button" class="bf1-btn ghost dark" data-add>＋ ' + escape(L('Add person', '加人')) + '</button></div>' +
        '<div class="bf1-list">' + (cards || '<p class="bf1-none">🦫 ' + escape(L('Nobody here.', '这里没有人。')) + '</p>') + '</div>';
    }
    function page1Html(d) {
      const t = tally(d.rows);
      const groups = [['L-Dewasa', 'Dewasa'], ['L-Kadet', 'Kadet'], ['P-Dewasa', 'Dewasa'], ['P-Kadet', 'Kadet']];
      const n = v => v ? String(v) : '';
      const head = '<tr><th rowspan="2"></th><th colspan="8">AMBULANS</th><th colspan="8">PERAWATAN</th></tr><tr>' + groups.map(([, l]) => '<th colspan="4">' + l + '</th>').join('') + '</tr><tr><th></th>' + groups.map(() => KAUM.map(k => '<th>' + k + '</th>').join('')).join('') + '</tr>';
      const used = JAWATAN_NAMES.filter(j => groups.some(([g]) => KAUM.some(k => t.counts[j][g][k])));
      const body = used.concat(['JUMLAH']).map(j => '<tr' + (j === 'JUMLAH' ? ' class="bf18-total"' : '') + '><th>' + escape(j) + '</th>' + groups.map(([g]) => KAUM.map(k => '<td>' + n(t.counts[j][g][k]) + '</td>').join('')).join('') + '</tr>').join('');
      return '<div class="card bf1-pane"><p class="bf1-hint">' + escape(L('Counted from the name list. Ambulans = L, Perawatan = P.', '从名单自动数。Ambulans = L，Perawatan = P。')) + '</p><div class="table-wrap"><table class="bf18-table">' + head + body + '</table></div></div>';
    }
    function fieldsHtml(list, values, attr) {
      return '<div class="bf1-grid">' + list.map(([key, label]) => '<label class="bf1-f"><span>' + escape(label) + '</span><input type="text" ' + attr + '="' + key + '" value="' + escape(values[key] == null ? '' : values[key]) + '"></label>').join('') + '</div>';
    }
    function drawNow() {
      const d = draft();
      const yearPick = '<label class="bf1-year"><span>' + escape(L('Year', '年份')) + '</span><select data-year>' + yearList.map(y => '<option value="' + y + '"' + (y === year ? ' selected' : '') + '>' + y + '</option>').join('') + '</select></label>';
      if (!d) {
        host.innerHTML = '<div class="bf1-tool">' + yearPick + '<section class="bf1-empty">' + '<svg class="bf1-doc" viewBox="0 0 96 112" aria-hidden="true"><path d="M14 4h48l26 26v72a6 6 0 0 1-6 6H14a6 6 0 0 1-6-6V10a6 6 0 0 1 6-6z" fill="#fff" stroke="#18243d" stroke-width="5" stroke-linejoin="round"/><path d="M62 4v20a6 6 0 0 0 6 6h20" fill="#e6eef9" stroke="#18243d" stroke-width="5" stroke-linejoin="round"/><rect x="20" y="48" width="56" height="30" rx="8" fill="#f6aa16"/><text x="48" y="70" text-anchor="middle" font-family="Segoe UI,system-ui,sans-serif" font-size="20" font-weight="800" fill="#18243d">BF1</text><path d="M22 90h52M22 98h34" stroke="#c9d3e3" stroke-width="5" stroke-linecap="round"/></svg>' +
          '<h2>BF1 · ' + year + '</h2><p>' + escape(L('Nothing here yet. Bring in this year\'s records, then check them.', '还没有资料。先把今年的资料 Transfer 进来，再检查。')) + '</p>' +
          '<button type="button" class="bf1-btn gold big" data-transfer>✨ ' + escape(L('Transfer ' + year + ' data', 'Transfer ' + year + ' 的资料')) + '</button>' +
          '<ol class="bf1-steps"><li><b>1</b>' + escape(L('Transfer', 'Transfer')) + '</li><li><b>2</b>' + escape(L('Check & change', '检查、修改')) + '</li><li><b>3</b>' + escape(L('Download Excel', '下载 Excel')) + '</li></ol></section></div>';
        return;
      }
      let pane = '';
      if (tab === 'list') pane = listHtml(d);
      else if (tab === 'page1') pane = page1Html(d);
      else if (tab === 'more') pane = '<div class="card bf1-pane"><p class="bf1-hint">' + escape(L('Not kept in the system. Leave empty if none.', '系统没有这些，没有就留空。')) + '</p>' + fieldsHtml(EXTRA_FIELDS, d.extra || {}, 'data-x') + '</div>';
      else pane = '<div class="card bf1-pane"><p class="bf1-hint">' + escape(L('Top of page 1. Same every year; remembered here.', '第 1 页最上面。每年一样，会记住。')) + '</p>' + fieldsHtml(HEADER_FIELDS, header(), 'data-h') + '</div>';
      host.innerHTML = '<div class="bf1-tool">' + yearPick + heroHtml(d) + tabsHtml() + pane + '</div>';
    }
    let drawing = false;
    function draw() { if (drawing) return; drawing = true; try { drawNow(); } finally { drawing = false; } }
    const rowByKey = key => (draft() ? draft().rows.find(r => r.key === key) : null);
    function setRow(row, field, value) {
      if (field === 'adult') row.adult = value === '1';
      else if (field === 'dim') row.dim = value === '' ? 0 : Math.max(0, Math.floor(Number(value) || 0));
      else if (field === 'hours') row.hours = value === '' ? null : Math.max(0, Number(value) || 0);
      else if (field === 'name') row.name = value.toUpperCase();
      else row[field] = value;
    }

    host.addEventListener('change', event => {
      const el = event.target;
      if (el.matches('[data-year]')) { year = Number(el.value); saved.lastYear = year; open = ''; message = ''; save(); draw(); return; }
      if (el.dataset.h) { saved.header = Object.assign({}, saved.header, { [el.dataset.h]: el.value.trim() }); save(); return; }
      if (el.dataset.x) { const d = draft(); d.extra = Object.assign({}, d.extra, { [el.dataset.x]: el.value.trim() }); save(); return; }
      const line = el.closest('[data-row]');
      const row = line && rowByKey(line.dataset.row);
      if (!row || !el.dataset.f) return;
      setRow(row, el.dataset.f, el.value.trim()); save(); draw();
    });
    host.addEventListener('input', event => {
      if (!event.target.matches('[data-search]')) return;
      search = event.target.value.trim();
      const d = draft();
      const list = host.querySelector('.bf1-list');
      if (d && list) list.innerHTML = d.rows.map((row, i) => visible(row) ? cardHtml(row, i) : '').join('') || '<p class="bf1-none">🦫</p>';
    });
    host.addEventListener('click', async event => {
      const el = event.target.closest('button');
      if (!el || !host.contains(el)) return;
      const d = draft();
      if (el.hasAttribute('data-transfer')) {
        if (d && !root.confirm(L('Transfer again? Your changes in this BF1 will be replaced by the system data.', '重新 Transfer？你在这份 BF1 的修改会被系统资料盖过。'))) return;
        transfer(); tab = 'list'; filter = 'all'; open = ''; message = L('Transferred. Check the list, then download.', 'Transfer 好了。检查名单，再下载。'); isError = false; draw(); return;
      }
      if (el.dataset.tab) { tab = el.dataset.tab; draw(); return; }
      if (el.dataset.filter) { tab = 'list'; filter = el.dataset.filter; draw(); return; }
      if (el.dataset.open != null) { open = open === el.dataset.open ? '' : el.dataset.open; draw(); return; }
      const line = el.closest('[data-row]');
      if (el.dataset.set && line) {
        const row = rowByKey(line.dataset.row);
        if (row) { setRow(row, el.dataset.set, el.dataset.v); save(); draw(); }
        return;
      }
      if (el.dataset.remove != null && d) {
        if (!root.confirm(L('Remove this person from BF1? (Members is not changed.)', '从 BF1 拿掉这个人？（Members 不会改）'))) return;
        d.rows = d.rows.filter(r => r.key !== el.dataset.remove); open = ''; save(); draw(); return;
      }
      if (el.hasAttribute('data-add') && d) {
        d.added = (d.added || 0) + 1;
        const key = 'added-' + d.added;
        d.rows.push({ key, memberId: '', adult: false, name: '', sjamId: '', ic: '', jawatan: 'Ahli', gender: '', kaum: '', pcDate: '', rawatDate: '', dim: 0, status: 'TH', hours: null, cekap: '' });
        filter = 'all'; search = ''; open = key; save(); draw(); return;
      }
      if (el.hasAttribute('data-download') && d) {
        busy = true; message = L('Making the Excel…', '正在做 Excel…'); isError = false; draw();
        try {
          const r = { year, header: header(), extra: d.extra || {}, rows: d.rows };
          const bytes = await createWorkbook(r);
          const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = fileName(r);
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          message = '🎉 ' + L('Downloaded ', '已下载 ') + fileName(r);
        } catch (error) { message = error.message || String(error); isError = true; }
        busy = false; draw();
      }
    });
    draw();
  }

  root.KPTBf1 = { JAWATAN, JAWATAN_NAMES, HEADER_FIELDS, EXTRA_FIELDS, shortDate, genderFromIc, years, activeMembers, buildRows, tally, createWorkbook, fileName, defaultHeader, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KPTBf1;
})(typeof globalThis !== 'undefined' ? globalThis : this);
