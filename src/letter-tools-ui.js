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
    let message = '';
    let isError = false;
    const rankOptions = (list, value) => list.map(r => '<option' + (r === value ? ' selected' : '') + '>' + escape(r) + '</option>').join('');

    function draw() {
      const ref = (() => { try { return L.formatRef(state.letterDate, state.refNo); } catch (e) { return ''; } })();
      host.innerHTML = '<div class="letter-tool">' + templateBlock('nco', 'NCO Letter Base', template) +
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
    async function refreshTemplate() { template = await loadTemplate('nco'); message = ''; draw(); }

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
        const bytes = await L.buildNcoPdf(template.bytes, state);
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
      host.innerHTML = '<div class="letter-tool promo-tool">' + templatesHtml() + savedHtml() +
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
          const files = await L.buildPromotionFiles({ letter: templates.promoLetter.bytes, adm1: templates.promoAdm1.bytes, adm2: templates.promoAdm2.bytes }, state);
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

  root.KPTLetterUI = { renderConsent, renderNco, renderPromotionApp };
})(typeof globalThis !== 'undefined' ? globalThis : this);
