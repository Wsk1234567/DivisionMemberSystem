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

  // Base PDF: bundled one (consent only, if shipped) or the one uploaded on this device.
  async function loadTemplate(kind) {
    const bundled = root.LETTER_TEMPLATES && root.LETTER_TEMPLATES[kind];
    if (bundled) return { bytes: b64ToBytes(bundled), source: 'bundled' };
    const saved = await dbGet(kind).catch(() => null);
    if (saved && saved.bytes) return { bytes: new Uint8Array(saved.bytes), source: 'device', name: saved.name, savedAt: saved.savedAt };
    return null;
  }

  function templateBlock(kind, label, info) {
    if (info && info.source === 'bundled') return '';
    const status = !info ? '<span class="pill warn">No base PDF yet</span>'
      : info.source === 'bundled' ? '<span class="pill">Built-in base PDF</span>'
        : '<span class="pill">Saved on this device' + (info.name ? ': ' + escape(info.name) : '') + '</span>';
    return '<div class="card letter-template"><strong>Base PDF</strong> ' + status +
      '<p class="hint">Open the ' + escape(label) + ' Word file, Save As PDF, then choose it here. It stays in this browser only.</p>' +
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
    if (!input) return;
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (String.fromCharCode.apply(null, bytes.subarray(0, 5)) !== '%PDF-') throw new Error('That file is not a PDF.');
        await dbPut(kind, { bytes: bytes.buffer, name: file.name, savedAt: new Date().toISOString() });
        onSaved();
      } catch (error) { setMessage(error.message, true); }
    });
  }

  // ---------- Parent Consent Letter ----------

  function renderConsent(host, ctx) {
    if (!ctx || !ctx.owner) { host.innerHTML = '<div class="card"><p>Owner only.</p></div>'; return; }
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

  root.KPTLetterUI = { renderConsent, renderNco };
})(typeof globalThis !== 'undefined' ? globalThis : this);
