(function (root) {
  'use strict';
  // Owner-only letter tools UI (admin sidebar → Tools). Everything runs in the
  // browser: base PDFs are kept in this browser's IndexedDB, letters are built
  // with KPTLetterPDF and downloaded. Nothing is sent to the server.

  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const DB_NAME = 'kpt-letter-tools';
  const STORE = 'templates';
  const REF_KEY = 'kpt.ncoLetter.lastRef';

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!root.indexedDB) return reject(new Error('This browser cannot save files.'));
      const req = root.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Could not open browser storage.'));
    });
  }
  async function dbGet(key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }
  async function dbPut(key, value) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }
  const today = () => {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  const safeFile = text => String(text || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

  function download(bytes, name) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  // ---------- Base PDFs ----------
  // Order: the Owner's Google Drive copy (served by Apps Script to the signed-in
  // Owner, cached in this browser), then a copy uploaded on this device only,
  // then a bundled one. Signature + committee contacts never go in the public repo.
  let serverCall = null;
  let serverList = null;
  function useServer(ctx) { if (ctx && typeof ctx.call === 'function') serverCall = ctx.call; }
  function listServerTemplates() {
    if (!serverCall) return Promise.resolve(null);
    if (!serverList) serverList = serverCall({ action: 'letterTemplateList' }).then(data => (data && data.templates) || {}).catch(error => { serverList = null; throw error; });
    return serverList;
  }
  function bytesToB64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  async function loadTemplate(kind) {
    const saved = await dbGet(kind).catch(() => null);
    let driveError = '';
    try {
      const list = await listServerTemplates();
      const meta = list && list[kind];
      if (meta) {
        if (saved && saved.bytes && saved.serverUpdatedAt === meta.updatedAt) return { bytes: new Uint8Array(saved.bytes), source: 'drive', name: meta.name };
        const got = await serverCall({ action: 'letterTemplateGet', kind });
        const bytes = b64ToBytes(got.base64);
        await dbPut(kind, { bytes: bytes.buffer, name: got.name, savedAt: new Date().toISOString(), serverUpdatedAt: got.updatedAt }).catch(() => {});
        return { bytes, source: 'drive', name: got.name };
      }
    } catch (error) { driveError = error.message || String(error); }
    if (saved && saved.bytes) return { bytes: new Uint8Array(saved.bytes), source: saved.serverUpdatedAt ? 'drive' : 'device', name: saved.name, savedAt: saved.savedAt, driveError };
    const bundled = root.LETTER_TEMPLATES && root.LETTER_TEMPLATES[kind];
    if (bundled) return { bytes: b64ToBytes(bundled), source: 'bundled' };
    return null;
  }

  // Keep the file on this device, and put it in the Owner's Google Drive for every other device.
  async function saveTemplate(kind, bytes, name) {
    await dbPut(kind, { bytes: bytes.buffer, name, savedAt: new Date().toISOString() });
    if (!serverCall) return 'Saved on this device.';
    try {
      const meta = await serverCall({ action: 'letterTemplateSave', kind, name, base64: bytesToB64(bytes) });
      await dbPut(kind, { bytes: bytes.buffer, name: meta.name, savedAt: new Date().toISOString(), serverUpdatedAt: meta.updatedAt });
      serverList = null;
      return '';
    } catch (error) {
      return 'Saved on this device only. Google Drive save failed: ' + (error.message || error);
    }
  }

  function templateStatus(info) {
    if (!info) return '<span class="pill warn">Not uploaded</span>';
    if (info.source === 'bundled') return '<span class="pill">Built-in base PDF</span>';
    if (info.source === 'drive') return '<span class="pill">In Google Drive' + (info.name ? ': ' + escape(info.name) : '') + '</span>';
    return '<span class="pill warn">This device only' + (info.name ? ': ' + escape(info.name) : '') + '</span>';
  }
  const pushButton = (kind, info) => info && info.source === 'device' && serverCall ? ' <button type="button" class="button small" data-push-template="' + kind + '">Copy to Google Drive</button>' : '';

  function templateBlock(kind, label, info) {
    return '<div class="card letter-template"><strong>Base PDF</strong> ' + templateStatus(info) + pushButton(kind, info) +
      '<p class="hint">' + (info && info.source === 'drive'
        ? 'Kept in your Google Drive, so no upload is needed on other computers. To change it, choose a new PDF.'
        : 'Open the ' + escape(label) + ' Word file, Save As PDF, then choose it here. It is kept in your private Google Drive, so you upload it only once.') + '</p>' +
      '<input type="file" accept="application/pdf" data-letter-template="' + kind + '"></div>';
  }

  const msgHtml = (text, error) => '<p data-msg class="' + (error ? 'error' : 'hint') + '" role="status"' + (text ? '' : ' hidden') + '>' + escape(text) + '</p>';
  function showMessage(host, text, error) {
    const el = host.querySelector('[data-msg]');
    if (!el) return;
    el.className = error ? 'error' : 'hint';
    el.textContent = text;
    el.hidden = !text;
  }

  function bindTemplateInput(host, kind, onSaved, setMessage) {
    const input = host.querySelector('[data-letter-template="' + kind + '"]');
    if (input) input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (String.fromCharCode.apply(null, bytes.subarray(0, 5)) !== '%PDF-') throw new Error('That file is not a PDF.');
        setMessage('Saving the base PDF…');
        const warning = await saveTemplate(kind, bytes, file.name);
        await onSaved();
        if (warning) setMessage(warning, true);
      } catch (error) { setMessage(error.message, true); }
    });
    const push = host.querySelector('[data-push-template="' + kind + '"]');
    if (push) push.addEventListener('click', async () => {
      try {
        push.disabled = true;
        const saved = await dbGet(kind);
        if (!saved || !saved.bytes) throw new Error('No base PDF on this device.');
        const warning = await saveTemplate(kind, new Uint8Array(saved.bytes), saved.name || kind + '.pdf');
        await onSaved();
        if (warning) setMessage(warning, true);
      } catch (error) { push.disabled = false; setMessage(error.message, true); }
    });
  }

  // ---------- Latest Letter Head on the letters (Phase 2, Owner 2026-12-31) ----------
  // ctx.letterhead = the latest submitted Letter Head (from the system). The logos and
  // title lines come from the Letter Head Word file in the private Google Drive.
  async function loadLetterhead(ctx) {
    const record = ctx && ctx.letterhead;
    const LH = root.KPTLetterhead;
    if (!record || !LH || !LH.stampLetterhead) return { status: 'none' };
    try {
      const tpl = await loadTemplate('letterhead');
      if (!tpl) return { status: 'noTemplate', year: record.year };
      const assets = await LH.headerAssets(await LH.readTemplate(tpl.bytes));
      return { status: 'ready', year: record.year, letterhead: { data: record, assets } };
    } catch (error) {
      return { status: 'error', year: record.year, error: error.message || String(error) };
    }
  }
  // what: 'letter' (NCO Letter) or 'covering letter' (Cadet Leader Application; ADM-01/02 have no Letter Head).
  function letterheadBlock(info, use, what) {
    what = what || 'letter';
    if (!info) return '<div class="card letter-template letter-lh"><strong>Letter Head</strong> <span class="pill">Checking…</span></div>';
    let pill = '';
    let hint = '';
    if (info.status === 'ready') {
      pill = '<span class="pill">' + escape(String(info.year)) + ' Letter Head</span>';
      hint = use
        ? 'The ' + what + ' gets the ' + escape(String(info.year)) + ' Letter Head (President, Divisional Officer and committee). The rest of the ' + what + ' stays exactly as in the base PDF.'
        : 'Off: the ' + what + ' keeps the Letter Head that is printed in the base PDF.';
    } else {
      pill = '<span class="pill warn">Not used</span>';
      const keeps = ' The ' + what + ' keeps the Letter Head in the base PDF.';
      hint = (info.status === 'none' ? 'No Letter Head has been submitted yet (More tools → Letter Head).'
        : info.status === 'noTemplate' ? 'The Letter Head Word file is not uploaded yet (More tools → Letter Head).'
        : 'The Letter Head Word file could not be read (' + escape(info.error || '') + ').') + keeps;
    }
    return '<div class="card letter-template letter-lh"><strong>Letter Head</strong> ' + pill +
      (info.status === 'ready' ? '<label class="check"><input type="checkbox" data-use-letterhead' + (use ? ' checked' : '') + '> Use the latest Letter Head</label>' : '') +
      '<p class="hint">' + hint + '</p></div>';
  }
  const letterheadOption = (info, use) => (use && info && info.status === 'ready' ? { letterhead: info.letterhead } : {});

  // ---------- Parent Consent Letter ----------

  function renderConsent(host, ctx) {
    if (!ctx || !ctx.owner) { host.innerHTML = '<div class="card"><p>Owner only.</p></div>'; return; }
    useServer(ctx);
    const L = root.KPTLetterPDF;
    const state = { rows: [{ date: today(), start: '09:00', end: '17:00' }], program: '', venue: '' };
    let template = null;
    let message = '';
    let isError = false;

    const rowHtml = (row, i) => '<div class="letter-row" data-row="' + i + '">' +
      '<label class="field"><span>Date</span><input type="date" data-field="date" value="' + escape(row.date) + '"></label>' +
      '<label class="field"><span>Start</span><input type="time" data-field="start" value="' + escape(row.start) + '"></label>' +
      '<label class="field"><span>End</span><input type="time" data-field="end" value="' + escape(row.end) + '"></label>' +
      '<button type="button" class="button small" data-remove-row="' + i + '"' + (state.rows.length < 2 ? ' disabled' : '') + '>Remove</button>' +
      '<span class="hint letter-preview">' + escape(previewRow(row)) + '</span></div>';
    const previewRow = row => { try { return L.formatConsentRow(row); } catch (e) { return ''; } };

    function draw() {
      host.innerHTML = '<div class="letter-tool">' + templateBlock('consent', 'Parent Consent Letter (Empty)', template) +
        '<div class="card"><label class="field"><span>Program name (Nama Program)</span><input type="text" data-top="program" value="' + escape(state.program) + '" placeholder="PROBADGE 2026"></label>' +
        '<div><strong>Date / time (Tarikh/Masa)</strong>' + state.rows.map(rowHtml).join('') +
        '<button type="button" class="button small" data-add-row>+ Add date</button></div>' +
        '<label class="field"><span>Venue (Tempat Program)</span><input type="text" data-top="venue" value="' + escape(state.venue) + '" placeholder="IBU PEJABAT KAWASAN PAHANG TENGAH (AREA HQ), TRIANG"></label>' +
        '<p class="hint">Parent details stay blank for parents to fill in. Text is printed in capitals.</p>' +
        '<button type="button" class="button primary" data-generate' + (template ? '' : ' disabled') + '>Generate PDF</button>' +
        msgHtml(message, isError) + '</div></div>';
      bindTemplateInput(host, 'consent', refreshTemplate, setMessage);
    }
    function setMessage(text, error) { message = text; isError = !!error; showMessage(host, message, isError); }
    async function refreshTemplate() { template = await loadTemplate('consent'); message = ''; draw(); }

    host.addEventListener('input', event => {
      const el = event.target;
      if (el.dataset.top) { state[el.dataset.top] = el.value; return; }
      const row = el.closest('[data-row]');
      if (row && el.dataset.field) {
        state.rows[+row.dataset.row][el.dataset.field] = el.value;
        const preview = row.querySelector('.letter-preview');
        if (preview) preview.textContent = previewRow(state.rows[+row.dataset.row]);
      }
    });
    host.addEventListener('click', async event => {
      const el = event.target.closest('button');
      if (!el || !host.contains(el)) return;
      if (el.hasAttribute('data-add-row')) {
        const last = state.rows[state.rows.length - 1] || {};
        state.rows.push({ date: nextDay(last.date), start: last.start || '', end: last.end || '' });
        draw();
      } else if (el.hasAttribute('data-remove-row')) {
        state.rows.splice(+el.dataset.removeRow, 1);
        draw();
      } else if (el.hasAttribute('data-generate')) {
        try {
          el.disabled = true;
          const bytes = await L.buildConsentPdf(template.bytes, { program: state.program, venue: state.venue, dates: state.rows });
          download(bytes, 'Parent Consent Letter - ' + safeFile(state.program.toUpperCase()) + '.pdf');
          setMessage('PDF downloaded.');
        } catch (error) { setMessage(error.message, true); }
        el.disabled = false;
      }
    });
    draw();
    refreshTemplate();
  }

  function nextDay(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return '';
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1));
    return d.toISOString().slice(0, 10);
  }

  // ---------- NCO Letter of Appointment ----------

  function lastRef() {
    try { return JSON.parse(root.localStorage.getItem(REF_KEY) || 'null'); } catch (e) { return null; }
  }
  function suggestRefNo(dateIso) {
    const yy = String(dateIso || '').slice(2, 4);
    const last = lastRef();
    return last && last.yy === yy ? last.n + 1 : 1;
  }

  function renderNco(host, ctx) {
    if (!ctx || !ctx.owner) { host.innerHTML = '<div class="card"><p>Owner only.</p></div>'; return; }
    useServer(ctx);
    const L = root.KPTLetterPDF;
    const members = (ctx.members || []).filter(m => m && m.name);
    const awards = ctx.awards || [];
    const date = today();
    const state = { memberId: '', name: '', ic: '', currentRank: 'Cadet', newRank: L.RANKS[0], letterDate: date, effectiveDate: date, refNo: suggestRefNo(date) };
    let template = null;
    let lhInfo = null;
    let useLetterhead = true;
    let message = '';
    let isError = false;
    const rankOptions = (list, value) => list.map(r => '<option' + (r === value ? ' selected' : '') + '>' + escape(r) + '</option>').join('');

    function draw() {
      const ref = (() => { try { return L.formatRef(state.letterDate, state.refNo); } catch (e) { return ''; } })();
      host.innerHTML = '<div class="letter-tool">' + templateBlock('nco', 'NCO Letter Base', template) + letterheadBlock(lhInfo, useLetterhead) +
        '<div class="card">' +
        '<label class="field"><span>Find member (optional)</span><input type="search" list="letter-members" data-member-search placeholder="Type a name"></label>' +
        '<datalist id="letter-members">' + members.map(m => '<option value="' + escape(m.name) + (m.sjamId ? ' · ' + escape(m.sjamId) : '') + '"></option>').join('') + '</datalist>' +
        '<label class="field"><span>Name</span><input type="text" data-f="name" value="' + escape(state.name) + '"></label>' +
        '<label class="field"><span>NRIC</span><input type="text" data-f="ic" value="' + escape(state.ic) + '" placeholder="000000-00-0000"></label>' +
        '<label class="field"><span>Current rank</span><select data-f="currentRank">' + rankOptions(['Cadet'].concat(L.RANKS), state.currentRank) + '</select></label>' +
        '<label class="field"><span>Promote to</span><select data-f="newRank">' + rankOptions(L.RANKS, state.newRank) + '</select></label>' +
        '<label class="field"><span>Letter date</span><input type="date" data-f="letterDate" value="' + escape(state.letterDate) + '"></label>' +
        '<label class="field"><span>With effect from</span><input type="date" data-f="effectiveDate" value="' + escape(state.effectiveDate) + '"></label>' +
        '<label class="field"><span>Ref number</span><input type="number" min="1" step="1" data-f="refNo" value="' + escape(state.refNo) + '"></label>' +
        '<p class="hint">Ref: <span data-ref-preview>' + escape(ref) + '</span> · Signature stays blank for you to sign.</p>' +
        '<button type="button" class="button primary" data-generate' + (template ? '' : ' disabled') + '>Generate PDF</button>' +
        msgHtml(message, isError) + '</div></div>';
      bindTemplateInput(host, 'nco', refreshTemplate, setMessage);
    }
    function setMessage(text, error) { message = text; isError = !!error; showMessage(host, message, isError); }
    async function refreshTemplate() {
      template = await loadTemplate('nco');
      message = '';
      draw();
      lhInfo = await loadLetterhead(ctx);
      draw();
    }

    function pickMember(text) {
      const name = String(text || '').split(' · ')[0].trim().toLowerCase();
      const member = members.find(m => String(m.name).trim().toLowerCase() === name);
      if (!member) return;
      state.memberId = member.id;
      state.name = L.titleCase(member.name);
      state.ic = L.formatIc(member.ic);
      state.currentRank = L.currentRank(awards, member.id);
      state.newRank = L.nextRank(state.currentRank) || state.newRank;
      syncFields(['name', 'ic', 'currentRank']);
    }

    host.addEventListener('change', event => {
      const el = event.target;
      if (el.hasAttribute('data-member-search')) return pickMember(el.value);
      if (el.hasAttribute('data-use-letterhead')) { useLetterhead = el.checked; setTimeout(draw, 0); return; }
      if (!el.dataset.f) return;
      state[el.dataset.f] = el.dataset.f === 'refNo' ? Number(el.value) : el.value;
      if (el.dataset.f === 'currentRank') state.newRank = L.nextRank(el.value) || state.newRank;
      if (el.dataset.f === 'letterDate') {
        if (!state.effectiveDate || state.effectiveDate === state.prevLetterDate) state.effectiveDate = el.value;
        state.refNo = suggestRefNo(el.value);
      }
      state.prevLetterDate = state.letterDate;
      syncFields();
    });
    // Update dependent inputs in place (a full redraw during blur/change breaks focus).
    function syncFields(extra) {
      ['newRank', 'effectiveDate', 'refNo'].concat(extra || []).forEach(key => {
        const input = host.querySelector('[data-f="' + key + '"]');
        if (input && input !== document.activeElement) input.value = state[key];
      });
      const preview = host.querySelector('[data-ref-preview]');
      if (preview) { try { preview.textContent = L.formatRef(state.letterDate, state.refNo); } catch (e) { preview.textContent = ''; } }
    }
    host.addEventListener('input', event => {
      const el = event.target;
      if (el.dataset.f === 'name' || el.dataset.f === 'ic') state[el.dataset.f] = el.value;
    });
    host.addEventListener('click', async event => {
      const el = event.target.closest('button[data-generate]');
      if (!el || !host.contains(el)) return;
      try {
        el.disabled = true;
        const bytes = await L.buildNcoPdf(template.bytes, state, null, letterheadOption(lhInfo, useLetterhead));
        download(bytes, 'NCO Promotion Letter - ' + safeFile(state.name) + '.pdf');
        try { root.localStorage.setItem(REF_KEY, JSON.stringify({ yy: String(state.letterDate).slice(2, 4), n: Number(state.refNo) })); } catch (e) {}
        state.refNo = Number(state.refNo) + 1;
        syncFields();
        el.disabled = false;
        setMessage('PDF downloaded. Ref number moved on to ' + state.refNo + ' for the next letter.');
      } catch (error) { el.disabled = false; setMessage(error.message, true); }
    });
    state.prevLetterDate = state.letterDate;
    draw();
    refreshTemplate();
  }

  // ---------- Cadet Leader Application (Covering Letter + ADM-01 + ADM-02) ----------

  const PROMO_TEMPLATES = [
    ['promoLetter', 'Covering Letter', 'Cadet Promotion Application Letter (Empty)'],
    ['promoAdm1', 'ADM-01 Checklist', 'SJAMKPT ADM-1 (Empty)'],
    ['promoAdm2', 'ADM-02 Application Form', 'SJAMKPT ADM-2 TCCD (Empty)']
  ];

  // Kept outside the render so a live data refresh (which re-renders the page)
  // does not wipe what the Owner is typing. Cleared on page reload.
  let promoDraft = null;

  function renderPromotionApp(host, ctx) {
    if (!ctx || !ctx.owner) { host.innerHTML = '<div class="card"><p>Owner only.</p></div>'; return; }
    useServer(ctx);
    const L = root.KPTLetterPDF;
    const members = (ctx.members || []).filter(m => m && m.name);
    const awards = ctx.awards || [];
    const blankApplicant = recommendFor => ({ memberId: '', recommendFor, name: '', ic: '', sjamId: '', gender: '', currentRank: '', position: '', joinDate: '', phone: '', email: '', dutyHours: '', sss: '', certNo: '', contributions: '' });
    const freshDraft = () => ({
      id: '', version: 0,
      date: today(),
      applicants: [blankApplicant('Cadet Leader')],
      checklist: L.PROMO_ITEMS.map((label, i) => ({ answer: i === 0 || i === 3 ? 'YES' : 'NO', comment: '' })),
      extraItems: [{ label: '', answer: '', comment: '' }, { label: '', answer: '', comment: '' }]
    });
    let state = promoDraft || freshDraft();
    promoDraft = state;
    let saved = (ctx.applications || []).filter(row => row && !row.archived);
    const templates = {};
    let lhInfo = null;
    let useLetterhead = true;
    let message = '';
    let isError = false;
    const opt = (list, value, blank) => (blank ? '<option value="">' + escape(blank) + '</option>' : '') + list.map(v => '<option value="' + escape(v) + '"' + (String(v) === String(value) ? ' selected' : '') + '>' + escape(v) + '</option>').join('');
    // Cert No: year-1 for the first form (Cadet Leader first), year-2 for the second.
    function autoCert() {
      const ordered = state.applicants.slice().sort((x, y) => L.PROMO_RANKS.indexOf(x.recommendFor) - L.PROMO_RANKS.indexOf(y.recommendFor));
      ordered.forEach((a, i) => { if (!a.certTouched) a.certNo = L.promoCertRef(state.date, i + 1); });
    }

    const field = (i, key, label, attrs) => '<label class="field"><span>' + escape(label) + '</span><input type="' + ((attrs && attrs.type) || 'text') + '" data-a="' + i + '" data-k="' + key + '" value="' + escape(state.applicants[i][key]) + '"' + (attrs && attrs.placeholder ? ' placeholder="' + escape(attrs.placeholder) + '"' : '') + '></label>';
    function applicantHtml(a, i) {
      return '<div class="card promo-applicant" data-applicant="' + i + '"><div class="section-heading" style="margin-top:0"><strong>Applicant ' + (i + 1) + '</strong>' +
        (state.applicants.length > 1 ? '<button type="button" class="button small" data-remove-applicant="' + i + '">Remove</button>' : '') + '</div>' +
        '<label class="field"><span>Find member</span><input type="search" list="promo-members" data-member-pick="' + i + '" placeholder="Type a name, then pick"></label>' +
        '<label class="field"><span>Recommend For</span><select data-a="' + i + '" data-k="recommendFor">' + opt(L.PROMO_RANKS, a.recommendFor) + '</select></label>' +
        field(i, 'name', 'Name (as in NRIC)') + field(i, 'ic', 'N.R.I.C No.', { placeholder: '000000000000' }) + field(i, 'sjamId', 'SJAM ID') +
        '<label class="field"><span>Gender</span><select data-a="' + i + '" data-k="gender">' + opt(['Male', 'Female'], a.gender, '—') + '</select></label>' +
        '<label class="field"><span>Current Rank</span><select data-a="' + i + '" data-k="currentRank">' + opt(L.PROMO_CURRENT, a.currentRank, '—') + '</select></label>' +
        field(i, 'position', 'Position in Division', { placeholder: 'Divisional Treasurer' }) + field(i, 'joinDate', 'Join Date SJAM', { type: 'date' }) +
        field(i, 'phone', 'Contact No. (M)', { placeholder: '012-3456789' }) + field(i, 'email', 'Email') +
        field(i, 'dutyHours', 'Total Duty Hours', { type: 'number' }) +
        '<label class="field"><span>Current SSS Achieved</span><select data-a="' + i + '" data-k="sss">' + opt(L.PROMO_SSS, a.sss, 'None') + '</select></label>' +
        '<label class="field"><span>Certificate Number/Reference: SJAM/KPT/CNCO/</span><input type="text" data-a="' + i + '" data-k="certNo" value="' + escape(a.certNo) + '"></label>' +
        '<label class="field"><span>Contributions &amp; Achievement</span><textarea rows="5" data-a="' + i + '" data-k="contributions">' + escape(a.contributions) + '</textarea></label></div>';
    }
    function checklistHtml() {
      const answer = (attr, value) => '<select ' + attr + '>' + opt(['YES', 'NO'], value, '—') + '</select>';
      const rows = L.PROMO_ITEMS.map((label, i) => '<tr><td>' + escape(label) + '</td><td>' + answer('data-c="' + i + '" data-ck="answer"', state.checklist[i].answer) + '</td><td><input type="text" data-c="' + i + '" data-ck="comment" value="' + escape(state.checklist[i].comment) + '"></td></tr>').join('') +
        state.extraItems.map((item, i) => '<tr><td><input type="text" data-x="' + i + '" data-ck="label" placeholder="Extra item (optional)" value="' + escape(item.label) + '"></td><td>' + answer('data-x="' + i + '" data-ck="answer"', item.answer) + '</td><td><input type="text" data-x="' + i + '" data-ck="comment" value="' + escape(item.comment) + '"></td></tr>').join('');
      return '<div class="card"><strong>ADM-01 Checklist</strong><table class="promo-checklist"><thead><tr><th>Item</th><th>YES / NO</th><th>Comment</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    }
    function templatesHtml() {
      const allDrive = PROMO_TEMPLATES.every(([kind]) => templates[kind] && templates[kind].source === 'drive');
      return '<div class="card letter-template"><strong>Base PDFs</strong><p class="hint">' + (allDrive
        ? 'All 3 are kept in your private Google Drive, so no upload is needed on other computers. To change one, choose a new PDF.'
        : 'Choose the 3 Empty PDFs once. They are kept in your private Google Drive (they carry your signature and committee contacts), so other computers need no upload.') + '</p>' +
        PROMO_TEMPLATES.map(([kind, label, file]) => '<div class="promo-template"><span>' + escape(label) + ' <small class="muted">(' + escape(file) + ')</small></span> ' + templateStatus(templates[kind]) + pushButton(kind, templates[kind]) + ' <input type="file" accept="application/pdf" data-letter-template="' + kind + '"></div>').join('') + '</div>';
    }
    const ready = () => PROMO_TEMPLATES.every(([kind]) => templates[kind]);
    const appNames = app => (app.applicants || []).map(a => a.name + ' (' + a.recommendFor + ')').join(', ');
    function savedHtml() {
      const rows = saved.slice().sort((x, y) => String(y.date + y.updatedAt).localeCompare(String(x.date + x.updatedAt)));
      return '<div class="card"><div class="section-heading" style="margin-top:0"><strong>Saved applications</strong>' +
        '<button type="button" class="button small" data-new-app>+ New application</button></div>' +
        (rows.length ? '<table class="promo-checklist promo-saved"><thead><tr><th>Date</th><th>Applicants</th><th></th></tr></thead><tbody>' +
          rows.map(app => '<tr' + (app.id === state.id ? ' class="active"' : '') + '><td>' + escape(app.date) + '</td><td>' + escape(appNames(app)) + '</td><td class="row-tools">' +
            '<button type="button" class="button small" data-open-app="' + escape(app.id) + '">Open</button>' +
            '<button type="button" class="button small danger" data-delete-app="' + escape(app.id) + '">Delete</button></td></tr>').join('') + '</tbody></table>'
          : '<p class="hint">Nothing saved yet. Each time you press Generate, the application is saved here.</p>') +
        (state.id ? '<p class="hint">Editing the saved application from ' + escape(state.date) + '. Generate again to save the changes.</p>' : '') + '</div>';
    }

    function draw() {
      autoCert();
      host.innerHTML = '<div class="letter-tool promo-tool">' + templatesHtml() + letterheadBlock(lhInfo, useLetterhead, 'covering letter') + savedHtml() +
        '<div class="card"><label class="field"><span>Application date</span><input type="date" data-date value="' + escape(state.date) + '"></label>' +
        '<p class="hint">Pick a member to fill in what the system has (name, IC, SJAM ID, gender, join date, rank, Duty hours, SSS). Type anything still empty yourself. At most 1 Cadet Leader and 1 Cadet Sergeant per application.</p></div>' +
        '<datalist id="promo-members">' + members.map(m => '<option value="' + escape(m.name) + (m.sjamId ? ' · ' + escape(m.sjamId) : '') + '"></option>').join('') + '</datalist>' +
        state.applicants.map(applicantHtml).join('') +
        (state.applicants.length < 2 ? '<button type="button" class="button" data-add-applicant>+ Add applicant (' + escape(otherRank(state.applicants[0].recommendFor)) + ')</button>' : '') +
        checklistHtml() +
        '<div class="card"><button type="button" class="button primary" data-generate' + (ready() ? '' : ' disabled') + '>Generate 3 PDFs</button>' +
        '<p class="hint">Downloads 3 files: Cadet Promotion Application Letter TCCD - (name), SJAMKPT ADM-1, SJAMKPT ADM-2 (one form per applicant).</p>' + msgHtml(message, isError) + '</div></div>';
      PROMO_TEMPLATES.forEach(([kind]) => bindTemplateInput(host, kind, refreshTemplates, setMessage));
    }
    function setSaved(list) {
      saved = (list || []).filter(row => row && !row.archived);
      if (ctx.onApplications) ctx.onApplications(saved);
    }
    async function saveRecord() {
      if (!ctx.call) throw new Error('Saving is not available here.');
      const application = { id: state.id, version: state.version, date: state.date, applicants: state.applicants, checklist: state.checklist, extraItems: state.extraItems };
      const data = await ctx.call({ action: 'promoAppSave', application });
      state.id = data.application.id;
      state.version = data.application.version;
      setSaved(data.applications);
    }
    // Redraw after the change/blur event has finished (redrawing inside it breaks the DOM).
    const redraw = () => setTimeout(draw, 0);
    const otherRank = rank => L.PROMO_RANKS.find(r => r !== rank) || L.PROMO_RANKS[0];
    function setMessage(text, error) { message = text; isError = !!error; showMessage(host, message, isError); }
    async function refreshTemplates() {
      for (const [kind] of PROMO_TEMPLATES) templates[kind] = await loadTemplate(kind).catch(() => null);
      message = '';
      draw();
      lhInfo = await loadLetterhead(ctx);
      draw();
    }

    function pickMember(i, text) {
      const name = String(text || '').split(' · ')[0].trim().toLowerCase();
      const member = members.find(m => String(m.name).trim().toLowerCase() === name);
      if (!member) return;
      const a = state.applicants[i];
      const rank = L.currentRank(awards, member.id);
      const hours = ctx.dutyHours ? ctx.dutyHours(member.id) : null;
      const sss = L.currentSssTier(awards, member.id);
      Object.assign(a, {
        memberId: member.id,
        name: L.titleCase(member.name),
        ic: String(member.ic || '').replace(/[\s-]/g, ''),
        sjamId: member.sjamId || '',
        gender: L.genderFromIc(member.ic) || a.gender,
        joinDate: member.joined || '',
        currentRank: L.PROMO_CURRENT.includes(rank) ? rank : a.currentRank,
        dutyHours: hours == null || !Number.isFinite(Number(hours)) ? '' : String(Math.round(Number(hours) * 100) / 100),
        sss: sss == null ? '' : sss
      });
      const target = L.promoTarget(rank);
      const taken = state.applicants.some((b, j) => j !== i && b.recommendFor === target);
      if (target && !taken) a.recommendFor = target;
      redraw();
    }

    host.addEventListener('input', event => {
      const el = event.target;
      if (el.dataset.a != null && el.dataset.k && el.tagName !== 'SELECT') {
        const a = state.applicants[+el.dataset.a];
        a[el.dataset.k] = el.value;
        if (el.dataset.k === 'certNo') a.certTouched = true;
      } else if (el.dataset.c != null && el.tagName !== 'SELECT') state.checklist[+el.dataset.c][el.dataset.ck] = el.value;
      else if (el.dataset.x != null && el.tagName !== 'SELECT') state.extraItems[+el.dataset.x][el.dataset.ck] = el.value;
    });
    host.addEventListener('change', event => {
      const el = event.target;
      if (el.dataset.memberPick != null) return pickMember(+el.dataset.memberPick, el.value);
      if (el.hasAttribute('data-use-letterhead')) { useLetterhead = el.checked; redraw(); return; }
      if (el.hasAttribute('data-date')) { state.date = el.value; redraw(); return; }
      if (el.tagName !== 'SELECT') return;
      if (el.dataset.c != null) state.checklist[+el.dataset.c].answer = el.value;
      else if (el.dataset.x != null) state.extraItems[+el.dataset.x].answer = el.value;
      else if (el.dataset.a != null) {
        const i = +el.dataset.a;
        state.applicants[i][el.dataset.k] = el.dataset.k === 'sss' && el.value ? Number(el.value) : el.value;
        if (el.dataset.k === 'recommendFor') {
          // Only one applicant per rank: the other one swaps over.
          state.applicants.forEach((b, j) => { if (j !== i && b.recommendFor === el.value) b.recommendFor = otherRank(el.value); });
          redraw();
        }
      }
    });
    host.addEventListener('click', async event => {
      const el = event.target.closest('button');
      if (!el || !host.contains(el)) return;
      if (el.hasAttribute('data-add-applicant')) {
        state.applicants.push(blankApplicant(otherRank(state.applicants[0].recommendFor)));
        draw();
      } else if (el.hasAttribute('data-remove-applicant')) {
        state.applicants.splice(+el.dataset.removeApplicant, 1);
        draw();
      } else if (el.hasAttribute('data-new-app')) {
        state = promoDraft = freshDraft();
        message = '';
        draw();
      } else if (el.hasAttribute('data-open-app')) {
        const app = saved.find(row => row.id === el.dataset.openApp);
        if (!app) return;
        const copy = JSON.parse(JSON.stringify(app));
        state = promoDraft = Object.assign(freshDraft(), {
          id: copy.id, version: copy.version, date: copy.date,
          applicants: copy.applicants.map(a => Object.assign(blankApplicant(a.recommendFor), a, { sss: a.sss === '' || a.sss == null ? '' : Number(a.sss) })),
          checklist: L.PROMO_ITEMS.map((label, i) => Object.assign({ answer: '', comment: '' }, copy.checklist && copy.checklist[i])),
          extraItems: [0, 1].map(i => Object.assign({ label: '', answer: '', comment: '' }, copy.extraItems && copy.extraItems[i]))
        });
        message = 'Opened. Change what you need, then Generate to save and download again.';
        isError = false;
        draw();
      } else if (el.hasAttribute('data-delete-app')) {
        const app = saved.find(row => row.id === el.dataset.deleteApp);
        if (!app || !root.confirm('Delete the saved application of ' + appNames(app) + '?')) return;
        try {
          el.disabled = true;
          const data = await ctx.call({ action: 'promoAppRemove', id: app.id, version: app.version });
          setSaved(data.applications);
          if (state.id === app.id) state = promoDraft = freshDraft();
          message = 'Deleted.'; isError = false;
          draw();
        } catch (error) { el.disabled = false; setMessage(error.message, true); }
      } else if (el.hasAttribute('data-generate')) {
        try {
          el.disabled = true;
          const files = await L.buildPromotionFiles({ letter: templates.promoLetter.bytes, adm1: templates.promoAdm1.bytes, adm2: templates.promoAdm2.bytes }, state, letterheadOption(lhInfo, useLetterhead));
          // Save the record first; a save failure must not stop the download.
          let saveError = '';
          try { await saveRecord(); } catch (error) { saveError = error.message || String(error); }
          // 3 separate files, named like the Owner's Word files.
          download(files.letter, 'Cadet Promotion Application Letter TCCD - ' + safeFile(files.names) + '.pdf');
          await new Promise(resolve => setTimeout(resolve, 400));
          download(files.adm1, 'SJAMKPT ADM-1.pdf');
          await new Promise(resolve => setTimeout(resolve, 400));
          download(files.adm2, 'SJAMKPT ADM-2.pdf');
          draw();
          if (saveError) setMessage('3 PDFs downloaded, but NOT saved in the system: ' + saveError, true);
          else setMessage('Saved, and 3 PDFs downloaded: Covering Letter, SJAMKPT ADM-1, SJAMKPT ADM-2. If only 1 file came down, allow multiple downloads for this site in the browser and press Generate again.');
        } catch (error) { setMessage(error.message, true); }
        el.disabled = false;
      }
    });
    draw();
    refreshTemplates();
  }


  // ---------- Letter Head (Admin + Owner) ----------
  // One record per year in the system (private). Template = the Owner's Letter head Word
  // file in the private Google Drive; logos and title lines come from it unchanged.

  const thisYear = () => Number(new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric' })) || new Date().getFullYear();
  function downloadAs(bytes, name, type) {
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const sameContent = (a, b) => JSON.stringify([a.president, a.officer, a.positions]) === JSON.stringify([b.president, b.officer, b.positions]);

  function renderLetterhead(host, ctx) {
    if (!ctx || !(ctx.owner || ctx.admin)) { host.innerHTML = '<div class="card"><p>Owner or Admin only.</p></div>'; return; }
    useServer(ctx);
    const LH = root.KPTLetterhead;
    let records = (ctx.letterheads || []).slice();
    let year = Number(ctx.year) || thisYear();
    let draft = null;          // working copy for `year`
    let template = null;
    let message = '';
    let isError = false;
    let fit = null;
    let previewUrl = '';
    let previewTimer = null;
    let busy = false;
    // Browsers without a built-in PDF viewer would download the file each time the preview changes.
    const inlinePdf = !!(root.navigator && root.navigator.pdfViewerEnabled);

    const record = () => records.find(row => row.year === year) || null;
    const latestOther = () => records.filter(row => row.year !== year && row.submitted).sort((a, b) => b.year - a.year)[0] || records.filter(row => row.year !== year).sort((a, b) => b.year - a.year)[0] || null;
    function loadDraft() {
      const row = record();
      draft = row ? { year, version: row.version, president: Object.assign({}, row.president), officer: Object.assign({}, row.officer), positions: JSON.parse(JSON.stringify(row.positions || [])) } : null;
    }
    const dirty = () => { const row = record(); return !!draft && (!row || !sameContent(draft, row)); };

    function statusHtml() {
      const row = record();
      if (!row) return '<span class="pill warn">' + (draft ? 'Not saved yet' : 'Not started') + '</span>';
      if (row.submitted && sameContent(row, row.submitted)) return '<span class="pill">Submitted ' + escape(String(row.submitted.at || '').slice(0, 10)) + '</span>';
      if (row.submitted) return '<span class="pill warn">Changes not submitted</span>';
      return '<span class="pill warn">Draft · not submitted</span>';
    }
    function templateHtml() {
      return '<div class="card letter-template"><strong>Letter Head Word file</strong> ' + templateStatus(template) + pushButton('letterhead', template) +
        '<p class="hint">' + (template ? 'Logos, title lines and page layout come from this Word file. To change it, choose a new .docx.' : 'Choose your "Letter head" Word file (.docx) once. It is kept in the private Google Drive, so other computers do not need it again.') + '</p>' +
        '<input type="file" accept=".docx,' + DOCX_TYPE + '" data-letterhead-template></div>';
    }
    const headHtml = (role, label) => '<div class="lh-head"><strong>' + escape(label) + '</strong>' +
      '<label class="field"><span>Position title</span><input type="text" data-head="' + role + '" data-key="title" value="' + escape(draft[role].title) + '"></label>' +
      '<label class="field"><span>Name</span><input type="text" data-head="' + role + '" data-key="name" value="' + escape(draft[role].name) + '"' + (role === 'president' ? ' placeholder="- Vacant -"' : '') + '></label></div>';
    const personHtml = (person, pi, i) => '<div class="lh-person" data-person="' + i + '">' +
      '<label class="field lh-name"><span>Name (with MR. / MS.)</span><input type="text" data-key="name" value="' + escape(person.name) + '" placeholder="MS. FULL NAME"></label>' +
      '<label class="field lh-email"><span>Email</span><input type="text" data-key="email" value="' + escape(person.email) + '" placeholder="name@gmail.com"></label>' +
      '<label class="field lh-phone"><span>HP</span><input type="text" data-key="phone" value="' + escape(person.phone) + '" placeholder="012-345 6789"></label>' +
      '<button type="button" class="button small" data-remove-person="' + pi + ':' + i + '" aria-label="Remove person">Remove</button></div>';
    const positionHtml = (pos, pi) => '<div class="card lh-position" data-position="' + pi + '">' +
      '<div class="lh-position-top"><span class="lh-number">' + (pi + 1) + '</span>' +
      '<label class="field"><span>Committee position</span><input type="text" data-key="title" value="' + escape(pos.title) + '" placeholder="DIVISION ... IN CHARGE"></label>' +
      '<div class="lh-move"><button type="button" class="button small" data-move="' + pi + ':-1"' + (pi ? '' : ' disabled') + ' title="Move up">▲ Up</button>' +
      '<button type="button" class="button small" data-move="' + pi + ':1"' + (pi < draft.positions.length - 1 ? '' : ' disabled') + ' title="Move down">▼ Down</button>' +
      '<button type="button" class="button small danger" data-remove-position="' + pi + '">Delete position</button></div></div>' +
      (pos.people || []).map((person, i) => personHtml(person, pi, i)).join('') +
      '<div><button type="button" class="button small" data-add-person="' + pi + '">+ Add person</button></div></div>';
    function yearOptions() {
      const years = new Set(records.map(row => row.year).concat([thisYear(), thisYear() + 1, year]));
      return [...years].sort((a, b) => b - a).map(y => '<option value="' + y + '"' + (y === year ? ' selected' : '') + '>' + y + '</option>').join('');
    }
    function startHtml() {
      const other = latestOther();
      return '<div class="card"><h3 style="margin:0">' + year + ' Letter Head is not started</h3><p class="hint">Pick how to start. You can change everything after this.</p><div class="toolbar">' +
        (other ? '<button type="button" class="button primary" data-start="copy">Copy from ' + other.year + '</button>' : '') +
        (template ? '<button type="button" class="button' + (other ? '' : ' primary') + '" data-start="word">Read names from the Word file</button>' : '') +
        '<button type="button" class="button" data-start="blank">Start blank</button></div></div>';
    }
    function fitHtml() {
      if (!fit) return '';
      if (fit.overflow) return '<p class="error">Too many committee lines to fit on the page, even at the smallest text size. Remove some lines.</p>';
      if (fit.scale < 0.999) return '<p class="hint">The committee column has many lines, so its text is made ' + Math.round(fit.scale * 100) + '% of the normal size to fit.</p>';
      return '';
    }
    function draw() {
      const row = record();
      let body = '';
      if (!draft) body = startHtml();
      else {
        body = '<div class="card"><div class="section-heading" style="margin-top:0"><h3 style="margin:0">Top of the page</h3></div><div class="lh-heads">' + headHtml('president', 'Divisional President (middle)') + headHtml('officer', 'Divisional Officer (right)') + '</div>' +
          '<p class="hint">Logos and the St. John / SMJK Triang title lines stay as in the Word file.</p></div>' +
          '<div class="section-heading"><h3 style="margin:0">Committee (left column, top to bottom)</h3></div>' +
          '<p class="hint">Use ▲ Up / ▼ Down to put bigger posts higher. Any field can be left blank.</p>' +
          draft.positions.map(positionHtml).join('') +
          '<div><button type="button" class="button" data-add-position>+ Add committee position</button></div><div class="lh-fit">' + fitHtml() + '</div>' +
          '<div class="card lh-actions"><div class="toolbar">' +
          '<button type="button" class="button" data-save' + (busy ? ' disabled' : '') + '>Save draft</button>' +
          '<button type="button" class="button" data-docx' + (template && !busy ? '' : ' disabled') + '>Download Word</button>' +
          '<button type="button" class="button" data-pdf' + (template && !busy ? '' : ' disabled') + '>Download PDF</button>' +
          '<button type="button" class="button primary" data-submit' + (busy ? ' disabled' : '') + '>Submit ' + year + ' Letter Head</button></div>' +
          '<p class="hint">Submit makes this the official ' + year + ' Letter Head and stops the yearly reminder on the home page. If you change it later, press Submit again.</p></div>';
      }
      host.innerHTML = '<div class="letter-tool lh-tool">' +
        '<div class="card"><div class="lh-yearbar"><label class="field"><span>Year</span><select data-year>' + yearOptions() + '</select></label> ' + statusHtml() +
        (row && row.submitted ? '<small class="muted">Submitted by ' + escape(row.submitted.by || '') + '</small>' : '') + '</div>' + msgHtml(message, isError) + '</div>' +
        templateHtml() + '<div class="lh-layout"><div class="lh-editor">' + body + '</div>' +
        (draft ? '<div class="lh-preview card"><strong>Preview</strong>' + (template ? (previewUrl ? (inlinePdf ? '<iframe title="Letter Head preview" src="' + escape(previewUrl) + '#toolbar=0&amp;view=FitH"></iframe>' : '<p class="hint">This browser cannot show the PDF here. Press the button to open it.</p>') + '<a class="button small lh-preview-open" href="' + escape(previewUrl) + '" target="_blank" rel="noopener">Open preview in a new tab</a>' : '<p class="hint">Making the preview…</p>') : '<p class="hint">Choose the Word file above to see the preview.</p>') + '</div>' : '') +
        '</div></div>';
      bindTemplate();
    }
    function setMessage(text, error) { message = text; isError = !!error; showMessage(host, message, isError); }
    function bindTemplate() {
      const input = host.querySelector('[data-letterhead-template]');
      if (input) input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        if (!file) return;
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          await LH.readTemplate(bytes).then(tpl => LH.sidebarRange(tpl.document));
          setMessage('Saving the Word file…');
          const warning = await saveTemplate('letterhead', bytes, file.name);
          await refreshTemplate();
          if (warning) setMessage(warning, true); else setMessage('Word file saved.');
        } catch (error) { setMessage(error.message, true); }
      });
      const push = host.querySelector('[data-push-template="letterhead"]');
      if (push) push.addEventListener('click', async () => {
        try {
          push.disabled = true;
          const saved = await dbGet('letterhead');
          if (!saved || !saved.bytes) throw new Error('No Word file on this device.');
          const warning = await saveTemplate('letterhead', new Uint8Array(saved.bytes), saved.name || 'Letter head.docx');
          await refreshTemplate();
          if (warning) setMessage(warning, true);
        } catch (error) { push.disabled = false; setMessage(error.message, true); }
      });
    }
    async function refreshTemplate() {
      try { template = await loadTemplate('letterhead'); } catch (error) { template = null; setMessage(error.message, true); }
      draw();
      schedulePreview(0);
    }
    function schedulePreview(delay) {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(updatePreview, delay == null ? 700 : delay);
    }
    async function updatePreview() {
      if (!draft) return;
      try {
        fit = await LH.checkFit(draft);
        const fitEl = host.querySelector('.lh-fit');
        if (fitEl) fitEl.innerHTML = fitHtml();
        if (!template) return;
        const bytes = await LH.buildPdf(template.bytes, Object.assign({ year }, draft));
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        const frame = host.querySelector('.lh-preview iframe');
        const open = host.querySelector('.lh-preview-open');
        if (open) open.href = previewUrl;
        if (frame) frame.src = previewUrl + '#toolbar=0&view=FitH';
        else draw();
      } catch (error) { setMessage('Preview failed: ' + error.message, true); }
    }
    async function save(submit) {
      busy = true;
      draw();
      try {
        const data = await ctx.call({ action: 'letterheadSave', submit, letterhead: Object.assign({}, draft, { year, version: record() ? record().version : 0 }) });
        records = (data && data.letterheads) || records;
        if (ctx.onLetterheads) ctx.onLetterheads(records);
        loadDraft();
        busy = false;
        message = submit ? year + ' Letter Head submitted. The home page reminder is done for this year.' : 'Draft saved.';
        isError = false;
      } catch (error) { busy = false; message = error.message; isError = true; }
      draw();
      schedulePreview(0);
    }
    function readForm() {
      host.querySelectorAll('[data-head]').forEach(el => { draft[el.dataset.head][el.dataset.key] = el.value; });
      host.querySelectorAll('[data-position]').forEach(card => {
        const pos = draft.positions[+card.dataset.position];
        const title = card.querySelector('.lh-position-top [data-key="title"]');
        if (title) pos.title = title.value;
        card.querySelectorAll('[data-person]').forEach(row => {
          const person = pos.people[+row.dataset.person];
          row.querySelectorAll('[data-key]').forEach(el => { person[el.dataset.key] = el.value; });
        });
      });
    }

    host.addEventListener('input', event => {
      if (!draft || !event.target.dataset.key) return;
      readForm();
      schedulePreview();
    });
    host.addEventListener('change', event => {
      const el = event.target;
      if (!el.hasAttribute('data-year')) return;
      if (dirty() && !root.confirm('You have changes that are not saved. Switch year anyway?')) { el.value = String(year); return; }
      year = Number(el.value);
      loadDraft();
      message = '';
      draw();
      schedulePreview(0);
    });
    host.addEventListener('click', async event => {
      const el = event.target.closest('button');
      if (!el || !host.contains(el)) return;
      if (draft) readForm();
      if (el.dataset.start) {
        try {
          if (el.dataset.start === 'copy') draft = LH.copyForYear(latestOther(), year);
          else if (el.dataset.start === 'word') draft = Object.assign({ year, version: 0 }, await LH.parseTemplate(template.bytes));
          else draft = LH.blankLetterhead(year);
          message = el.dataset.start === 'word' ? 'Names read from the Word file. Please check each line, then Save draft.' : 'Started. Remember to Save draft.';
          isError = false;
        } catch (error) { message = error.message; isError = true; }
        draw();
        schedulePreview(0);
        return;
      }
      if (el.hasAttribute('data-add-position')) { draft.positions.push({ title: '', people: [{ name: '', email: '', phone: '' }] }); draw(); const cards = host.querySelectorAll('.lh-position [data-key="title"]'); if (cards.length) cards[cards.length - 1].focus(); schedulePreview(); return; }
      if (el.dataset.move) { const [i, d] = el.dataset.move.split(':').map(Number); draft.positions = LH.movePosition(draft.positions, i, d); draw(); schedulePreview(); return; }
      if (el.dataset.removePosition) {
        const pos = draft.positions[+el.dataset.removePosition];
        if (!root.confirm('Delete the position "' + (pos.title || 'untitled') + '" and its people?')) return;
        draft.positions.splice(+el.dataset.removePosition, 1); draw(); schedulePreview(); return;
      }
      if (el.dataset.addPerson) { draft.positions[+el.dataset.addPerson].people.push({ name: '', email: '', phone: '' }); draw(); return; }
      if (el.dataset.removePerson) { const [pi, i] = el.dataset.removePerson.split(':').map(Number); draft.positions[pi].people.splice(i, 1); draw(); schedulePreview(); return; }
      if (el.hasAttribute('data-save')) return save(false);
      if (el.hasAttribute('data-submit')) {
        if (!root.confirm('Submit this as the official ' + year + ' Letter Head?')) return;
        return save(true);
      }
      if (el.hasAttribute('data-docx') || el.hasAttribute('data-pdf')) {
        try {
          el.disabled = true;
          const data = Object.assign({ year }, draft);
          if (el.hasAttribute('data-docx')) downloadAs(await LH.buildDocx(template.bytes, data), LH.fileName(year, 'docx'), DOCX_TYPE);
          else downloadAs(await LH.buildPdf(template.bytes, data), LH.fileName(year, 'pdf'), 'application/pdf');
          setMessage(dirty() ? 'Downloaded. These changes are not saved yet: press Save draft or Submit.' : 'Downloaded.', dirty());
        } catch (error) { setMessage(error.message, true); }
        el.disabled = false;
      }
    });
    loadDraft();
    draw();
    refreshTemplate();
  }

  root.KPTLetterUI = { renderConsent, renderNco, renderPromotionApp, renderLetterhead };
})(typeof globalThis !== 'undefined' ? globalThis : this);
