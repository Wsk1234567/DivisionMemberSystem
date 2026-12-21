(function (root) {
  'use strict';
  // BF18 (SJAM-OPS-05-BF18) annual Inspection report — Admin tool (Owner 2026-12-20).
  // Pick the Inspection activity: the name list comes from that activity's roster,
  // H = attended the Inspection, TH = did not, K (Dikecuali) is set by hand.
  // Kedatangan and Pecahan Kaum are counted from the list. The Excel is the SJAM
  // form itself (templates/BF18 Blank.xlsx) with the cells filled in; extra list
  // pages ("BF18 (Pg2)") are added only when page 1's list is full.
  // Hand edits (Pangkat, Keahlian, Jantina, Kaum, H/TH/K, extra people) stay in this browser.

  const DIVISION = { perbarisan: 'SMJK TRIANG CAMPURAN KADET', kawasan: 'PAHANG TENGAH', negeri: 'PAHANG', tempat: 'SMJK TRIANG' };
  const CATEGORIES = ['Yang Dipertua', 'Pegawai', 'Ahli Dewasa', 'Ahli Kadet', 'St. John Muda'];
  const STATUSES = ['H', 'TH', 'K'];
  const KAUM = ['M', 'C', 'I', 'L'];
  const KAUM_LABEL = { M: 'Melayu', C: 'Cina', I: 'India', L: 'Lain-lain' };
  const RACE_TO_KAUM = { Melayu: 'M', Cina: 'C', India: 'I', Other: 'L' };
  const RANKS = ['Cadet', 'Lance Corporal', 'Corporal', 'Sergeant', 'Cadet Leader'];
  // Owner 2026-12-20: full rank names; plain Cadet (and anything else) stays blank.
  const PANGKAT = ['Lance Corporal', 'Corporal', 'Sergeant', 'Cadet Leader', 'Junior Divisional Officer', 'Divisional Officer'];
  const BULAN = ['JANUARI', 'FEBRUARI', 'MAC', 'APRIL', 'MEI', 'JUN', 'JULAI', 'OGOS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DISEMBER'];
  const PAGE1_ROWS = { first: 55, count: 20 };   // list page of "BF18 (Pg1 & Last)": 20 lines x 2 columns
  const PAGE2_ROWS = { first: 9, count: 30 };    // each "BF18 (Pg2)": 30 lines x 2 columns
  const LEFT = ['A', 'E', 'I', 'Y', 'AB'];
  const RIGHT = ['AG', 'AK', 'AO', 'BE', 'BH'];
  const STORE_KEY = 'tccd-bf18';

  const str = value => String(value == null ? '' : value).trim();
  // Owner 2026-12-21: SJAM forms show only the number, e.g. PH11-012345 -> 012345.
  const sjamNumber = value => str(value).replace(/^[A-Za-z]{1,4}\s*\d{0,4}\s*[-\/]\s*/, '');
  const isoDate = value => /^\d{4}-\d{2}-\d{2}/.test(str(value)) ? str(value).slice(0, 10) : '';

  function malayDate(iso) {
    const d = isoDate(iso);
    if (!d) return '';
    const [y, m, day] = d.split('-').map(Number);
    return day + ' ' + BULAN[m - 1] + ' ' + y;
  }
  // Malaysian NRIC: last digit odd = lelaki, even = perempuan.
  function genderFromIc(ic) {
    const digits = str(ic).replace(/\D/g, '');
    if (digits.length !== 12) return '';
    return Number(digits[11]) % 2 ? 'L' : 'P';
  }
  // Highest Promotion award -> rank; none -> Cadet.
  function rankOf(awards, memberId) {
    let best = 0;
    (awards || []).forEach(a => {
      if (!a || a.archived || a.memberId !== memberId || a.category !== 'Promotion') return;
      const i = RANKS.indexOf(str(a.level));
      if (i > best) best = i;
    });
    return RANKS[best];
  }
  function inspections(state) {
    return ((state && state.Activities) || []).filter(a => !a.archived && (a.tags || []).includes('Inspection'))
      .sort((a, b) => str(b.date).localeCompare(str(a.date)) || str(a.name).localeCompare(str(b.name)));
  }
  // Same roster as the Activities attendance page: members Active in the activity's year,
  // plus anyone who already has an attendance line for it.
  function rosterMembers(state, activity) {
    const year = Number(str(activity.date).slice(0, 4));
    const recorded = (state.Attendance || []).filter(row => row.activityId === activity.id);
    return (state.Members || []).filter(member => {
      const enrolment = (state.Enrolments || []).find(row => row.memberId === member.id && row.year === year);
      const inYear = !member.joined || Number(str(member.joined).slice(0, 4)) <= year || !!enrolment;
      return (inYear && (enrolment ? enrolment.status : member.status) === 'Active') || recorded.some(row => row.memberId === member.id);
    }).map(member => {
      const enrolment = (state.Enrolments || []).find(row => row.memberId === member.id && row.year === year);
      return { member, form: (enrolment && enrolment.form) || member.form || '' };
    });
  }

  // saved = { members: { [memberId]: { pangkat, category, gender, kaum } },  (kept across years)
  //           activities: { [activityId]: { status: { [memberId]: 'K' }, extra: [...], tempat, exempt } } }
  function buildRows(state, activity, saved) {
    const store = saved || {};
    const memo = store.members || {};
    const act = ((store.activities || {})[activity.id]) || {};
    const present = new Set((state.Attendance || []).filter(row => row.activityId === activity.id && row.present).map(row => row.memberId));
    const rows = rosterMembers(state, activity).map(({ member, form }) => {
      const keep = memo[member.id] || {};
      const adult = form === 'Adult';
      const rank = adult ? '' : rankOf(state.Awards, member.id);
      const auto = present.has(member.id) ? 'H' : 'TH';
      const status = (act.status || {})[member.id];
      return {
        key: member.id, memberId: member.id, name: str(member.name).toUpperCase(), sjamId: sjamNumber(member.sjamId),
        pangkat: keep.pangkat != null && (keep.pangkat === '' || PANGKAT.includes(keep.pangkat)) ? keep.pangkat : (PANGKAT.includes(rank) ? rank : ''),
        rankOrder: adult ? 10 : RANKS.indexOf(rank),
        category: CATEGORIES.includes(keep.category) ? keep.category : (adult ? 'Ahli Dewasa' : 'Ahli Kadet'),
        gender: keep.gender || genderFromIc(member.ic),
        kaum: keep.kaum || RACE_TO_KAUM[member.race] || '',
        status: STATUSES.includes(status) ? status : auto,
        attended: present.has(member.id)
      };
    });
    (act.extra || []).forEach((p, i) => rows.push({
      key: 'extra-' + i, extra: i, memberId: '', name: str(p.name).toUpperCase(), sjamId: str(p.sjamId), pangkat: PANGKAT.includes(p.pangkat) ? p.pangkat : '',
      rankOrder: 10, category: CATEGORIES.includes(p.category) ? p.category : 'Yang Dipertua', gender: p.gender === 'P' ? 'P' : (p.gender === 'L' ? 'L' : ''),
      kaum: KAUM.includes(p.kaum) ? p.kaum : '', status: STATUSES.includes(p.status) ? p.status : 'H', attended: false
    }));
    return sortRows(rows);
  }
  function sortRows(rows) {
    return rows.sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || b.rankOrder - a.rankOrder || a.name.localeCompare(b.name));
  }

  function tally(rows) {
    const blank = () => ({ L: 0, P: 0 });
    const kedatangan = {};
    STATUSES.concat(['JUMLAH']).forEach(s => { kedatangan[s] = {}; CATEGORIES.concat(['JUMLAH']).forEach(c => { kedatangan[s][c] = blank(); }); });
    const kaum = { L: {}, P: {}, JUMLAH: {} };
    ['L', 'P', 'JUMLAH'].forEach(g => KAUM.concat(['JUMLAH']).forEach(k => { kaum[g][k] = 0; }));
    const missing = { gender: 0, kaum: 0, sjamId: 0 };
    rows.forEach(row => {
      if (!row.sjamId) missing.sjamId++;
      if (!row.kaum) missing.kaum++;
      if (!row.gender) { missing.gender++; return; }
      [row.status, 'JUMLAH'].forEach(s => [row.category, 'JUMLAH'].forEach(c => { kedatangan[s][c][row.gender]++; }));
      if (!row.kaum) return;
      [row.gender, 'JUMLAH'].forEach(g => [row.kaum, 'JUMLAH'].forEach(k => { kaum[g][k]++; }));
    });
    return { kedatangan, kaum, missing, exempt: rows.filter(row => row.status === 'K').length, total: rows.length };
  }

  // ---------- Excel ----------
  const escapeXml = value => String(value == null ? '' : value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  function setCell(xml, ref, value) {
    const re = new RegExp('<c r="' + ref + '"([^>]*?)(?:/>|>[\\s\\S]*?</c>)');
    const match = re.exec(xml);
    if (!match) throw new Error('BF18 template has no cell ' + ref + '.');
    const style = (/\bs="\d+"/.exec(match[1]) || [''])[0];
    const attrs = '<c r="' + ref + '"' + (style ? ' ' + style : '');
    let cell;
    if (value === '' || value == null) cell = attrs + '/>';
    else if (typeof value === 'number') cell = attrs + '><v>' + value + '</v></c>';
    else cell = attrs + ' t="inlineStr"><is><t xml:space="preserve">' + escapeXml(value) + '</t></is></c>';
    return xml.slice(0, match.index) + cell + xml.slice(match.index + match[0].length);
  }
  let pangkatStyle = '';
  function fillList(xml, rows, first, count) {
    for (let i = 0; i < count * 2; i++) {
      const cols = i < count ? LEFT : RIGHT;
      const r = first + (i % count);
      const row = rows[i];
      const values = row ? [row.sjamId, row.pangkat, row.name, row.kaum, row.status] : ['', '', '', '', ''];
      cols.forEach((col, c) => { xml = setCell(xml, col + r, values[c]); });
      if (pangkatStyle) xml = xml.replace(new RegExp('(<c r="' + cols[1] + r + '") s="\\d+"'), '$1 s="' + pangkatStyle + '"');
    }
    return xml;
  }
  function fillListHeader(xml, rowBahagian, rowKawasan, report) {
    xml = setCell(xml, 'A' + rowBahagian, 'Bahagian : ' + report.perbarisan);
    xml = setCell(xml, 'A' + rowKawasan, 'Kawasan : ' + report.kawasan);
    return setCell(xml, 'AG' + rowKawasan, 'Negeri : ' + report.negeri);
  }
  async function createWorkbook(report) {
    const Zip = root.KPTFinanceWorkbook;
    const templates = root.KPTFinanceTemplates;
    if (!Zip || !templates || !templates.bf18) throw new Error('The BF18 form is not loaded. Reload the page.');
    const bin = atob(templates.bf18);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const files = await Zip.readZip(bytes);
    const dec = data => new TextDecoder().decode(data);
    const enc = text => new TextEncoder().encode(text);
    const rows = report.rows || [];
    const t = tally(rows);
    const columns = { 'Yang Dipertua': ['Q', 'U'], Pegawai: ['Y', 'AC'], 'Ahli Dewasa': ['AG', 'AK'], 'Ahli Kadet': ['AO', 'AS'], 'St. John Muda': ['AW', 'BA'], JUMLAH: ['BE', 'BI'] };
    const statusRow = { H: 14, TH: 15, K: 16, JUMLAH: 17 };

    // Extra cell style = the list's centred cell in 7pt + wrap, so long Pangkat names fit the narrow column.
    let styles = dec(files.get('xl/styles.xml'));
    const xfs = /<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/.exec(styles);
    const list = xfs[2].match(/<xf [^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g);
    pangkatStyle = String(list.length);
    const shrink = list[160].replace('fontId="3"', 'fontId="12"').replace('<alignment horizontal="center" vertical="center"/>', '<alignment horizontal="center" vertical="center" wrapText="1"/>');
    styles = styles.replace(xfs[0], '<cellXfs count="' + (list.length + 1) + '">' + xfs[2] + shrink + '</cellXfs>');
    files.set('xl/styles.xml', enc(styles));
    let page1 = dec(files.get('xl/worksheets/sheet1.xml'));
    page1 = setCell(page1, 'B7', 'PERBARISAN : ' + report.perbarisan);
    page1 = setCell(page1, 'B8', 'Kawasan/Bahagian/Kor*: ' + report.kawasan);
    page1 = setCell(page1, 'AN8', 'Negeri : ' + report.negeri);
    page1 = setCell(page1, 'B9', 'pada ' + malayDate(report.date));
    page1 = setCell(page1, 'R9', 'bertempat di ' + report.tempat);
    Object.keys(statusRow).forEach(s => Object.keys(columns).forEach(c => {
      page1 = setCell(page1, columns[c][0] + statusRow[s], t.kedatangan[s][c].L);
      page1 = setCell(page1, columns[c][1] + statusRow[s], t.kedatangan[s][c].P);
    }));
    page1 = fillListHeader(page1, 48, 50, report);
    page1 = fillList(page1, rows, PAGE1_ROWS.first, PAGE1_ROWS.count);
    const kaumCols = { M: 'K', C: 'P', I: 'U', L: 'Z', JUMLAH: 'AE' };
    const kaumRows = { L: 78, P: 79, JUMLAH: 80 };
    Object.keys(kaumRows).forEach(g => Object.keys(kaumCols).forEach(k => { page1 = setCell(page1, kaumCols[k] + kaumRows[g], t.kaum[g][k]); }));
    const exempt = report.exempt === '' || report.exempt == null ? t.exempt : Number(report.exempt) || 0;
    page1 = setCell(page1, 'BF76', exempt);
    // Page 1 (form) and the list page always print as 2 pages.
    page1 = page1.replace(/scale="\d+"/, 'scale="85"');
    if (!/<rowBreaks/.test(page1)) page1 = page1.replace('<drawing ', '<rowBreaks count="1" manualBreakCount="1"><brk id="46" max="16383" man="1"/></rowBreaks><drawing ');
    files.set('xl/worksheets/sheet1.xml', enc(page1));

    // Continuation pages: only when page 1's list (40 names) is full.
    const rest = rows.slice(PAGE1_ROWS.count * 2);
    const perPage = PAGE2_ROWS.count * 2;
    const extraPages = Math.ceil(rest.length / perPage);
    // Pg2 list cells are left-aligned in the SJAM file; use page 1's centred styles (same borders).
    const base = dec(files.get('xl/worksheets/sheet2.xml')).replace(/ s="150"/g, ' s="162"').replace(/ s="147"/g, ' s="160"').replace(/scale="\d+"/, 'scale="85"');
    const baseRels = files.get('xl/worksheets/_rels/sheet2.xml.rels');
    let workbook = dec(files.get('xl/workbook.xml'));
    let rels = dec(files.get('xl/_rels/workbook.xml.rels'));
    let types = dec(files.get('[Content_Types].xml'));
    const sheetEntry = /<sheet name="BF18 \(Pg2\)"[^>]*\/>/.exec(workbook)[0];
    const relId = /r:id="([^"]+)"/.exec(sheetEntry)[1];
    const sheetTag = [];
    workbook = workbook.replace(sheetEntry, '');
    rels = rels.replace(new RegExp('<Relationship Id="' + relId + '"[^>]*/>'), '');
    types = types.replace(/<Override PartName="\/xl\/worksheets\/sheet2\.xml"[^>]*\/>/, '');
    files.delete('xl/worksheets/sheet2.xml');
    files.delete('xl/worksheets/_rels/sheet2.xml.rels');
    for (let p = 0; p < extraPages; p++) {
      const n = p + 2;
      let xml = fillListHeader(base, 2, 4, report);
      xml = fillList(xml, rest.slice(p * perPage, (p + 1) * perPage), PAGE2_ROWS.first, PAGE2_ROWS.count);
      files.set('xl/worksheets/sheet' + n + '.xml', enc(xml));
      if (baseRels) files.set('xl/worksheets/_rels/sheet' + n + '.xml.rels', baseRels);
      const id = 'rIdBf' + n;
      sheetTag.push('<sheet name="BF18 (Pg' + n + ')" sheetId="' + (10 + n) + '" r:id="' + id + '"/>');
      rels = rels.replace('</Relationships>', '<Relationship Id="' + id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + n + '.xml"/></Relationships>');
      types = types.replace('</Types>', '<Override PartName="/xl/worksheets/sheet' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
    }
    workbook = workbook.replace('</sheets>', sheetTag.join('') + '</sheets>');
    files.set('xl/workbook.xml', enc(workbook));
    files.set('xl/_rels/workbook.xml.rels', enc(rels));
    files.set('[Content_Types].xml', enc(types));
    const names = ['BF18 (Pg1 &amp; Last)'].concat(sheetTag.map((_, i) => 'BF18 (Pg' + (i + 2) + ')'));
    files.set('docProps/app.xml', enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Microsoft Excel</Application><HeadingPairs><vt:vector size="2" baseType="variant"><vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant><vt:variant><vt:i4>' + names.length + '</vt:i4></vt:variant></vt:vector></HeadingPairs><TitlesOfParts><vt:vector size="' + names.length + '" baseType="lpstr">' + names.map(n => '<vt:lpstr>' + n + '</vt:lpstr>').join('') + '</vt:vector></TitlesOfParts></Properties>'));
    return Zip.writeZip(files);
  }
  const fileName = report => 'BF18 Pemeriksaan ' + (isoDate(report.date) || 'Tarikh') + '.xlsx';

  // ---------- UI ----------
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function loadSaved() {
    try { const v = JSON.parse(root.localStorage.getItem(STORE_KEY)); return v && typeof v === 'object' ? v : {}; } catch (error) { return {}; }
  }
  function storeSaved(value) { try { root.localStorage.setItem(STORE_KEY, JSON.stringify(value)); } catch (error) { /* storage unavailable */ } }
  const options = (list, value, labels, empty) => (empty ? '<option value=""' + (value ? '' : ' selected') + '>' + escape(empty) + '</option>' : '') + list.map(v => '<option value="' + escape(v) + '"' + (v === value ? ' selected' : '') + '>' + escape(labels ? labels[v] || v : v) + '</option>').join('');

  function render(host, ctx) {
    if (!ctx || !(ctx.owner || ctx.admin)) { host.innerHTML = '<div class="card"><p>Owner or Admin only.</p></div>'; return; }
    const state = ctx.state || {};
    const list = inspections(state);
    let saved = loadSaved();
    let activityId = saved.lastActivity && list.some(a => a.id === saved.lastActivity) ? saved.lastActivity : (list[0] ? list[0].id : '');
    let message = '';
    let isError = false;
    let busy = false;
    let rows = [];
    let filter = 'all';
    let search = '';
    const activity = () => list.find(a => a.id === activityId) || null;
    const actStore = () => { saved.activities = saved.activities || {}; saved.activities[activityId] = saved.activities[activityId] || {}; return saved.activities[activityId]; };
    const report = () => {
      const a = activity();
      const s = actStore();
      return { date: a ? a.date : '', perbarisan: DIVISION.perbarisan, kawasan: DIVISION.kawasan, negeri: DIVISION.negeri, tempat: str(s.tempat) || DIVISION.tempat, exempt: s.exempt == null ? '' : s.exempt, rows };
    };
    const refresh = () => { const a = activity(); rows = a ? buildRows(state, a, saved) : []; };
    const n = value => value ? String(value) : '<span class="muted">0</span>';

    function summaryHtml(t) {
      const head = '<tr><th></th>' + CATEGORIES.concat(['JUMLAH']).map(c => '<th colspan="2">' + escape(c) + '</th>').join('') + '</tr><tr><th></th>' + CATEGORIES.concat(['JUMLAH']).map(() => '<th>L</th><th>P</th>').join('') + '</tr>';
      const label = { H: 'Hadir', TH: 'Tidak Hadir', K: 'Dikecuali', JUMLAH: 'Jumlah Keahlian' };
      const body = ['H', 'TH', 'K', 'JUMLAH'].map(s => '<tr' + (s === 'JUMLAH' ? ' class="bf18-total"' : '') + '><th>' + label[s] + '</th>' + CATEGORIES.concat(['JUMLAH']).map(c => '<td>' + n(t.kedatangan[s][c].L) + '</td><td>' + n(t.kedatangan[s][c].P) + '</td>').join('') + '</tr>').join('');
      const kaumHead = '<tr><th>Jantina</th>' + KAUM.map(k => '<th>' + KAUM_LABEL[k] + '</th>').join('') + '<th>Jumlah</th></tr>';
      const kaumBody = [['L', 'Lelaki'], ['P', 'Perempuan'], ['JUMLAH', 'Jumlah']].map(([g, l]) => '<tr' + (g === 'JUMLAH' ? ' class="bf18-total"' : '') + '><th>' + l + '</th>' + KAUM.concat(['JUMLAH']).map(k => '<td>' + n(t.kaum[g][k]) + '</td>').join('') + '</tr>').join('');
      return '<div class="card"><h3 style="margin-top:0">Kedatangan</h3><div class="table-wrap"><table class="bf18-table">' + head + body + '</table></div>' +
        '<h3>Pecahan Kaum</h3><div class="table-wrap"><table class="bf18-table bf18-kaum">' + kaumHead + kaumBody + '</table></div></div>';
    }
    function warnHtml(t) {
      const lines = [];
      if (t.missing.gender) lines.push(t.missing.gender + ' person(s) have no L/P (no IC in the system). Pick L or P below, or they are not counted.');
      if (t.missing.kaum) lines.push(t.missing.kaum + ' person(s) have no Kaum. Pick one below.');
      if (t.missing.sjamId) lines.push(t.missing.sjamId + ' person(s) have no SJAM ID (No. Kad Identiti SJAM). Add it in Members, or the box stays empty.');
      return lines.length ? '<div class="bf18-warn">' + lines.map(line => '<p class="error" style="margin:4px 0">' + escape(line) + '</p>').join('') + '</div>' : '';
    }
    function rowHtml(row, i) {
      const k = escape(row.key);
      return '<div class="bf18-row' + (row.status === 'H' ? '' : ' bf18-away') + '" data-row="' + k + '">' +
        '<span class="bf18-no">' + (i + 1) + '</span>' +
        '<div class="bf18-name">' + (row.extra != null
          ? '<input type="text" data-x="name" value="' + escape(row.name) + '" placeholder="NAMA" aria-label="Nama"><input type="text" data-x="sjamId" value="' + escape(row.sjamId) + '" placeholder="No. Kad SJAM" aria-label="No. Kad SJAM">'
          : '<strong>' + escape(row.name) + '</strong><small class="muted">' + (row.sjamId ? 'SJAM ' + escape(row.sjamId) : 'No SJAM ID') + (row.attended ? ' · came to Inspection' : '') + '</small>') + '</div>' +
        '<label class="bf18-f bf18-pangkat"><span>Pangkat</span><select data-f="pangkat">' + options(PANGKAT, row.pangkat, null, '—') + '</select></label>' +
        '<label class="bf18-f bf18-cat"><span>Keahlian</span><select data-f="category">' + options(CATEGORIES, row.category) + '</select></label>' +
        '<label class="bf18-f bf18-gender"><span>L/P</span><select data-f="gender">' + options(['L', 'P'], row.gender, null, '—') + '</select></label>' +
        '<label class="bf18-f bf18-kaum-f"><span>Kaum</span><select data-f="kaum">' + options(KAUM, row.kaum, KAUM_LABEL, '—') + '</select></label>' +
        '<div class="bf18-status" role="group" aria-label="H / TH / K">' + STATUSES.map(s => '<button type="button" class="chip' + (row.status === s ? ' active' : '') + '" aria-pressed="' + (row.status === s) + '" data-status="' + s + '">' + s + '</button>').join('') + '</div>' +
        (row.extra != null ? '<button type="button" class="button small danger bf18-remove" data-remove-extra="' + row.extra + '">Remove</button>' : '') + '</div>';
    }
    const visible = row => (filter === 'all' || row.status === filter || (filter === 'fix' && (!row.gender || !row.kaum || !row.sjamId))) && (!search || row.name.includes(search.toUpperCase()) || row.sjamId.includes(search));
    function filterHtml() {
      const count = key => key === 'all' ? rows.length : key === 'fix' ? rows.filter(r => !r.gender || !r.kaum || !r.sjamId).length : rows.filter(r => r.status === key).length;
      const chip = (key, label) => '<button type="button" class="chip' + (filter === key ? ' active' : '') + '" aria-pressed="' + (filter === key) + '" data-filter="' + key + '">' + label + ' (' + count(key) + ')</button>';
      return '<div class="bf18-filter"><div class="chip-row" role="group" aria-label="Show">' + chip('all', 'All') + chip('H', 'H') + chip('TH', 'TH') + chip('K', 'K') + chip('fix', 'Missing info') + '</div>' +
        '<label class="field bf18-search"><span>Find a name</span><input type="search" data-search value="' + escape(search) + '" placeholder="Name or SJAM ID"></label></div>';
    }
    function listHtml() {
      const shown = rows.map((row, i) => visible(row) ? rowHtml(row, i) : '').join('');
      return shown || '<p class="muted">Nobody here.</p>';
    }
    function drawList() {
      const el = host.querySelector('.bf18-list');
      if (el) el.innerHTML = listHtml();
    }
    // Re-entry guard: replacing the list blurs a focused box, which fires another change.
    let drawing = false;
    function draw() {
      if (drawing) return;
      drawing = true;
      try { drawNow(); } finally { drawing = false; }
    }
    function drawNow() {
      refresh();
      if (!list.length) {
        host.innerHTML = '<div class="card"><h3 style="margin-top:0">No Inspection activity yet</h3><p class="hint">Add the Inspection in Activities first (tick the Inspection category) and take attendance there. Then come back here.</p></div>';
        return;
      }
      const t = tally(rows);
      const s = actStore();
      const pages = rows.length <= PAGE1_ROWS.count * 2 ? 0 : Math.ceil((rows.length - PAGE1_ROWS.count * 2) / (PAGE2_ROWS.count * 2));
      host.innerHTML = '<div class="letter-tool bf18-tool">' +
        '<div class="card"><div class="bf18-top">' +
        '<label class="field"><span>Inspection activity</span><select data-activity>' + list.map(a => '<option value="' + escape(a.id) + '"' + (a.id === activityId ? ' selected' : '') + '>' + escape((a.date || '') + ' · ' + a.name) + '</option>').join('') + '</select></label>' +
        '<label class="field"><span>Tarikh (pada)</span><input type="text" value="' + escape(malayDate(activity().date)) + '" readonly></label>' +
        '<label class="field"><span>Tempat (bertempat di)</span><input type="text" data-tempat value="' + escape(str(s.tempat) || DIVISION.tempat) + '"></label></div>' +
        '<p class="hint">Perbarisan: ' + escape(DIVISION.perbarisan) + ' · Kawasan: ' + escape(DIVISION.kawasan) + ' · Negeri: ' + escape(DIVISION.negeri) + '</p></div>' +
        summaryHtml(t) +
        '<div class="card"><div class="section-heading" style="margin-top:0"><h3 style="margin:0">Name list (' + rows.length + ')</h3></div>' +
        '<p class="hint">H = came to the Inspection (from Activities attendance). TH = did not come. Press K for anyone excused (Dikecuali). Pangkat, Keahlian, L/P and Kaum can be changed; the change is remembered on this computer.</p>' +
        warnHtml(t) + filterHtml() + '<div class="bf18-list">' + listHtml() + '</div>' +
        '<div class="toolbar"><button type="button" class="button" data-add-extra>+ Add a person not in Members</button></div></div>' +
        '<div class="card"><div class="bf18-top"><label class="field"><span>Bilangan permohonan pengecualian yang dilampirkan</span><input type="number" min="0" data-exempt value="' + escape(s.exempt == null ? t.exempt : s.exempt) + '"></label></div>' +
        '<div class="toolbar"><button type="button" class="button primary" data-download' + (busy ? ' disabled' : '') + '>Download BF18 Excel</button></div>' +
        '<p class="hint">' + (pages ? 'More than ' + PAGE1_ROWS.count * 2 + ' names, so the Excel gets ' + pages + ' extra list page' + (pages > 1 ? 's' : '') + ' (BF18 (Pg2)).' : 'All names fit on the first list page.') + ' Laporan Pemeriksaan and the signatures are left empty for the Pegawai Pemeriksa.</p>' +
        '<p data-msg class="' + (isError ? 'error' : 'hint') + '" role="status"' + (message ? '' : ' hidden') + '>' + escape(message) + '</p></div></div>';
    }
    const save = () => storeSaved(saved);
    const rowByKey = key => rows.find(r => r.key === key);
    function setField(row, field, value) {
      if (row.extra != null) { actStore().extra[row.extra][field] = value; return; }
      saved.members = saved.members || {};
      saved.members[row.memberId] = Object.assign({}, saved.members[row.memberId], { [field]: value });
    }

    host.addEventListener('change', event => {
      const el = event.target;
      if (el.matches('[data-activity]')) { activityId = el.value; saved.lastActivity = activityId; save(); message = ''; draw(); return; }
      if (el.matches('[data-tempat]')) { actStore().tempat = el.value; save(); return; }
      if (el.matches('[data-exempt]')) { actStore().exempt = el.value === '' ? null : Math.max(0, Math.floor(Number(el.value) || 0)); save(); return; }
      const line = el.closest('[data-row]');
      if (!line) return;
      const row = rowByKey(line.dataset.row);
      if (!row) return;
      if (el.dataset.f) { setField(row, el.dataset.f, el.value); save(); draw(); }
      else if (el.dataset.x) { actStore().extra[row.extra][el.dataset.x] = el.value; save(); draw(); }
    });
    host.addEventListener('input', event => {
      if (!event.target.matches('[data-search]')) return;
      search = event.target.value.trim(); drawList();
    });
    host.addEventListener('click', async event => {
      const el = event.target.closest('button');
      if (!el || !host.contains(el)) return;
      const line = el.closest('[data-row]');
      if (el.dataset.status && line) {
        const row = rowByKey(line.dataset.row);
        if (!row) return;
        if (row.extra != null) actStore().extra[row.extra].status = el.dataset.status;
        else { const s = actStore(); s.status = s.status || {}; s.status[row.memberId] = el.dataset.status; }
        save(); draw();
      } else if (el.dataset.filter) {
        filter = el.dataset.filter; draw();
      } else if (el.hasAttribute('data-add-extra')) {
        filter = 'all'; search = '';
        const s = actStore(); s.extra = s.extra || []; s.extra.push({ name: '', sjamId: '', pangkat: '', category: 'Yang Dipertua', gender: '', kaum: '', status: 'H' }); save(); draw();
      } else if (el.dataset.removeExtra != null) {
        actStore().extra.splice(Number(el.dataset.removeExtra), 1); save(); draw();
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

  root.KPTBf18 = { DIVISION, CATEGORIES, PANGKAT, RACE_TO_KAUM, malayDate, genderFromIc, inspections, buildRows, tally, createWorkbook, fileName, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KPTBf18;
})(typeof globalThis !== 'undefined' ? globalThis : this);
