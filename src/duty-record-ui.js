(function (root) {
  'use strict';
  // Duty In Charge / Duty Record workspace UI — Previous balance, duty records,
  // private proofs, report bundle and Excel import. Talks only to the frozen
  // KPTTransport contract. No business rules live here: display what the backend
  // returns. Default language is Chinese (口语化); a toggle switches to English.

  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  // Rows per dutyImportCommit call. The server refuses bigger batches because one
  // Firestore commit cannot hold 450+ writes (a 451-row file failed that way).
  const importBatchRows = () => (root.KPT && Number(root.KPT.DUTY_IMPORT_BATCH_ROWS)) || 150;
  const IMPORT_SLOW_MS = 60000;

  let lang = 'zh';
  const tr = (zh, en) => lang === 'zh' ? zh : en;

  // Local base64 helpers (atob/btoa + Uint8Array) — service-ui has toBytes for the other direction.
  function bytesToBase64(bytes) {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < arr.length; i += chunk) binary += String.fromCharCode.apply(null, arr.subarray(i, i + chunk));
    return btoa(binary);
  }
  // Integers as-is, everything else at most 2 decimals.
  function formatHours(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value == null ? '' : value);
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
  }
  // Real calendar date in YYYY-MM-DD form (2025-02-30 is invalid).
  function isRealDate(value) {
    const text = String(value == null ? '' : value);
    return /^\d{4}-\d{2}-\d{2}$/.test(text) && !isNaN(Date.parse(text)) && new Date(text).toISOString().slice(0, 10) === text;
  }
  function readAsBuffer(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error(tr('无法读取文件。', 'Could not read the file.')));
      reader.readAsArrayBuffer(file);
    });
  }
  function downloadBytes(bytes, fileName, mime) {
    const url = URL.createObjectURL(new Blob([bytes], { type: mime || 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'download';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // ---------- Excel import parsing ----------
  // Header row = spreadsheet row 1; accepted header names are case-insensitive
  // Chinese or English. Note is optional; the rest are required.
  const IMPORT_COLUMNS = {
    records: [
      { field: 'activity', names: ['活动', 'activity'], required: true },
      { field: 'member', names: ['学员', '会员', 'member'], required: true },
      { field: 'date', names: ['日期', 'date'], required: true },
      { field: 'hours', names: ['小时', 'hours'], required: true },
      { field: 'note', names: ['备注', 'note'], required: false }
    ],
    previous: [
      { field: 'member', names: ['学员', '会员', 'member'], required: true },
      { field: 'year', names: ['报表年度', 'report year', '年度', 'year'], required: true },
      { field: 'hours', names: ['小时', 'hours'], required: true },
      { field: 'note', names: ['备注', 'note'], required: false }
    ]
  };
  // Client-side row errors carry a category: 'ok' | 'ambiguous' (重名) |
  // 'dup' (重复, from the server) | 'invalid' (无效行).
  function parseDutySheet(buffer, mode, pseudoState) {
    const library = root.XLSX;
    if (!library || !library.utils) throw new Error(tr('表格解析模块尚未就绪（XLSX）。请稍后再试。', 'The spreadsheet module (XLSX) is not ready yet. Please try again later.'));
    const defs = IMPORT_COLUMNS[mode] || IMPORT_COLUMNS.records;
    const book = library.read(buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer), { type: 'array', cellDates: false });
    const sheetName = book.SheetNames && book.SheetNames[0];
    const sheet = sheetName ? book.Sheets[sheetName] : null;
    if (!sheet || !sheet['!ref']) throw new Error(tr('工作表没有资料。', 'The sheet has no data.'));
    const range = library.utils.decode_range(sheet['!ref']);
    const guided = mode === 'records' && sheet.A1
      && sheet.A1.v === root.KPTWorkbook.templateInfo('Duty Records').title;
    const headerRow = guided ? 11 : 0;
    const colOf = {};
    for (let c = 0; c <= range.e.c; c++) {
      const cell = sheet[library.utils.encode_cell({ r: headerRow, c })];
      const label = String(cell && cell.v != null ? cell.v : '').trim().replace(/\s*\*$/, '').toLowerCase();
      if (!label) continue;
      const def = defs.find(item => item.names.indexOf(label) >= 0);
      if (def && colOf[def.field] == null) colOf[def.field] = c;
    }
    const missing = defs.filter(item => item.required && colOf[item.field] == null).map(item => item.names.join('/'));
    if (missing.length) throw new Error(tr('缺少必需的列：', 'Missing required columns: ') + missing.join(tr('、', ', ')));
    const indexes = new Map();
    const resolve = (value, table, failRow) => {
      const text = String(value == null ? '' : value).trim();
      if (!text) { failRow('invalid', tr('姓名不能为空。', 'Name must not be blank.')); return ''; }
      const wb = root.KPTWorkbook;
      if (!wb || typeof wb.resolveName !== 'function') throw new Error(tr('姓名匹配模块尚未就绪。请稍后再试。', 'The name-matching module is not ready yet. Please try again later.'));
      try {
        return wb.resolveName(text, table, pseudoState, indexes);
      } catch (error) {
        const message = error && error.message ? error.message : tr('姓名无效。', 'Invalid name.');
        failRow(message.indexOf('多个匹配') >= 0 ? 'ambiguous' : 'invalid', message);
        return '';
      }
    };
    const rows = [];
    for (let r = headerRow + 1; r <= range.e.r; r++) {
      const cellValue = field => {
        const c = colOf[field];
        if (c == null) return '';
        const cell = sheet[library.utils.encode_cell({ r, c })];
        return cell && cell.v != null ? cell.v : '';
      };
      const anyValue = defs.some(item => { const v = cellValue(item.field); return v !== '' && v != null; });
      if (!anyValue) continue;
      const out = {
        __excelRow: r + 1,
        memberId: '', activityId: '', date: '', year: '', hours: '', note: '',
        display: {}, status: 'ok', message: ''
      };
      const failRow = (status, message) => { if (out.status === 'ok') { out.status = status; out.message = message; } };
      out.note = String(cellValue('note')).trim();
      out.display.note = out.note;
      // Hours: records 0 < h <= 24; previous 0 <= h <= 99999 (0 = confirmed zero).
      const hoursText = String(cellValue('hours')).trim();
      out.display.hours = hoursText;
      const hoursNum = hoursText === '' ? NaN : Number(hoursText);
      const hoursOk = mode === 'previous'
        ? (Number.isFinite(hoursNum) && hoursNum >= 0 && hoursNum <= 99999)
        : (Number.isFinite(hoursNum) && hoursNum > 0 && hoursNum <= 24);
      if (hoursOk) out.hours = hoursNum;
      else failRow('invalid', mode === 'previous'
        ? tr('小时数无效：请输入 0 或更大的数字（0 = 已确认的零结余）：', 'Invalid hours — enter 0 or more (0 = confirmed zero): ') + hoursText
        : tr('小时数无效：必须大于 0 且不超过 24：', 'Invalid hours — must be above 0 and at most 24: ') + hoursText);
      const memberText = String(cellValue('member')).trim();
      out.display.member = memberText;
      out.memberId = resolve(memberText, 'Members', failRow);
      if (mode === 'previous') {
        const yearText = String(cellValue('year')).trim();
        out.display.year = yearText;
        const yearNum = Number(yearText);
        if (yearText === '' || !Number.isInteger(yearNum) || yearNum < 2000 || yearNum > 2100) {
          failRow('invalid', tr('报表年度无效：必须是 2000–2100 之间的整数：', 'Invalid report year — use an integer between 2000 and 2100: ') + yearText);
        } else {
          out.year = yearNum;
        }
      } else {
        const activityText = String(cellValue('activity')).trim();
        out.display.activity = activityText;
        const legacy = pseudoState.Activities.filter(activity => activity.date && !activity.archived
          && root.KPTWorkbook.matchKey(activity.name + ' · ' + activity.date) === root.KPTWorkbook.matchKey(activityText));
        if (legacy.length === 1) out.activityId = legacy[0].id;
        else if (legacy.length > 1) failRow('ambiguous', tr('有多个同名活动，请核对活动名称。', 'Multiple activities match. Check the activity name.'));
        else if (!activityText || activityText.length > 200) failRow('invalid', tr('活动名称须为 1 至 200 个字符。', 'Activity name must be 1–200 characters.'));
        else out.activityName = activityText;
        let dateVal = cellValue('date');
        let dateText = String(dateVal).trim();
        if (typeof dateVal === 'number' && Number.isFinite(dateVal)) {
          // Excel serial date — same conversion as workbook.js.
          const parsed = library.SSF && typeof library.SSF.parse_date_code === 'function' ? library.SSF.parse_date_code(dateVal) : null;
          dateText = parsed ? parsed.y + '-' + String(parsed.m).padStart(2, '0') + '-' + String(parsed.d).padStart(2, '0') : '';
        }
        out.date = dateText;
        out.display.date = dateText || String(cellValue('date')).trim();
        if (!isRealDate(dateText)) failRow('invalid', tr('日期无效：需要真实存在的 YYYY-MM-DD 日期：', 'Invalid date — use a real YYYY-MM-DD date: ') + out.display.date);
      }
      rows.push(out);
    }
    return rows;
  }

  // Tab row shared with the admin Annual Duty page so switching keeps the same buttons (Owner 2026-12-19).
  function dutyTabs() {
    const l = root.KPTI18n && root.KPTI18n.moduleLang ? root.KPTI18n.moduleLang('zh') : lang;
    const t = (zh, en) => l === 'zh' ? zh : en;
    return [['dashboard', t('排名', 'Ranking')], ['log', t('登记', 'Log')], ['previous', 'Previous'], ['report', t('个人报表', 'Personal report')], ['import', t('导入导出', 'Import & export')]];
  }
  function annualDutyLabel() {
    const l = root.KPTI18n && root.KPTI18n.moduleLang ? root.KPTI18n.moduleLang('zh') : lang;
    return l === 'zh' ? 'Annual Duty（年度总时数）' : 'Annual Duty (yearly totals)';
  }

  // ---------- Workspace ----------
  function renderDutyWorkspace(container, api, options) {
    if (root.KPTI18n && root.KPTI18n.moduleLang) lang = root.KPTI18n.moduleLang('zh');
    const call = (api && api.call) || (root.KPTTransport && root.KPTTransport.call);
    if (!container || typeof call !== 'function') return null;
    const canAttachService = !!((options && options.owner) || (options && options.admin));
    const showAnnualDuty = !!(options && options.annualDuty);
    const state = {
      revision: 0,
      members: [], activities: [], records: [], previous: [], legacy: [],
      services: [],
      editPrev: null, editRec: null, dirty: false,
      report: null, reportMemberId: '', reportYear: String(new Date().getFullYear()),
      tab: (options && ['dashboard', 'log', 'previous', 'report', 'import'].indexOf(options.initialTab) >= 0) ? options.initialTab : 'dashboard', rankingYear: String(new Date().getFullYear()),
      ev: { activity: '', date: '', hours: '', note: '', search: '', picked: [] },
      prevDraft: null, prevSearch: '', recSearch: '', longOnly: false,
      importMode: 'records', importRows: [], importPreviewOk: false, importGeneralErrors: [], importPending: false, importProgress: null, importFailure: ''
    };
    let busy = false;

    // Floating bottom-right copy of every notice (plus import progress), so the
    // status is visible without scrolling back to the top of a long preview table.
    let toastTimer = null;
    function toastEl() {
      if (typeof document === 'undefined' || !document.body) return null;
      let el = document.getElementById('duty-toast');
      if (!el) {
        el = document.createElement('div');
        el.id = 'duty-toast';
        el.className = 'svc-toast';
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        el.hidden = true;
        document.body.appendChild(el);
      }
      return el;
    }
    function showToast(message, isError) {
      const el = toastEl();
      if (!el) return;
      if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
      if (!message || !container.isConnected) { el.hidden = true; return; }
      const progress = state.importProgress;
      el.className = 'svc-toast' + (isError ? ' error' : '');
      el.innerHTML = (progress
        ? '<progress max="' + progress.total + '" value="' + progress.done + '" style="display:block;width:100%;margin-bottom:.4rem"></progress>'
          + '<strong>' + escape(progress.done + ' / ' + progress.total + tr(' 行 · 第 ', ' rows · batch ') + progress.batch + ' / ' + progress.batches + tr(' 批', '')) + '</strong><br>'
        : '')
        + escape(message)
        + (progress ? '' : ' <button type="button" class="button small" data-duty-toast-close style="margin-left:.5rem">' + escape(tr('关闭', 'Close')) + '</button>');
      el.hidden = false;
      const close = el.querySelector('[data-duty-toast-close]');
      if (close) close.addEventListener('click', () => { el.hidden = true; });
      // Errors and running imports stay until replaced; other notices fade after 8 s.
      if (!isError && !progress) toastTimer = setTimeout(() => { el.hidden = true; }, 8000);
    }
    function notice(message, isError) {
      const el = container.querySelector('#duty-notice');
      if (el) { el.className = 'message' + (isError ? ' error' : ''); el.textContent = isError ? (message || '') : ''; }
      showToast(message, isError);
    }
    // Undo (Owner 2026-12-18): after a delete the toast offers Undo for 12 seconds.
    function showUndo(message, undo) {
      const el = toastEl();
      if (!el) return;
      if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
      el.className = 'svc-toast undo-toast';
      el.innerHTML = '<span>' + escape(message) + '</span> <button type="button" class="button small" data-undo>' + escape(tr('还原', 'Undo')) + '</button>';
      el.hidden = false;
      const btn = el.querySelector('[data-undo]');
      btn.addEventListener('click', () => {
        btn.disabled = true;
        operate(null, tr('还原中…', 'Undoing…'), async () => {
          await undo();
          render();
          notice(tr('已还原。', 'Undone.'), false);
        });
      });
      toastTimer = setTimeout(() => { el.hidden = true; }, 12000);
    }
    // Local button feedback: the clicked button gets is-busy + disabled + a '…'
    // suffix, restored on completion. Errors land in #duty-notice.
    function operate(btn, message, work) {
      if (busy) return Promise.resolve();
      busy = true;
      const original = btn ? btn.textContent : '';
      if (btn) { btn.disabled = true; btn.classList.add('is-busy'); btn.textContent = original + '…'; }
      notice(message, false);
      return Promise.resolve()
        .then(work)
        .catch(error => notice(error && error.message ? error.message : tr('操作失败。', 'Action failed.'), true))
        .then(() => {
          if (btn) { btn.disabled = false; btn.classList.remove('is-busy'); btn.textContent = original; }
          busy = false;
        });
    }
    function applyProjection(data) {
      if (!data) return;
      if (data.revision != null) state.revision = data.revision;
      state.members = data.members || [];
      state.activities = data.activities || [];
      state.records = data.records || [];
      state.previous = data.previous || [];
      state.legacy = data.legacy || [];
    }
    function load() {
      const jobs = [Promise.resolve(call({ action: 'dutyBootstrap' })).then(data => { applyProjection(data); })];
      if (canAttachService) {
        jobs.push(Promise.resolve(call({ action: 'serviceList' })).then(data => { state.services = (data && data.applications) || []; }));
      }
      return Promise.all(jobs).then(() => {
        render(true);
      }).catch(error => {
        notice(error && error.message ? error.message : tr('载入失败。', 'Load failed.'), true);
      });
    }

    // ----- lookups -----
    function memberById(id) {
      return state.members.find(m => String(m.id) === String(id)) || null;
    }
    function memberName(id) {
      const m = memberById(id);
      return m && m.name ? m.name : '—';
    }
    function activityById(id) {
      return state.activities.find(a => String(a.id) === String(id)) || null;
    }
    function activityName(id) {
      const a = activityById(id);
      return a && a.name ? a.name : '—';
    }
    // Duplicate names get the SJAM ID in the label so the picker can tell them apart.
    function memberOptionLabel(member) {
      const dupes = state.members.filter(m => m && m.name === member.name);
      return dupes.length > 1 ? member.name + ' · ' + (member.sjamId || '') : member.name;
    }
    function optionList(items, selected, placeholder) {
      const opts = placeholder ? ['<option value="">' + escape(placeholder) + '</option>'] : [];
      return opts.concat(items.map(item => '<option value="' + escape(item.value) + '"'
        + (String(item.value) === String(selected == null ? '' : selected) ? ' selected' : '') + '>'
        + escape(item.label) + '</option>')).join('');
    }
    function memberOptions(selected) {
      return optionList(state.members.map(m => ({ value: m.id, label: memberOptionLabel(m) })), selected, tr('（选择学员）', '(choose a member)'));
    }
    // Activities that already appear in duty records come first.
    function orderedActivities() {
      const used = new Set(state.records.map(row => String(row.activityId)));
      const list = state.activities.slice();
      list.sort((a, b) => (used.has(String(b.id)) ? 1 : 0) - (used.has(String(a.id)) ? 1 : 0));
      return list;
    }
    function activityOptions(selected) {
      return optionList(orderedActivities().map(a => ({
        value: a.id,
        label: a.name + (a.date ? ' · ' + a.date : '')
      })), selected, tr('（选择活动）', '(choose an activity)'));
    }
    function reportYearOptions() {
      const years = new Set([String(new Date().getFullYear())]);
      state.records.forEach(row => { if (row.year) years.add(String(row.year)); });
      state.previous.forEach(row => { if (row.year) years.add(String(row.year)); });
      return Array.from(years).sort((a, b) => Number(b) - Number(a));
    }
    function labelled(label, inner, required) {
      return '<label class="field"><span>' + escape(label) + (required ? ' *' : '') + '</span>' + inner + '</label>';
    }
    function tableWrap(headers, bodyRows, emptyText) {
      return '<div class="table-wrap"><table class="svc-table"><thead><tr>'
        + headers.map(h => '<th>' + escape(h) + '</th>').join('')
        + '</tr></thead><tbody>'
        + (bodyRows || '<tr><td colspan="' + headers.length + '" class="empty">' + escape(emptyText) + '</td></tr>')
        + '</tbody></table></div>';
    }

    // ----- section 1: previous balance -----
    function readPrevForm() {
      const get = id => { const el = container.querySelector(id); return el ? String(el.value == null ? '' : el.value).trim() : ''; };
      return { memberId: get('#duty-prev-member'), year: get('#duty-prev-year'), hours: get('#duty-prev-hours'), note: get('#duty-prev-note') };
    }
    // Old-system annual Duty hours (Secretary's Annual Duty table). Once a member has
    // any Duty Record / Previous row, SSS hours come only from Previous + Duty Records,
    // so these hours must be carried into Previous or they disappear from SSS.
    function legacyInfo(memberId, year) {
      const y = Number(year);
      const info = { before: 0, beforeYears: [], sameYear: 0 };
      if (!memberId || !Number.isInteger(y)) return info;
      state.legacy.forEach(row => {
        if (String(row.memberId) !== String(memberId)) return;
        const hours = Number(row.hours);
        if (!Number.isFinite(hours)) return;
        if (Number(row.year) < y) { info.before += hours; info.beforeYears.push(Number(row.year)); }
        else if (Number(row.year) === y) info.sameYear += hours;
      });
      info.before = Math.round(info.before * 100) / 100;
      info.beforeYears.sort((a, b) => a - b);
      return info;
    }
    function legacyHintHtml(memberId, year) {
      const info = legacyInfo(memberId, year);
      if (!memberId || (!info.before && !info.sameYear)) return '';
      let html = '';
      if (info.before) {
        const span = info.beforeYears[0] === info.beforeYears[info.beforeYears.length - 1] ? String(info.beforeYears[0]) : info.beforeYears[0] + '–' + info.beforeYears[info.beforeYears.length - 1];
        html += escape(tr('旧系统 Annual Duty 记录：' + span + ' 共 ' + formatHours(info.before) + ' 小时。Previous 应该填这个数字（除非你已核对过更准确的数字）。填 0 会让这些时数从 SSS 计算中消失。',
          'Old Annual Duty record: ' + formatHours(info.before) + ' h in ' + span + '. Previous should normally be this number. Entering 0 removes these hours from SSS.'))
          + ' <button type="button" class="button small" data-duty-prev-use-legacy="' + escape(String(info.before)) + '">' + escape(tr('填入 ' + formatHours(info.before) + ' 小时', 'Use ' + formatHours(info.before) + ' h')) + '</button>';
      }
      if (info.sameYear) {
        html += (html ? '<br>' : '') + escape(tr('秘书在 ' + year + ' 年度也填了 ' + formatHours(info.sameYear) + ' 小时 Annual Duty。这一年的时数不算 Previous，请在下面逐条登记 Duty Record，否则不会计入 SSS。',
          'The Secretary also entered ' + formatHours(info.sameYear) + ' h of Annual Duty for ' + year + '. That year is not Previous: log it as Duty Records below, or it will not count for SSS.'));
      }
      return '<div class="message warning">' + html + '</div>';
    }
    function refreshLegacyHint() {
      const el = container.querySelector('#duty-prev-legacy');
      if (!el) return;
      const values = readPrevForm();
      el.innerHTML = legacyHintHtml(values.memberId, values.year);
      const hoursEl = container.querySelector('#duty-prev-hours');
      const info = legacyInfo(values.memberId, values.year);
      // Pre-fill only an empty field on a new entry; never overwrite what the user typed.
      if (hoursEl && !state.editPrev && hoursEl.value === '' && info.before > 0) hoursEl.value = String(info.before);
      const useBtn = el.querySelector('[data-duty-prev-use-legacy]');
      if (useBtn && hoursEl) useBtn.addEventListener('click', () => { hoursEl.value = useBtn.getAttribute('data-duty-prev-use-legacy'); state.dirty = true; });
    }
    function savePrev(btn) {
      return operate(btn, tr('保存中…', 'Saving…'), async () => {
        const values = readPrevForm();
        if (!values.memberId) throw new Error(tr('请先选择学员。', 'Choose a member first.'));
        const year = Number(values.year);
        if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error(tr('报表年度必须是 2000–2100 之间的整数。', 'The report year must be an integer between 2000 and 2100.'));
        const hours = Number(values.hours);
        if (values.hours === '' || !Number.isFinite(hours) || hours < 0) throw new Error(tr('小时数无效：请输入 0 或更大的数字（0 = 已确认的零结余）。', 'Invalid hours: enter 0 or more (0 = a confirmed zero).'));
        const legacy = legacyInfo(values.memberId, year);
        if (legacy.before > hours && !root.confirm(tr('旧系统 Annual Duty 记录显示 ' + year + ' 年之前共有 ' + formatHours(legacy.before) + ' 小时，但你填的 Previous 是 ' + formatHours(hours) + ' 小时。\n\n保存后，SSS 只会按 Previous + Duty Record 计算，少掉的时数不会再算进去。\n\n确定要保存这个较小的数字吗？',
          'The old Annual Duty record shows ' + formatHours(legacy.before) + ' h before ' + year + ', but Previous is ' + formatHours(hours) + ' h.\n\nAfter saving, SSS counts only Previous + Duty Records, so the missing hours will no longer count.\n\nSave this lower number anyway?'))) { notice('', false); return; }
        const payload = { action: 'dutyPreviousSave', memberId: values.memberId, year, hours, note: values.note };
        if (state.editPrev) { payload.id = state.editPrev.id; payload.version = state.editPrev.version; }
        applyProjection(await call(payload));
        state.editPrev = null;
        state.prevDraft = null;
        state.dirty = false;
        render();
        notice(tr('已保存 Previous 结余。', 'Previous balance saved.'), false);
      });
    }
    function removePrev(btn, row) {
      if (!window.confirm(tr('确定删除这条 Previous 结余吗？', 'Delete this previous-balance entry?'))) return Promise.resolve();
      return operate(btn, tr('删除中…', 'Removing…'), async () => {
        applyProjection(await call({ action: 'dutyPreviousRemove', id: row.id, version: row.version }));
        state.editPrev = null;
        state.dirty = false;
        render();
        showUndo(tr('已删除 Previous 结余。', 'Previous balance removed.'), async () => {
          applyProjection(await call({ action: 'dutyPreviousSave', memberId: row.memberId, year: Number(row.year), hours: Number(row.hours), note: row.note || '' }));
        });
      });
    }

    // ----- section 2: duty records -----
    function saveRec(btn) {
      return operate(btn, tr('保存中…', 'Saving…'), async () => {
        if (!state.editRec) {
          // One event, many members: the same save path as before (dutyImportCommit, records mode).
          readEventForm();
          const ev = state.ev;
          if (!ev.activity) throw new Error(tr('请先填活动名称。', 'Enter the activity name first.'));
          if (!isRealDate(ev.date)) throw new Error(tr('请先选值勤日期。', 'Choose the duty date first.'));
          if (!ev.picked.length) throw new Error(tr('请先勾选去了的学员。', 'Tick at least one member first.'));
          const bad = ev.picked.find(p => { const h = Number(p.hours); return p.hours === '' || !Number.isFinite(h) || h <= 0 || h > 24; });
          if (bad) throw new Error(memberName(bad.memberId) + tr('：时数必须大于 0 且不超过 24。', ': hours must be above 0 and at most 24.'));
          const rows = ev.picked.map((p, index) => ({ __excelRow: index + 1, memberId: p.memberId, activityName: ev.activity, date: ev.date, hours: p.hours, note: ev.note }));
          applyProjection(await call({ action: 'dutyImportCommit', mode: 'records', rows }));
          state.rankingYear = ev.date.slice(0, 4);
          state.ev = { activity: '', date: '', hours: '', note: '', search: '', picked: [] };
          state.dirty = false;
          render();
          notice(tr('已保存 ', 'Saved ') + rows.length + tr(' 条 Duty 记录。', ' duty records.'));
          return;
        }
        const get = key => container.querySelector('#duty-rec-' + key).value.trim();
        const values = { memberId: get('member'), activityId: get('activity'), date: get('date'), hours: get('hours'), note: get('note') };
        if (!values.memberId) throw new Error(tr('请先选择学员。', 'Choose a member first.'));
        if (!values.activityId) throw new Error(tr('请先选择活动。', 'Choose an activity first.'));
        if (!isRealDate(values.date)) throw new Error(tr('请输入真实存在的 YYYY-MM-DD 日期。', 'Enter a real YYYY-MM-DD date.'));
        const hours = Number(values.hours);
        if (values.hours === '' || !Number.isFinite(hours) || hours <= 0 || hours > 24) throw new Error(tr('小时数必须大于 0 且不超过 24。', 'Hours must be above 0 and at most 24.'));
        const payload = { action: 'dutyRecordSave', memberId: values.memberId, activityId: values.activityId, date: values.date, hours, note: values.note };
        if (state.editRec) { payload.id = state.editRec.id; payload.version = state.editRec.version; }
        applyProjection(await call(payload));
        state.editRec = null;
        state.dirty = false;
        render();
        notice(tr('已保存勤务明细。', 'Duty record saved.'), false);
      });
    }
    function removeRec(btn, row) {
      if (!window.confirm(tr('确定删除这条勤务明细吗？', 'Delete this duty record?'))) return Promise.resolve();
      return operate(btn, tr('删除中…', 'Removing…'), async () => {
        applyProjection(await call({ action: 'dutyRecordRemove', id: row.id, version: row.version }));
        state.editRec = null;
        state.dirty = false;
        render();
        showUndo(tr('已删除勤务明细。', 'Duty record removed.'), async () => {
          applyProjection(await call({ action: 'dutyRecordSave', memberId: row.memberId, activityId: row.activityId, date: row.date, hours: Number(row.hours), note: row.note || '' }));
        });
      });
    }

    // ----- section 4: report -----
    function loadReport(btn) {
      return operate(btn, tr('载入中…', 'Loading…'), async () => {
        const memberEl = container.querySelector('#duty-report-member');
        const yearEl = container.querySelector('#duty-report-year');
        const memberId = memberEl ? String(memberEl.value || '') : '';
        const year = yearEl ? Number(yearEl.value) : NaN;
        if (!memberId) throw new Error(tr('请先选择学员。', 'Choose a member first.'));
        if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error(tr('请先选择报表年度。', 'Choose a report year first.'));
        state.reportMemberId = memberId;
        state.reportYear = String(year);
        const bundle = await call({ action: 'dutyReportBundle', memberId, year });
        state.report = bundle && bundle.report ? bundle.report : null;
        render();
        notice(tr('报表已载入。', 'Report loaded.'), false);
      });
    }
    // Formal PDF only when Previous is confirmed — the helpers throw otherwise.
    function buildDutyPdf(report) {
      if (!report) throw new Error(tr('请先载入报表。', 'Load the report first.'));
      if (!report.confirmed) throw new Error(tr('未确认 Previous 不允许生成正式 PDF。', 'Unconfirmed Previous — generating the formal PDF is not allowed.'));
      const pdf = root.KPTDutyPDF;
      if (!pdf || typeof pdf.generateDutyRecord !== 'function') throw new Error(tr('PDF 模块尚未就绪，无法生成文件。请稍后再试。', 'The PDF module is not ready yet. Please try again later.'));
      return Promise.resolve(pdf.generateDutyRecord(report)).catch(error => {
        throw new Error(error && error.message ? error.message : tr('生成 PDF 失败。', 'Could not produce the PDF.'));
      });
    }
    function previewPdf(btn) {
      return operate(btn, tr('生成中…', 'Generating…'), async () => {
        const report = state.report;
        const bytes = await buildDutyPdf(report);
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        const tab = typeof window !== 'undefined' && window.open ? window.open(url, '_blank') : null;
        if (!tab) downloadBytes(bytes, 'Duty-Record-' + report.year + '-' + report.member.name + '.pdf', 'application/pdf');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        notice(tr('PDF 已生成。', 'PDF generated.'), false);
      });
    }
    function downloadPdf(btn) {
      return operate(btn, tr('生成中…', 'Generating…'), async () => {
        const report = state.report;
        const bytes = await buildDutyPdf(report);
        downloadBytes(bytes, 'Duty-Record-' + report.year + '-' + report.member.name + '.pdf', 'application/pdf');
        notice(tr('PDF 已开始下载。', 'PDF download started.'), false);
      });
    }
    function attachService(btn) {
      return operate(btn, tr('处理中…', 'Working…'), async () => {
        const report = state.report;
        const appEl = container.querySelector('#duty-report-attach-app');
        const applicationId = appEl ? String(appEl.value || '') : '';
        if (!report) throw new Error(tr('请先载入报表。', 'Load the report first.'));
        if (!applicationId) throw new Error(tr('请先选择 Service 申请。', 'Choose a Service application first.'));
        const bytes = await buildDutyPdf(report);
        const digest = await root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(report)));
        const reportHash = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
        const response = await call({
          action: 'serviceUpload', applicationId: applicationId, kind: 'duty',
          fileName: 'Duty-Record-' + report.year + '-' + report.member.name + '.pdf',
          mime: 'application/pdf', base64: bytesToBase64(bytes), dutySource: { memberId: report.member.id, year: report.year, reportHash }
        });
        if (response && Array.isArray(response.applications)) state.services = response.applications;
        render();
        notice(tr('已附入 Service 申请。手工上传的旧附件仍会保留。', 'Attached to the Service application. Old manually uploaded attachments are kept.'), false);
      });
    }

    // ----- section 5: import -----
    function importPayloadRows(list) {
      return (list || state.importRows).map(row => state.importMode === 'previous'
        ? { __excelRow: row.__excelRow, memberId: row.memberId, year: row.year, hours: row.hours, note: row.note }
        : { __excelRow: row.__excelRow, memberId: row.memberId, activityId: row.activityId, activityName: row.activityName, date: row.date, hours: row.hours, note: row.note });
    }
    // Server errors merge into rows by __excelRow; 重复 messages surface as 'dup'.
    function mergePreviewErrors(preview) {
      const general = [];
      ((preview && preview.skipped) || []).forEach(item => {
        const row = state.importRows.find(entry => entry.__excelRow === Number(item && item.row));
        if (row && row.status === 'ok') { row.status = 'skip'; row.message = tr('系统里已有相同记录，会跳过', 'Already saved — will be skipped'); }
      });
      ((preview && preview.errors) || []).forEach(item => {
        const message = item && item.message ? item.message : '';
        if (!message) return;
        if (item.row == null) { general.push(message); return; }
        const row = state.importRows.find(entry => entry.__excelRow === Number(item.row));
        if (!row || row.status !== 'ok') return;
        row.status = message.indexOf('重复') >= 0 ? 'dup' : 'invalid';
        row.message = message;
      });
      state.importGeneralErrors = general;
    }
    function parseImport(file) {
      return operate(null, tr('解析中…', 'Reading…'), async () => {
        const buffer = await readAsBuffer(file);
        const parsed = parseDutySheet(buffer, state.importMode, { Members: state.members, Activities: state.activities });
        state.importRows = parsed;
        state.importPreviewOk = false;
        state.importGeneralErrors = [];
        state.importFailure = '';
        state.importProgress = null;
        renderImportPreview();
        const preview = await call({ action: 'dutyImportPreview', mode: state.importMode, skipExisting: true, rows: importPayloadRows() });
        mergePreviewErrors(preview);
        state.importPreviewOk = true;
        renderImportPreview();
        const bad = state.importRows.filter(row => !importRowFine(row)).length;
        const skip = state.importRows.filter(row => row.status === 'skip').length;
        notice(bad
          ? tr('预览完成：', 'Preview complete: ') + bad + tr(' 行有问题，请修正后再导入。', ' row(s) with problems — fix them before importing.')
          : tr('预览完成：全部行都有效。', 'Preview complete: all rows look good.')
            + (skip ? ' ' + skip + tr(' 行系统里已经有，会自动跳过。', ' row(s) are already saved and will be skipped.') : ''), false);
      });
    }
    function importRowFine(row) {
      return row.status === 'ok' || row.status === 'skip' || row.status === 'done';
    }
    function importLeaveGuard(event) {
      event.preventDefault();
      event.returnValue = '';
    }
    // Large files go in batches; each batch is one atomic server commit. Rows of a
    // finished batch turn 'done'. Every batch is sent with skipExisting, so a retry
    // after a lost response (or a re-picked file after reload) skips identical
    // rows that are already saved instead of adding them twice.
    function commitImport(btn) {
      return operate(btn, tr('导入中…', 'Importing…'), async () => {
        const rows = state.importRows;
        if (!rows.length) throw new Error(tr('没有可导入的资料。', 'Nothing to import.'));
        if (rows.some(row => !importRowFine(row))) throw new Error(tr('仍有错误的行，无法导入。', 'There are still rows with errors — fix them before importing.'));
        const todo = rows.filter(row => row.status === 'ok');
        if (!todo.length) throw new Error(tr('全部行都已在系统里，没有新的资料要导入。', 'Every row is already saved — nothing new to import.'));
        const size = importBatchRows();
        const batches = [];
        for (let start = 0; start < todo.length; start += size) batches.push(todo.slice(start, start + size));
        const total = todo.length;
        let done = 0;
        state.importPending = true;
        state.importFailure = '';
        if (typeof root.addEventListener === 'function') root.addEventListener('beforeunload', importLeaveGuard);
        try {
          for (let index = 0; index < batches.length; index++) {
            const batch = batches[index];
            state.importProgress = { done, total, batch: index + 1, batches: batches.length, slow: false };
            renderImportPreview();
            notice(tr('导入中：第 ', 'Importing batch ') + (index + 1) + ' / ' + batches.length + tr(' 批（已完成 ', ' (') + done + ' / ' + total + tr(' 行）。请不要关闭或 reload 页面。', ' rows done). Do not close or reload this page.'), false);
            const slowTimer = setTimeout(() => {
              if (!state.importProgress) return;
              state.importProgress.slow = true;
              renderImportPreview();
              notice(tr('第 ', 'Batch ') + state.importProgress.batch + ' / ' + state.importProgress.batches + tr(' 批超过 60 秒，服务器仍在处理，请继续等候，不要关闭或 reload 页面。', ' has taken over 60 seconds; the server is still working. Keep waiting and do not close or reload this page.'), false);
            }, IMPORT_SLOW_MS);
            let data;
            try {
              data = await call({ action: 'dutyImportCommit', mode: state.importMode, skipExisting: true, rows: importPayloadRows(batch) });
            } catch (error) {
              const reason = error && error.message ? error.message : tr('服务器没有回覆。', 'The server did not respond.');
              state.importFailure = tr('第 ', 'Batch ') + (index + 1) + ' / ' + batches.length + tr(' 批没有完成：', ' did not finish: ') + reason;
              throw new Error(tr('已导入 ', 'Imported ') + done + ' / ' + total + tr(' 行后停止。', ' rows, then stopped. ') + state.importFailure
                + tr(' 按「继续导入」会接着导入剩下的行，已经存进去的不会重复。', ' Press "Continue import" to send the remaining rows; rows already saved are never added twice.'));
            } finally {
              clearTimeout(slowTimer);
            }
            applyProjection(data);
            batch.forEach(row => { row.status = 'done'; row.message = ''; });
            done += batch.length;
          }
        } finally {
          state.importPending = false;
          state.importProgress = null;
          if (typeof root.removeEventListener === 'function') root.removeEventListener('beforeunload', importLeaveGuard);
          renderImportPreview();
        }
        state.importRows = [];
        state.importPreviewOk = false;
        state.importGeneralErrors = [];
        render();
        const skipped = rows.length - total;
        notice(tr('已成功导入 ', 'Imported ') + total + tr(' 条。', ' row(s).') + (skipped ? ' ' + tr('跳过已存在的 ', 'Skipped ') + skipped + tr(' 条。', ' already-saved row(s).') : ''), false);
      });
    }

    function prevRowHtml(row) {
      return '<div class="duty-item">'
        + '<div class="duty-item-main"><strong>' + escape(memberName(row.memberId)) + '</strong>'
        + '<small>' + escape(tr('报表年度 ', 'Report year ') + row.year) + (row.note ? ' · ' + escape(row.note) : '') + '</small></div>'
        + '<span class="duty-item-hours">' + escape(formatHours(row.hours)) + ' h</span>'
        + moreMenu([
          '<button type="button" class="button small" data-duty-prev-edit="' + escape(row.id) + '">' + escape(tr('编辑', 'Edit')) + '</button>',
          '<button type="button" class="button small danger" data-duty-prev-del="' + escape(row.id) + '">' + escape(tr('删除', 'Delete')) + '</button>'
        ])
        + '</div>';
    }
    // Members who have Duty in the chosen year but no Previous for that year:
    // their personal Duty Record PDF is blocked until Previous is filled.
    function missingPrevious(year) {
      const y = String(year);
      const withPrev = new Set(state.previous.filter(row => String(row.year) === y).map(row => String(row.memberId)));
      const ids = [];
      state.records.forEach(row => {
        const id = String(row.memberId);
        if (String(row.year) === y && !withPrev.has(id) && ids.indexOf(id) < 0) ids.push(id);
      });
      return ids.sort((a, b) => memberName(a).localeCompare(memberName(b)));
    }
    function prevSectionHtml() {
      const f = state.editPrev || state.prevDraft || { memberId: '', year: state.rankingYear, hours: '', note: '' };
      const missing = missingPrevious(state.rankingYear);
      const search = (state.prevSearch || '').toLowerCase();
      const list = state.previous
        .filter(row => !search || memberName(row.memberId).toLowerCase().indexOf(search) >= 0)
        .slice().sort((a, b) => Number(b.year) - Number(a.year) || memberName(a.memberId).localeCompare(memberName(b.memberId)));
      return '<section class="card duty-card" id="duty-prev-form">'
        + '<h3>' + escape(state.editPrev ? tr('修改 Previous', 'Edit Previous') : tr('填 Previous（旧时数）', 'Enter Previous (earlier hours)')) + '</h3>'
        + '<p class="hint duty-hint">' + escape(tr('Previous = 这个报表年度之前的全部 Duty 时数（包括旧系统 Annual Duty）。真的没有旧时数才填 0。没填的人不能生成个人 Duty Record。', 'Previous = every Duty hour before this report year (including old Annual Duty). Enter 0 only when there are really none. Without it the personal Duty Record PDF is blocked.')) + '</p>'
        + '<div class="duty-form-grid">'
        + labelled(tr('学员', 'Member'), '<select id="duty-prev-member">' + memberOptions(f.memberId) + '</select>', true)
        + labelled(tr('报表年度', 'Year'), '<input id="duty-prev-year" type="number" min="2000" max="2100" step="1" inputmode="numeric" value="' + escape(f.year) + '">', true)
        + labelled(tr('小时', 'Hours'), '<input id="duty-prev-hours" placeholder="0" type="number" min="0" step="any" inputmode="decimal" value="' + escape(f.hours) + '">', true)
        + labelled(tr('备注', 'Note'), '<input id="duty-prev-note" type="text" maxlength="200" value="' + escape(f.note) + '">')
        + '</div>'
        + '<div id="duty-prev-legacy">' + legacyHintHtml(f.memberId, f.year) + '</div>'
        + '<div class="duty-actions">'
        + '<button type="button" class="button primary" data-duty-prev-save="1">' + escape(state.editPrev ? tr('保存修改', 'Save changes') : tr('保存 Previous', 'Save Previous')) + '</button>'
        + (state.editPrev || state.prevDraft ? '<button type="button" class="button" data-duty-prev-cancel="1">' + escape(tr('取消', 'Cancel')) + '</button>' : '')
        + '</div></section>'
        + (missing.length ? '<section class="card duty-card duty-missing" id="duty-missing">'
          + '<h3>' + escape(tr(state.rankingYear + ' 年还没填 Previous（' + missing.length + ' 人）', 'No Previous for ' + state.rankingYear + ' yet (' + missing.length + ')')) + '</h3>'
          + '<p class="hint duty-hint">' + escape(tr('这些人今年有 Duty，但还没有 Previous。点名字就会帮你填进上面的表格。', 'These members have Duty this year but no Previous. Tap a name to fill it in above.')) + '</p>'
          + '<div class="duty-chip-row">' + missing.map(id => '<button type="button" class="chip" data-duty-prev-fill="' + escape(id) + '">' + escape(memberName(id)) + '</button>').join('') + '</div></section>'
          : '')
        + '<section class="duty-list-head"><h3>' + escape(tr('已填的 Previous', 'Saved Previous')) + ' <span class="muted">' + state.previous.length + '</span></h3>'
        + '<input type="search" class="duty-search" id="duty-prev-search" placeholder="' + escape(tr('找学员', 'Find a member')) + '" value="' + escape(state.prevSearch || '') + '"></section>'
        + '<div class="duty-list card">' + (list.length ? list.map(prevRowHtml).join('') : '<p class="empty-state">' + escape(tr('还没有 Previous。', 'No Previous yet.')) + '</p>') + '</div>';
    }
    function moreMenu(items) {
      return '<details class="duty-more"><summary aria-label="' + escape(tr('更多', 'More')) + '">⋯</summary><div class="duty-more-menu">' + items.join('') + '</div></details>';
    }
    function recRowHtml(row) {
      return '<div class="duty-item">'
        + '<div class="duty-item-main"><strong>' + escape(memberName(row.memberId)) + '</strong>'
        + (row.note ? '<small>' + escape(row.note) + '</small>' : '') + '</div>'
        + '<span class="duty-item-hours">' + escape(formatHours(row.hours)) + ' h</span>'
        + moreMenu([
          '<button type="button" class="button small" data-duty-rec-edit="' + escape(row.id) + '">' + escape(tr('编辑', 'Edit')) + '</button>',
          '<button type="button" class="button small danger" data-duty-rec-del="' + escape(row.id) + '">' + escape(tr('删除', 'Delete')) + '</button>'
        ])
        + '</div>';
    }
    // ----- log tab: one event, many members (Owner 2026-12-18) -----
    function pickedIds() { return state.ev.picked.map(p => String(p.memberId)); }
    function pickerHtml() {
      const search = (state.ev.search || '').trim().toLowerCase();
      const picked = new Set(pickedIds());
      const matches = state.members.filter(m => m && (!search || String(m.name || '').toLowerCase().indexOf(search) >= 0 || String(m.sjamId || '').toLowerCase().indexOf(search) >= 0));
      const shown = matches.slice(0, 60);
      return shown.map(m => '<label class="duty-pick' + (picked.has(String(m.id)) ? ' on' : '') + '"><input type="checkbox" data-duty-pick="' + escape(m.id) + '"' + (picked.has(String(m.id)) ? ' checked' : '') + '><span>' + escape(memberOptionLabel(m)) + '</span></label>').join('')
        + (matches.length > shown.length ? '<p class="hint duty-hint">' + escape(tr('还有 ' + (matches.length - shown.length) + ' 人，打名字找。', (matches.length - shown.length) + ' more, type a name to find them.')) + '</p>' : '')
        + (!matches.length ? '<p class="hint duty-hint">' + escape(tr('找不到这个名字。', 'No member matches.')) + '</p>' : '');
    }
    function pickedHtml() {
      if (!state.ev.picked.length) return '<p class="hint duty-hint">' + escape(tr('还没选人。在下面勾选去了的学员。', 'Nobody yet. Tick the members who went below.')) + '</p>';
      return state.ev.picked.map(p => '<div class="duty-picked-row"><span>' + escape(memberName(p.memberId)) + '</span>'
        + '<input type="number" min="0" max="24" step="any" inputmode="decimal" aria-label="' + escape(tr('时数', 'Hours')) + '" data-duty-picked-hours="' + escape(p.memberId) + '" value="' + escape(p.hours) + '"><span class="muted">h</span>'
        + '<button type="button" class="button small" aria-label="' + escape(tr('移除', 'Remove')) + '" data-duty-unpick="' + escape(p.memberId) + '">✕</button></div>').join('');
    }
    function refreshPicker() {
      const pick = container.querySelector('#duty-ev-picker');
      if (pick) pick.innerHTML = pickerHtml();
      const sel = container.querySelector('#duty-ev-picked');
      if (sel) sel.innerHTML = pickedHtml();
      const count = container.querySelector('#duty-ev-count');
      if (count) count.textContent = eventCountText();
      const submit = container.querySelector('[data-duty-rec-save]');
      if (submit) submit.textContent = submitText();
    }
    function eventCountText() {
      const total = state.ev.picked.reduce((sum, p) => sum + (Number(p.hours) || 0), 0);
      return tr('已选 ' + state.ev.picked.length + ' 人 · 共 ' + formatHours(total) + ' h', state.ev.picked.length + ' picked · ' + formatHours(total) + ' h total');
    }
    function submitText() {
      return state.ev.picked.length ? tr('提交 ' + state.ev.picked.length + ' 人', 'Submit ' + state.ev.picked.length) : tr('提交', 'Submit');
    }
    function eventCardHtml() {
      const ev = state.ev;
      return '<section class="card duty-card" id="duty-rec-form">'
        + '<h3>' + escape(tr('登记一场 Duty', 'Log one Duty event')) + '</h3>'
        + '<p class="hint duty-hint">' + escape(tr('活动和日期只填一次，再勾选去了的人。每人的时数预设一样，可以个别改。', 'Fill the activity and date once, then tick who went. Everyone gets the same hours; change any one if needed.')) + '</p>'
        + '<datalist id="duty-activity-names">' + Array.from(new Set(orderedActivities().map(a => a.name).filter(Boolean))).map(name => '<option value="' + escape(name) + '"></option>').join('') + '</datalist>'
        + '<div class="duty-form-grid">'
        + labelled(tr('活动名称', 'Activity name'), '<input id="duty-ev-activity" list="duty-activity-names" maxlength="200" autocomplete="off" placeholder="' + escape(tr('打字找已有活动，或输入新活动', 'Pick an existing activity or type a new one')) + '" value="' + escape(ev.activity) + '">', true)
        + labelled(tr('值勤日期', 'Duty date'), '<input id="duty-ev-date" type="date" value="' + escape(ev.date) + '">', true)
        + labelled(tr('每人时数', 'Hours each'), '<input id="duty-ev-hours" type="number" min="0" max="24" step="any" inputmode="decimal" placeholder="3.5" value="' + escape(ev.hours) + '">', true)
        + labelled(tr('备注', 'Note'), '<input id="duty-ev-note" maxlength="200" value="' + escape(ev.note) + '">')
        + '</div>'
        + '<div class="duty-ev-who"><div class="duty-ev-who-head"><strong>' + escape(tr('去了的人', 'Who went')) + '</strong><span class="muted" id="duty-ev-count">' + escape(eventCountText()) + '</span></div>'
        + '<div id="duty-ev-picked" class="duty-picked">' + pickedHtml() + '</div>'
        + '<input type="search" class="duty-search" id="duty-ev-search" placeholder="' + escape(tr('打名字或 SJAM ID 找学员', 'Type a name or SJAM ID')) + '" value="' + escape(ev.search) + '">'
        + '<div id="duty-ev-picker" class="duty-picker">' + pickerHtml() + '</div></div>'
        + '<div class="duty-actions"><button type="button" class="button primary" data-duty-rec-save="1">' + escape(submitText()) + '</button>'
        + (ev.picked.length || ev.activity || ev.date ? '<button type="button" class="button" data-duty-ev-clear="1">' + escape(tr('清空', 'Clear')) + '</button>' : '')
        + '</div></section>';
    }
    function editRecCardHtml() {
      const f = state.editRec;
      return '<section class="card duty-card" id="duty-rec-form">'
        + '<h3>' + escape(tr('修改这条记录', 'Edit this record')) + '</h3>'
        + '<div class="duty-form-grid">'
        + labelled(tr('学员', 'Member'), '<select id="duty-rec-member">' + memberOptions(f.memberId) + '</select>', true)
        + labelled(tr('活动', 'Activity'), '<select id="duty-rec-activity">' + activityOptions(f.activityId) + '</select>', true)
        + labelled(tr('日期', 'Date'), '<input id="duty-rec-date" type="date" value="' + escape(f.date) + '">', true)
        + labelled(tr('小时', 'Hours'), '<input id="duty-rec-hours" type="number" min="0" max="24" step="any" inputmode="decimal" value="' + escape(f.hours) + '">', true)
        + labelled(tr('备注', 'Note'), '<input id="duty-rec-note" type="text" maxlength="200" value="' + escape(f.note) + '">')
        + '</div>'
        + '<div class="duty-actions">'
        + '<button type="button" class="button primary" data-duty-rec-save="1">' + escape(tr('保存修改', 'Save changes')) + '</button>'
        + '<button type="button" class="button" data-duty-rec-cancel="1">' + escape(tr('取消', 'Cancel')) + '</button>'
        + '</div></section>';
    }
    // Committee guide: a member with more than 12 hours of Duty on one day is probably a typo.
    function longDayKeys(year) {
      const sums = new Map();
      state.records.filter(row => String(row.year) === String(year)).forEach(row => {
        const key = String(row.memberId) + '|' + String(row.date || '');
        sums.set(key, (sums.get(key) || 0) + Number(row.hours || 0));
      });
      return new Set([...sums.entries()].filter(([, hours]) => hours > 12).map(([key]) => key));
    }
    function guideHtml() {
      const guide = root.KPTGuide;
      if (!(options && options.guide) || !guide || state.tab !== 'dashboard') return '';
      const missing = missingPrevious(state.rankingYear).length;
      const long = longDayKeys(state.rankingYear).size;
      const tasks = [];
      if (missing) tasks.push({ n: missing, tone: 'warn', title: tr('人还没填 Previous', missing === 1 ? 'member has no Previous hours' : 'members have no Previous hours'), sub: tr('Previous = 去年带进来的时数，没有就填 0', 'Previous = hours carried in. Enter 0 if none'), attrs: { 'data-duty-goto-missing': '1' } });
      if (long) tasks.push({ n: long, tone: 'warn', title: tr('天的 Duty 超过 12 小时', long === 1 ? 'day has more than 12 Duty hours' : 'days have more than 12 Duty hours'), sub: tr('看看有没有打错', 'Check for typing mistakes'), attrs: { 'data-duty-goto-long': '1' } });
      return guide.tasksHtml(tasks, { zh: lang === 'zh', doneText: tr('有 Duty 就到「登记」加进来。', 'When there is a Duty, add it under Log.') });
    }
    function recSectionHtml() {
      const search = (state.recSearch || '').trim().toLowerCase();
      const long = state.longOnly ? longDayKeys(state.rankingYear) : null;
      const rows = state.records.filter(row => String(row.year) === state.rankingYear)
        .filter(row => !long || long.has(String(row.memberId) + '|' + String(row.date || '')))
        .filter(row => !search || memberName(row.memberId).toLowerCase().indexOf(search) >= 0 || activityName(row.activityId).toLowerCase().indexOf(search) >= 0);
      const groups = new Map();
      rows.forEach(row => {
        const key = row.activityId + '|' + row.date;
        if (!groups.has(key)) groups.set(key, { activityId: row.activityId, date: row.date, rows: [] });
        groups.get(key).rows.push(row);
      });
      const list = [...groups.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)) || activityName(a.activityId).localeCompare(activityName(b.activityId)));
      const groupHtml = list.map(g => {
        const total = g.rows.reduce((sum, row) => sum + Number(row.hours), 0);
        g.rows.sort((a, b) => memberName(a.memberId).localeCompare(memberName(b.memberId)));
        return '<div class="card duty-group"><div class="duty-group-head"><div><strong>' + escape(activityName(g.activityId)) + '</strong><small>' + escape(g.date || '') + '</small></div>'
          + '<span class="pill">' + escape(tr(g.rows.length + ' 人 · ' + formatHours(total) + ' h', g.rows.length + ' · ' + formatHours(total) + ' h')) + '</span></div>'
          + g.rows.map(recRowHtml).join('') + '</div>';
      }).join('');
      return (state.editRec ? editRecCardHtml() : eventCardHtml())
        + '<section class="duty-list-head"><h3>' + escape(tr(state.rankingYear + ' 年的记录', 'Records in ' + state.rankingYear)) + ' <span class="muted">' + rows.length + '</span></h3>'
        + '<input type="search" class="duty-search" id="duty-rec-search" placeholder="' + escape(tr('找学员或活动', 'Find a member or activity')) + '" value="' + escape(state.recSearch || '') + '"></section>'
        + (state.longOnly ? '<div class="duty-long-filter"><span>' + escape(tr('只显示一天超过 12 小时的记录', 'Only days with more than 12 hours')) + '</span><button type="button" class="button small" data-duty-long-off="1">' + escape(tr('显示全部', 'Show all')) + '</button></div>' : '')
        + (groupHtml || '<div class="card"><p class="empty-state">' + escape(tr('这个年度还没有记录。', 'No records for this year.')) + '</p></div>');
    }
    function reportSectionHtml() {
      const report = state.report;
      let summary = '';
      if (report) {
        const entries = (report.previousEntries || []).map(entry =>
          '<li>' + escape(formatHours(entry.hours)) + tr(' 小时', ' h') + (entry.note ? ' · ' + escape(entry.note) : '') + '</li>').join('');
        summary += '<p><strong>' + escape(report.member ? report.member.name : '') + '</strong>'
          + (report.member && report.member.sjamId ? ' · ' + escape(report.member.sjamId) : '')
          + ' · ' + escape(String(report.year)) + '</p>';
        if (report.confirmed) {
          summary += '<ul class="svc-files">' + (entries || '<li class="muted">—</li>') + '</ul>'
            + '<p>' + escape(tr('Previous 合计：', 'Previous total: ')) + '<strong>' + escape(formatHours(report.previousTotal)) + '</strong></p>';
        } else {
          summary += '<div class="message warning">' + escape(tr('请先填写带进这个年度的 Previous 时数。没有带进来的时数就填 0，再生成 PDF。', 'Not confirmed — generation blocked.')) + '</div>';
        }
        const lines = (report.lines || []).map(line => '<tr>'
          + '<td data-label="' + escape(tr('日期', 'Date')) + '">' + escape(line.date || '') + '</td>'
          + '<td data-label="' + escape(tr('活动', 'Activity')) + '">' + escape(line.activityName || '') + '</td>'
          + '<td data-label="' + escape(tr('小时', 'Hours')) + '" class="svc-num">' + escape(formatHours(line.hours)) + '</td>'
          + '</tr>').join('');
        summary += tableWrap([tr('日期', 'Date'), tr('活动', 'Activity'), tr('小时', 'Hours')], lines, tr('本年度没有勤务明细。', 'No duty lines in this year.'))
          + '<p>' + escape(tr('小计 ', 'Subtotal ')) + escape(String(report.year)) + '：<strong>' + escape(formatHours(report.subtotal)) + '</strong>'
          + ' · ' + escape(tr('累计', 'Cumulative')) + '：<strong>' + escape(formatHours(report.cumulative)) + '</strong></p>';
        summary += '<div class="toolbar">'
          + '<button type="button" class="button primary" data-duty-report-preview="1">' + escape(tr('预览 PDF', 'Preview PDF')) + '</button>'
          + '<button type="button" class="button" data-duty-report-download="1">' + escape(tr('下载 PDF', 'Download PDF')) + '</button>'
          + '</div>';
        if (canAttachService) {
          const apps = state.services.filter(app => app && String(app.memberId) === String(report.member ? report.member.id : ''));
          const appItems = apps.map(app => ({
            value: app.id,
            label: [app.reference || app.id, app.applicant && app.applicant.name ? app.applicant.name : '', app.year]
              .map(part => String(part == null ? '' : part)).filter(part => part !== '').join(' · ')
          }));
          summary += '<div class="toolbar">'
            + labelled(tr('Service 申请', 'Service application'), '<select id="duty-report-attach-app">' + optionList(appItems, '', tr('（选择申请）', '(choose an application)')) + '</select>')
            + '<button type="button" class="button primary" data-duty-report-attach="1">' + escape(tr('附入 Service 申请', 'Attach to Service application')) + '</button>'
            + '</div>'
            + '<p class="hint">' + escape(tr('生成的 Duty PDF 会附入选中的 Service 申请；手工上传的旧附件仍会保留。', 'The generated Duty PDF is attached to the chosen Service application; old manually uploaded attachments are kept.')) + '</p>';
        }
      } else {
        summary = '<p class="muted">' + escape(tr('选择学员和年度后载入报表。', 'Pick a member and a year, then load the report.')) + '</p>';
      }
      return '<section class="card duty-card"><h3>' + escape(tr('生成个人 Duty Record', 'Generate a personal Duty Record')) + '</h3>'
        + '<p class="hint">' + escape(tr('选学员和年份，查看当年的值勤记录和 Previous。可预览 PDF，或下载申请用的文件。', 'Choose a cadet and year to review duty entries and Previous hours, preview the PDF, or download the application files.')) + '</p>'
        + '<div class="toolbar">'
        + labelled(tr('学员', 'Member'), '<select id="duty-report-member">' + memberOptions(state.reportMemberId) + '</select>', true)
        + labelled(tr('报表年度', 'Year'), '<select id="duty-report-year">' + optionList(reportYearOptions().map(y => ({ value: y, label: y })), state.reportYear, tr('（选择年度）', '(choose a year)')) + '</select>', true)
        + '<button type="button" class="button primary" data-duty-report-load="1">' + escape(tr('载入', 'Load')) + '</button>'
        + '</div>'
        + summary + '</section>';
    }
    function importAreaHtml() {
      const general = state.importGeneralErrors.map(message => '<div class="message error">' + escape(message) + '</div>').join('');
      const progress = state.importProgress;
      const pending = progress
        ? '<div class="message" role="status"><progress max="' + progress.total + '" value="' + progress.done + '"></progress> '
          + escape(tr('导入中：第 ', 'Importing batch ') + progress.batch + ' / ' + progress.batches + tr(' 批，已完成 ', ', done ') + progress.done + ' / ' + progress.total + tr(' 行。请不要关闭或 reload 页面。', ' rows. Do not close or reload this page.'))
          + (progress.slow ? ' ' + escape(tr('这一批超过 60 秒，服务器仍在处理，请继续等候。', 'This batch has taken over 60 seconds; the server is still working, please keep waiting.')) : '')
          + '</div>'
        : state.importFailure ? '<div class="message error">' + escape(state.importFailure) + '</div>' : '';
      const lowPrevious = state.importMode === 'previous' ? state.importRows.filter(row => {
        const hours = Number(row.hours);
        return row.memberId && Number.isFinite(hours) && legacyInfo(row.memberId, row.year).before > hours;
      }) : [];
      const legacyWarning = lowPrevious.length
        ? '<div class="message warning">' + escape(tr('注意：以下 ' + lowPrevious.length + ' 行的 Previous 比旧系统 Annual Duty 记录少，导入后 SSS 只会按这个较小的数字计算：', 'Warning: ' + lowPrevious.length + ' row(s) have Previous below the old Annual Duty record. After import, SSS will use the lower number:'))
          + '<ul>' + lowPrevious.slice(0, 20).map(row => '<li>' + escape(memberName(row.memberId) + ' · ' + row.year + ' · Previous ' + formatHours(row.hours) + ' h / ' + tr('旧记录', 'old record') + ' ' + formatHours(legacyInfo(row.memberId, row.year).before) + ' h') + '</li>').join('') + '</ul></div>'
        : '';
      if (!state.importRows.length) {
        return general + pending + '<p class="muted">' + escape(tr('选择 .xlsx 文件后会先显示预览，确认无误再导入。', 'Pick an .xlsx file to see a preview first — import only when everything looks right.')) + '</p>'
          + '<div class="toolbar"><button type="button" class="button primary" data-duty-import-commit="1" disabled>' + escape(tr('确认导入', 'Import')) + '</button></div>';
      }
      const rows = state.importRows.map(row => {
        const statusText = row.status === 'ok' ? '✓' : row.status === 'done' ? tr('✓ 已导入', '✓ Imported') : row.status === 'skip' ? tr('已存在（跳过）', 'Already saved (skip)') : row.status === 'ambiguous' ? '重名' : row.status === 'dup' ? '重复' : '无效行';
        const parts = state.importMode === 'previous'
          ? [row.display.member, row.display.year, row.display.hours, row.display.note]
          : [row.display.member, row.display.activity, row.display.date, row.display.hours, row.display.note];
        const values = parts.map(part => String(part == null ? '' : part)).filter(part => part !== '').join(' · ');
        return '<tr><td data-label="' + escape(tr('行', 'Row')) + '" class="svc-num">' + escape(String(row.__excelRow)) + '</td>'
          + '<td data-label="' + escape(tr('内容', 'Values')) + '">' + escape(values) + '</td>'
          + '<td data-label="' + escape(tr('状态', 'Status')) + '">' + escape(statusText) + (row.message ? ' — ' + escape(row.message) : '') + '</td></tr>';
      }).join('');
      const ready = !state.importPending && state.importPreviewOk && state.importRows.every(importRowFine) && state.importRows.some(row => row.status === 'ok');
      const resume = state.importRows.some(row => row.status === 'done');
      const remaining = state.importRows.filter(row => row.status === 'ok').length;
      const batchNote = remaining > importBatchRows()
        ? '<p class="hint">' + escape(tr('共 ', '') + remaining + tr(' 行，会自动分成 ', ' rows will be sent in ') + Math.ceil(remaining / importBatchRows()) + tr(' 批导入，每批最多 ', ' batches of up to ') + importBatchRows() + tr(' 行。', ' rows.')) + '</p>'
        : '';
      return general + pending + legacyWarning + batchNote + tableWrap([tr('行', 'Row'), tr('内容', 'Values'), tr('状态', 'Status')], rows, '—')
        + '<div class="toolbar">'
        + '<button type="button" class="button primary" data-duty-import-commit="1"' + (ready ? '' : ' disabled') + '>' + escape(resume ? tr('继续导入剩下 ', 'Continue import: ') + remaining + tr(' 行', ' rows left') : tr('确认导入', 'Import')) + '</button>'
        + (progress ? '<span class="hint" role="status"><progress max="' + progress.total + '" value="' + progress.done + '"></progress> ' + escape(progress.done + ' / ' + progress.total + tr(' 行，第 ', ' rows, batch ') + progress.batch + ' / ' + progress.batches + tr(' 批', '')) + '</span>' : '')
        + '<span class="hint">' + escape(tr('状态：✓ 可导入 / 已存在（跳过）/ 重名 / 重复 / 无效行。有错误的行不能导入。', 'Status: ✓ ready / already saved (skip) / duplicate name / duplicate row / invalid row. Rows with errors cannot be imported.')) + '</span>'
        + '</div>';
    }
    function rankingRows() {
      const totals = new Map();
      state.records.filter(row => String(row.year) === state.rankingYear).forEach(row => {
        const current = totals.get(row.memberId) || { memberId: row.memberId, hours: 0, count: 0 };
        current.hours += Number(row.hours);
        current.count++;
        totals.set(row.memberId, current);
      });
      const rows = [...totals.values()].map(row => ({ ...row, hours: Number(formatHours(row.hours)) })).sort((a, b) => b.hours - a.hours || memberName(a.memberId).localeCompare(memberName(b.memberId)));
      return rows.map((row, index) => {
        row.rank = index && row.hours === rows[index - 1].hours ? rows[index - 1].rank : index + 1;
        return row;
      });
    }
    function dashboardHtml() {
      const rows = rankingRows();
      const max = rows.reduce((m, row) => Math.max(m, row.hours), 0) || 1;
      return '<section class="duty-list-head"><h3>' + escape(tr('勤务时数排名', 'Duty Hours Ranking')) + '</h3></section>'
        + '<p class="hint duty-hint">' + escape(tr('按 ' + state.rankingYear + ' 年已登记的 Duty 时数排名。Previous 和秘书填写的年度时数另计。', 'Ranked by hours logged in ' + state.rankingYear + '. Previous and Secretary-entered annual totals are separate.')) + '</p>'
        + (rows.length ? '<div class="card duty-list duty-rank">' + rows.map(row => '<div class="duty-item">'
          + '<span class="duty-rank-no' + (row.rank <= 3 ? ' top' : '') + '">' + row.rank + '</span>'
          + '<div class="duty-item-main"><strong>' + escape(memberName(row.memberId)) + '</strong>'
          + '<small>' + escape(tr(row.count + ' 次 Duty', row.count + ' duty entries')) + '</small>'
          + '<span class="duty-bar"><span style="width:' + Math.max(4, Math.round(row.hours / max * 100)) + '%"></span></span></div>'
          + '<span class="duty-item-hours">' + formatHours(row.hours) + ' h</span></div>').join('') + '</div>'
          : (root.KPTGuide ? root.KPTGuide.emptyHtml(tr('这个年度还没有 Duty 记录。按下面的按钮加第一场 Duty（也可以在「导入导出」用 Excel 一次过加）。', 'No Duty records for this year yet. Add the first Duty below (or upload Excel under Import & export).'), tr('加第一场 Duty', 'Add the first Duty'), { 'data-duty-tab': 'log' })
            : '<div class="card"><p class="empty-state">' + escape(tr('这个年度还没有勤务记录。到「登记」加一场 Duty，或到「导入导出」上传 Excel。', 'No duty records for this year. Log one under Log, or upload Excel under Import & export.')) + '</p></div>'));
    }
    function statsHtml() {
      const rows = rankingRows();
      const sum = rows.reduce((total, row) => total + row.hours, 0);
      const missing = missingPrevious(state.rankingYear).length;
      return '<div class="duty-top">'
        + '<label class="duty-year"><span>' + escape(tr('年度', 'Year')) + '</span><select id="duty-ranking-year">' + optionList(reportYearOptions().map(value => ({ value, label: value })), state.rankingYear) + '</select></label>'
        + '<div class="duty-stats">'
        + '<div class="duty-stat"><span class="duty-stat-value">' + formatHours(sum) + '</span><small>' + escape(tr('总时数', 'Total hours')) + '</small></div>'
        + '<div class="duty-stat"><span class="duty-stat-value">' + rows.length + '</span><small>' + escape(tr('有 Duty 的人', 'Members with Duty')) + '</small></div>'
        + '<button type="button" class="duty-stat' + (missing ? ' warn' : ' ok') + '" data-duty-goto-missing="1"><span class="duty-stat-value">' + missing + '</span><small>' + escape(missing ? tr('还没填 Previous →', 'Missing Previous →') : tr('Previous 都填了 ✓', 'Previous all done ✓')) + '</small></button>'
        + '</div></div>';
    }
    function exportDutyWorkbook(template) {
      if (template) return root.KPTWorkbook.downloadDutyRecordTemplate({ Members: state.members, Activities: state.activities });
      const xlsx = root.XLSX;
      const data = [['Activity', 'Member', 'Date', 'Hours', 'Note']];
      state.records.filter(row => String(row.year) === state.rankingYear).forEach(row => {
        const member = memberById(row.memberId);
        data.push([activityName(row.activityId),
          member ? memberOptionLabel(member) : memberName(row.memberId), row.date, Number(row.hours), row.note || '']);
      });
      const sheet = xlsx.utils.aoa_to_sheet(data);
      sheet['!cols'] = [34, 28, 15, 12, 36].map(wch => ({ wch }));
      const workbook = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(workbook, sheet, 'Duty Records');
      xlsx.writeFile(workbook, 'TCCD-Duty-Records-' + state.rankingYear + '.xlsx');
    }

    function importSectionHtml() {
      return '<section class="card duty-card"><h3>' + escape(tr('导入导出 · Duty Record', 'Import & export · Duty Record')) + '</h3>'
        + '<div class="toolbar">'
        + '<button type="button" class="button" data-duty-export="template">' + escape(tr('下载 Excel 模板', 'Download Excel template')) + '</button>'
        + '<button type="button" class="button" data-duty-export="records">' + escape(tr('导出 ' + state.rankingYear + ' 年明细', 'Export ' + state.rankingYear + ' records')) + '</button>'
        + '</div><p class="hint">' + escape(tr('每位学员每次 Duty 填一行。Activity 直接填活动名称，校外活动也可以。日期另填 Date，例如 2026-03-14。', 'Enter one cadet per duty entry. Type the activity name, including external activities. Enter the date separately, e.g. 2026-03-14.')) + '</p>'
        + (canAttachService ? labelled(tr('导入类型', 'Import type'), '<select id="duty-import-mode"' + (state.importPending ? ' disabled' : '') + '>' + optionList([
          { value: 'records', label: 'Duty Record' }, { value: 'previous', label: 'Previous' }
        ], state.importMode) + '</select>') : '')
        + (state.importMode === 'previous' ? '<p class="hint">Member, Report Year, Hours, Note</p>' : '')
        + labelled(tr('Excel 文件（.xlsx）', 'Excel file (.xlsx)'), '<input id="duty-import-file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"' + (state.importPending ? ' disabled' : '') + '>')
        + '<div id="duty-import-area">' + importAreaHtml() + '</div></section>';
    }

    // Keep what was typed when the page redraws (search, picking members, year change).
    function readEventForm() {
      const get = id => { const el = container.querySelector(id); return el ? String(el.value == null ? '' : el.value).trim() : null; };
      const activity = get('#duty-ev-activity');
      if (activity === null) return;
      state.ev.activity = activity;
      state.ev.date = get('#duty-ev-date');
      state.ev.hours = get('#duty-ev-hours');
      state.ev.note = get('#duty-ev-note');
      container.querySelectorAll('[data-duty-picked-hours]').forEach(input => {
        const p = state.ev.picked.find(item => String(item.memberId) === input.getAttribute('data-duty-picked-hours'));
        if (p) p.hours = String(input.value).trim();
      });
    }
    function keepPrevForm() {
      if (!container.querySelector('#duty-prev-member')) return;
      const values = readPrevForm();
      if (state.editPrev) Object.assign(state.editPrev, values);
      else if (values.memberId || values.hours || values.note) state.prevDraft = values;
    }
    // render(true) keeps typed values (search, year, tab, reload); plain render() after a save/edit starts clean.
    function render(keep) {
      if (keep) { readEventForm(); keepPrevForm(); }
      const tabs = dutyTabs();
      const body = state.tab === 'log' ? recSectionHtml()
        : state.tab === 'previous' ? prevSectionHtml()
        : state.tab === 'report' ? reportSectionHtml()
        : state.tab === 'import' ? importSectionHtml()
        : dashboardHtml();
      container.innerHTML = '<div class="svc-admin duty-workspace duty-v2" id="duty-workspace">'
        + '<div id="duty-notice" class="message" role="status" aria-live="polite"></div>'
        + guideHtml()
        + statsHtml()
        + '<div class="duty-tabs" role="tablist" aria-label="Duty Record">'
        + tabs.map(([key, label]) => '<button type="button" role="tab" class="chip' + (state.tab === key ? ' active' : '') + '" aria-pressed="' + (state.tab === key) + '" data-duty-tab="' + key + '">' + escape(label)
          + (key === 'previous' && missingPrevious(state.rankingYear).length ? ' <span class="duty-dot" aria-hidden="true"></span>' : '') + '</button>').join('')
        + (showAnnualDuty ? '<button type="button" class="chip duty-annual-chip" data-action="navigate" data-id="Duty" title="' + escape(tr('旧的年度总时数（Duty Record 之前）', 'Old yearly totals (before Duty Record)')) + '">' + escape(annualDutyLabel()) + '</button>' : '')
        + '</div>'
        + '<div class="duty-body">' + body + '</div>'
        + '</div>';
      bind();
    }
    function renderImportPreview() {
      const host = container.querySelector('#duty-import-area');
      if (host) host.innerHTML = importAreaHtml();
      bindImportArea();
    }
    function bindImportArea() {
      const commit = container.querySelector('[data-duty-import-commit]');
      if (commit) commit.addEventListener('click', () => commitImport(commit));
    }
    function scrollToForm(id) {
      const el = container.querySelector(id);
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
    function bind() {
      const on = (selector, handler) => container.querySelectorAll(selector).forEach(btn => btn.addEventListener('click', () => handler(btn)));
      on('[data-duty-tab]', btn => {
        if (busy || state.tab === btn.dataset.dutyTab) return;
        if (state.dirty && !root.confirm(tr('离开后会失去未保存的修改。继续？', 'Discard unsaved changes and switch tabs?'))) return;
        if (state.dirty) { state.ev = { activity: '', date: '', hours: '', note: '', search: '', picked: [] }; state.prevDraft = null; state.editPrev = null; state.editRec = null; }
        state.dirty = false;
        state.tab = btn.dataset.dutyTab;
        state.longOnly = false;
        render();
      });
      const rankingYear = container.querySelector('#duty-ranking-year');
      if (rankingYear) rankingYear.addEventListener('change', () => { state.rankingYear = rankingYear.value; render(true); });
      on('[data-duty-export]', btn => operate(btn, '', () => exportDutyWorkbook(btn.dataset.dutyExport === 'template')));
      on('[data-duty-prev-save]', btn => savePrev(btn));
      ['#duty-prev-member', '#duty-prev-year'].forEach(selector => {
        const el = container.querySelector(selector);
        if (el) el.addEventListener('change', refreshLegacyHint);
      });
      const legacyBox = container.querySelector('#duty-prev-legacy');
      const legacyUse = legacyBox && legacyBox.querySelector('[data-duty-prev-use-legacy]');
      const legacyHours = container.querySelector('#duty-prev-hours');
      if (legacyUse && legacyHours) legacyUse.addEventListener('click', () => { legacyHours.value = legacyUse.getAttribute('data-duty-prev-use-legacy'); state.dirty = true; });
      on('[data-duty-prev-cancel]', () => { state.editPrev = null; state.prevDraft = null; container.querySelectorAll('#duty-prev-member, #duty-prev-hours, #duty-prev-note').forEach(el => { el.value = ''; }); state.dirty = false; render(); });
      on('[data-duty-prev-edit]', btn => {
        const row = state.previous.find(item => String(item.id) === btn.getAttribute('data-duty-prev-edit'));
        if (!row) return;
        state.editPrev = { id: row.id, version: row.version, memberId: row.memberId, year: row.year, hours: row.hours, note: row.note || '' };
        state.dirty = false;
        render();
        scrollToForm('#duty-prev-form');
      });
      on('[data-duty-prev-del]', btn => {
        const row = state.previous.find(item => String(item.id) === btn.getAttribute('data-duty-prev-del'));
        if (row) removePrev(btn, row);
      });
      on('[data-duty-rec-save]', btn => saveRec(btn));
      // ----- V2 controls (Owner 2026-12-18) -----
      const searchBox = (id, key) => {
        const el = container.querySelector(id);
        if (!el) return;
        el.addEventListener('input', () => {
          state[key] = el.value;
          render(true);
          const again = container.querySelector(id);
          if (again) { again.focus(); const end = again.value.length; try { again.setSelectionRange(end, end); } catch (error) { /* search inputs may refuse */ } }
        });
      };
      searchBox('#duty-rec-search', 'recSearch');
      searchBox('#duty-prev-search', 'prevSearch');
      const evSearch = container.querySelector('#duty-ev-search');
      if (evSearch) evSearch.addEventListener('input', () => { state.ev.search = evSearch.value; refreshPicker(); });
      const evHours = container.querySelector('#duty-ev-hours');
      if (evHours) evHours.addEventListener('change', () => {
        // New default hours: members still on the old default follow it.
        const old = state.ev.hours;
        readEventForm();
        state.ev.hours = String(evHours.value).trim();
        state.ev.picked.forEach(p => { if (p.hours === '' || p.hours === old) p.hours = state.ev.hours; });
        refreshPicker();
      });
      const evBox = container.querySelector('#duty-rec-form');
      if (evBox && !state.editRec) {
        evBox.addEventListener('change', event => {
          const t = event.target;
          if (t && t.hasAttribute && t.hasAttribute('data-duty-pick')) {
            readEventForm();
            const id = t.getAttribute('data-duty-pick');
            if (t.checked) { if (pickedIds().indexOf(id) < 0) state.ev.picked.push({ memberId: id, hours: state.ev.hours || '' }); }
            else state.ev.picked = state.ev.picked.filter(p => String(p.memberId) !== id);
            refreshPicker();
          } else if (t && t.hasAttribute && t.hasAttribute('data-duty-picked-hours')) {
            readEventForm();
            const count = container.querySelector('#duty-ev-count');
            if (count) count.textContent = eventCountText();
          }
        });
        evBox.addEventListener('click', event => {
          const t = event.target && event.target.closest ? event.target.closest('[data-duty-unpick]') : null;
          if (!t) return;
          readEventForm();
          state.ev.picked = state.ev.picked.filter(p => String(p.memberId) !== t.getAttribute('data-duty-unpick'));
          refreshPicker();
        });
      }
      on('[data-duty-ev-clear]', () => { state.ev = { activity: '', date: '', hours: '', note: '', search: '', picked: [] }; container.querySelectorAll('#duty-ev-activity, #duty-ev-date, #duty-ev-hours, #duty-ev-note').forEach(el => { el.value = ''; }); state.dirty = false; render(); });
      on('[data-duty-goto-long]', () => {
        if (busy) return;
        if (state.dirty && !root.confirm(tr('离开后会失去未保存的修改。继续？', 'Discard unsaved changes and switch tabs?'))) return;
        state.dirty = false;
        state.tab = 'log';
        state.longOnly = true;
        render();
        const box = container.querySelector('.duty-long-filter');
        if (box && box.scrollIntoView) box.scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
      on('[data-duty-long-off]', () => { state.longOnly = false; render(true); });
      on('[data-duty-goto-missing]', () => {
        if (busy) return;
        if (state.dirty && !root.confirm(tr('离开后会失去未保存的修改。继续？', 'Discard unsaved changes and switch tabs?'))) return;
        state.dirty = false;
        state.tab = 'previous';
        render();
        const box = container.querySelector('#duty-missing') || container.querySelector('#duty-prev-form');
        if (box && box.scrollIntoView) box.scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
      on('[data-duty-prev-fill]', btn => {
        state.editPrev = null;
        state.prevDraft = { memberId: btn.getAttribute('data-duty-prev-fill'), year: state.rankingYear, hours: '', note: '' };
        render();
        refreshLegacyHint();
        const form = container.querySelector('#duty-prev-form');
        if (form && form.scrollIntoView) form.scrollIntoView({ block: 'start', behavior: 'smooth' });
        const hours = container.querySelector('#duty-prev-hours');
        if (hours) hours.focus({ preventScroll: true });
      });
      on('[data-duty-rec-cancel]', () => { state.editRec = null; state.dirty = false; render(); });
      on('[data-duty-rec-edit]', btn => {
        const row = state.records.find(item => String(item.id) === btn.getAttribute('data-duty-rec-edit'));
        if (!row) return;
        state.editRec = { id: row.id, version: row.version, memberId: row.memberId, activityId: row.activityId, date: row.date, hours: row.hours, note: row.note || '' };
        state.dirty = false;
        render();
        scrollToForm('#duty-rec-form');
      });
      on('[data-duty-rec-del]', btn => {
        const row = state.records.find(item => String(item.id) === btn.getAttribute('data-duty-rec-del'));
        if (row) removeRec(btn, row);
      });
      on('[data-duty-report-load]', btn => loadReport(btn));
      on('[data-duty-report-preview]', btn => previewPdf(btn));
      on('[data-duty-report-download]', btn => downloadPdf(btn));
      on('[data-duty-report-attach]', btn => attachService(btn));
      const modeEl = container.querySelector('#duty-import-mode');
      if (modeEl) modeEl.addEventListener('change', () => {
        if (busy) { modeEl.value = state.importMode; return; }
        state.importMode = modeEl.value;
        state.importRows = [];
        state.importPreviewOk = false;
        state.importGeneralErrors = [];
        render();
      });
      const fileEl = container.querySelector('#duty-import-file');
      if (fileEl) fileEl.addEventListener('change', () => {
        const file = fileEl.files && fileEl.files[0];
        fileEl.value = '';
        if (file) parseImport(file);
      });
      bindImportArea();
    }
    // Unsaved-edit tracking for the two add/edit forms (polling safety).
    container.addEventListener('input', event => {
      const target = event.target;
      if (target && typeof target.closest === 'function' && target.closest('#duty-prev-form, #duty-rec-form') && target.type !== 'search') state.dirty = true;
    });

    render();
    load();
    return {
      isDirty: () => state.dirty || state.importPending,
      isImporting: () => state.importPending,
      refresh: () => load()
    };
  }

  root.KPTDutyUI = {
    renderDutyWorkspace: renderDutyWorkspace,
    dutyTabs: dutyTabs,
    annualDutyLabel: annualDutyLabel,
    parseDutySheet: parseDutySheet
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KPTDutyUI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
