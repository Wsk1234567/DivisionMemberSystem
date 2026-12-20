(function (root) {
  'use strict';
  // Treasurer "Annual Finance" page (Owner 2026-12-20). Built for a Treasurer who
  // learns slowly: one big number on top, numbered sections, one main button each,
  // a 2-step "add" sheet. Data comes from KPT.annualFinanceStatement (domain.js).
  //   ① Activity accounts — Approved activity finance books, added by themselves
  //   ② Lines the Treasurer adds herself (free text, may belong to an activity)
  //   ③ Division assets (what the division owns)
  //   ④ Statement = the approved Excel layout; download PDF / Excel

  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const rm = value => 'RM ' + (Math.round((Number(value) || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signedRm = value => (Number(value) < 0 ? '− ' : '') + rm(Math.abs(Number(value) || 0));
  const klToday = () => new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).slice(0, 10);
  const klYear = () => Number(klToday().slice(0, 4)) || new Date().getFullYear();

  let selectedYear = 0;
  let sheet = null; // { type: 'entry'|'asset', step, kind, row }

  function render(host, ctx) {
    if (!host) return;
    const KPT = root.KPT;
    const L = ctx.lang || ((en) => en);
    if (!selectedYear) selectedYear = klYear();
    const state = ctx.state();
    const statement = KPT.annualFinanceStatement(state, selectedYear);
    const books = (state.FinBooks || []).filter(book => !book.archived);
    const bookName = id => { const book = books.find(row => row.id === id); return book ? (book.activityName || 'Activity') : ''; };

    const yearBar = '<div class="af-year" role="group" aria-label="' + escape(L('Year', '年份')) + '">'
      + '<button type="button" class="button small" data-af="year" data-dir="-1" aria-label="' + escape(L('Previous year', '上一年')) + '">‹</button>'
      + '<strong>' + selectedYear + '</strong>'
      + '<button type="button" class="button small" data-af="year" data-dir="1" aria-label="' + escape(L('Next year', '下一年')) + '"' + (selectedYear >= klYear() + 1 ? ' disabled' : '') + '>›</button></div>';

    const summary = '<section class="card af-summary">'
      + '<div class="af-summary-main"><small>' + escape(L('Money left this year (Surplus)', '今年剩下的钱 (Surplus)')) + '</small>'
      + '<div class="af-big' + (statement.surplus < 0 ? ' af-neg' : '') + '">' + escape(signedRm(statement.surplus)) + '</div></div>'
      + '<div class="af-summary-pair"><div><small>' + escape(L('Income', '收入')) + '</small><strong class="af-in">+ ' + escape(rm(statement.totalIncome)) + '</strong></div>'
      + '<div><small>' + escape(L('Expense', '开销')) + '</small><strong class="af-out">− ' + escape(rm(statement.totalExpense)) + '</strong></div></div>'
      + '</section>';

    const waiting = statement.waiting.length ? '<section class="card af-waiting"><div class="af-head"><span class="af-badge" aria-hidden="true">!</span><h2>' + escape(L('Waiting for your Approve', '等你 Approve')) + ' (' + statement.waiting.length + ')</h2></div>'
      + '<p class="muted">' + escape(L('The OC has checked these activity accounts. After you Approve, they go into the annual account by themselves.', 'OC 已经检查好这些活动的账。你 Approve 之后，它们会自己加进年度账。')) + '</p>'
      + statement.waiting.map(book => '<div class="af-row"><div class="af-row-text"><strong>' + escape(book.activityName) + '</strong><small>' + escape(L('Income', '收入')) + ' ' + escape(rm(book.income)) + ' · ' + escape(L('Expense', '开销')) + ' ' + escape(rm(book.expense)) + '</small></div>'
        + '<div class="af-row-tools"><button type="button" class="button small" data-action="financeOpenBook" data-id="' + escape(book.bookId) + '">' + escape(L('Open', '打开看')) + '</button>'
        + '<button type="button" class="button small primary" data-action="finApprove" data-id="' + escape(book.bookId) + '">' + escape(L('Approve, add to annual account', 'Approve，加进年度账')) + '</button></div></div>').join('')
      + '</section>' : '';

    const approvedRows = statement.approved.length
      ? statement.approved.map(book => '<div class="af-row"><div class="af-row-text"><strong>' + escape(book.activityName) + '</strong><small>' + escape(L('Approved · added by itself', '已 Approve · 自动加进来')) + '</small></div><div class="af-amounts"><span class="af-in">+ ' + escape(rm(book.income)) + '</span><span class="af-out">− ' + escape(rm(book.expense)) + '</span></div></div>').join('')
      : '<p class="af-empty">' + escape(L('No approved activity account for ' + selectedYear + ' yet. When you Approve one, it shows here.', selectedYear + ' 年还没有 Approve 的活动账。你 Approve 之后会出现在这里。')) + '</p>';
    const section1 = '<section class="card"><div class="af-head"><span class="af-no">1</span><h2>' + escape(L('Activity accounts (automatic)', '活动的账（自动）')) + '</h2></div>' + approvedRows + '</section>';

    const entryRows = statement.entries.length
      ? statement.entries.map(entry => {
        const income = entry.kind === 'Income';
        const meta = [entry.date || String(entry.year), entry.bookId ? L('Belongs to ', '属于 ') + bookName(entry.bookId) : ''].filter(Boolean).join(' · ');
        return '<div class="af-row"><div class="af-row-text"><strong>' + escape(entry.description) + '</strong><small>' + escape(meta) + '</small></div>'
          + '<div class="af-amounts"><span class="' + (income ? 'af-in">+ ' : 'af-out">− ') + escape(rm(entry.amount)) + '</span></div>'
          + '<div class="af-row-tools"><button type="button" class="button small" data-af="editEntry" data-id="' + escape(entry.id) + '">' + escape(L('Edit', '改')) + '</button>'
          + '<button type="button" class="button small danger" data-af="removeEntry" data-id="' + escape(entry.id) + '">' + escape(L('Delete', '删除')) + '</button></div></div>';
      }).join('')
      : '<p class="af-empty">' + escape(L('Nothing added yet. Use the button below for money the activities did not record, e.g. membership fees or something an OT forgot.', '还没有。活动账没有的钱（例如会费，或 OT 漏掉的东西），按下面的按钮加。')) + '</p>';
    const section2 = '<section class="card"><div class="af-head"><span class="af-no">2</span><h2>' + escape(L('Added by you', '你自己加的')) + '</h2></div>' + entryRows
      + '<button type="button" class="button primary af-wide" data-af="addEntry">+ ' + escape(L('Add income / expense', '加一笔收入 / 开销')) + '</button></section>';

    const allAssets = (state.divisionAssets || []).slice().sort((a, b) => (Number(a.yearAcquired) || 0) - (Number(b.yearAcquired) || 0) || String(a.item).localeCompare(String(b.item)));
    const assetRows = allAssets.length
      ? allAssets.map(asset => '<div class="af-row"><div class="af-row-text"><strong>' + escape(asset.item) + '</strong><small>' + escape(L('Quantity ', '数量 ') + asset.quantity + (asset.yearAcquired ? ' · ' + L('since ', '') + asset.yearAcquired + L('', ' 年买的') : '')) + '</small></div>'
        + '<div class="af-row-tools"><button type="button" class="button small" data-af="editAsset" data-id="' + escape(asset.id) + '">' + escape(L('Edit', '改')) + '</button>'
        + '<button type="button" class="button small danger" data-af="removeAsset" data-id="' + escape(asset.id) + '">' + escape(L('Delete', '删除')) + '</button></div></div>').join('')
      : '<p class="af-empty">' + escape(L('No assets listed yet. Add the things the division owns, e.g. tents or stretchers.', '还没有资产。把 division 有的东西加进来，例如帐篷、担架。')) + '</p>';
    const section3 = '<section class="card"><div class="af-head"><span class="af-no">3</span><h2>' + escape(L('Division assets', 'Division 资产')) + '</h2></div>'
      + '<p class="muted">' + escape(L('Things the division owns. This list is printed under the account.', 'Division 拥有的东西。这个清单会印在账目下面。')) + '</p>' + assetRows
      + '<button type="button" class="button af-wide" data-af="addAsset">+ ' + escape(L('Add asset', '加资产')) + '</button></section>';

    const lineRows = (lines, total, totalLabel) => (lines.length ? lines : [{ label: '', amount: null }]).map(line => '<div class="af-st-row"><span>' + escape(line.label) + '</span><span>' + (line.amount == null ? '' : escape(root.KPTAnnualFinanceDoc ? root.KPTAnnualFinanceDoc.moneyText(line.amount) : line.amount)) + '</span><span></span></div>').join('')
      + '<div class="af-st-row af-st-total"><span>' + escape(totalLabel) + '</span><span></span><span>' + escape(root.KPTAnnualFinanceDoc ? root.KPTAnnualFinanceDoc.moneyText(total) : total) + '</span></div>';
    const docs = root.KPTAnnualFinanceDoc;
    const preview = '<div class="af-paper" aria-label="' + escape(L('Statement preview', 'Statement 预览')) + '">'
      + '<div class="af-paper-head">' + (docs ? '<img src="' + docs.logoDataUrl() + '" alt="St John logo">' : '') + '<div>' + (docs ? docs.HEADER_LINES : []).map(line => '<div>' + escape(line) + '</div>').join('') + '</div></div>'
      + '<div class="af-paper-title">ANNUAL INCOME AND EXPENSE ' + selectedYear + '</div>'
      + '<div class="af-st"><div class="af-st-row af-st-th"><span>Description</span><span>Amount (RM)</span><span>Total (RM)</span></div>'
      + '<div class="af-st-row af-st-sec"><span>INCOME</span><span></span><span></span></div>' + lineRows(statement.incomeLines, statement.totalIncome, 'TOTAL INCOME')
      + '<div class="af-st-row af-st-sec"><span>EXPENDITURE</span><span></span><span></span></div>' + lineRows(statement.expenseLines, statement.totalExpense, 'TOTAL EXPENDITURE')
      + '<div class="af-st-row af-st-surplus"><span>SURPLUS / (DEFICIT) FOR THE YEAR</span><span></span><span>' + escape(docs ? docs.moneyText(statement.surplus) : statement.surplus) + '</span></div></div>'
      + '<div class="af-paper-sub">LIST OF DIVISION ASSETS</div><div class="af-st af-st-assets"><div class="af-st-row af-st-th"><span>No.</span><span>Item</span><span>Quantity</span><span>Year acquired</span></div>'
      + (statement.assets.length ? statement.assets : [{}]).map((asset, index) => '<div class="af-st-row"><span>' + (statement.assets.length ? index + 1 : '') + '</span><span>' + escape(asset.item || '') + '</span><span>' + escape(asset.quantity == null ? '' : asset.quantity) + '</span><span>' + escape(asset.yearAcquired == null ? '' : asset.yearAcquired) + '</span></div>').join('') + '</div>'
      + '<div class="af-paper-sign"><div><strong>Prepared by:</strong><span></span><small>Name:<br>Designation: Treasurer<br>Date:</small></div><div><strong>Verified by:</strong><span></span><small>Name:<br>Designation: Chairman<br>Date:</small></div></div>'
      + '</div>';
    const section4 = '<section class="card"><div class="af-head"><span class="af-no">4</span><h2>Statement</h2></div>'
      + '<p class="muted">' + escape(L('This is what you submit. Check it, then download and print.', '这就是要交上去的。看一看，再下载、打印。')) + '</p>'
      + '<div class="af-downloads"><button type="button" class="button primary" data-af="pdf">' + escape(L('Download PDF', '下载 PDF')) + '</button><button type="button" class="button" data-af="excel">' + escape(L('Download Excel', '下载 Excel')) + '</button></div>'
      + preview + '</section>';

    host.innerHTML = '<div class="af">' + yearBar + summary + waiting + section1 + section2 + section3 + section4 + '</div>' + sheetHtml(state, statement, L);
    bind(host, ctx, statement);
    const dialog = host.querySelector('dialog.af-sheet');
    if (dialog && sheet && !dialog.open) { if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', ''); }
  }

  function sheetHtml(state, statement, L) {
    if (!sheet) return '';
    const close = '<button type="button" class="button small" data-af="close">' + escape(L('Cancel', '取消')) + '</button>';
    if (sheet.type === 'asset') {
      const row = sheet.row || {};
      return '<dialog class="af-sheet"><form data-af-form="asset" novalidate><div class="dialog-header"><h2>' + escape(row.id ? L('Edit asset', '改资产') : L('Add asset', '加资产')) + '</h2>' + close + '</div>'
        + '<div class="field"><label for="af-item">' + escape(L('Item', '东西')) + '</label><input id="af-item" name="item" maxlength="160" required value="' + escape(row.item || '') + '" placeholder="' + escape(L('e.g. Stretcher', '例如 Stretcher')) + '"></div>'
        + '<div class="af-two"><div class="field"><label for="af-qty">' + escape(L('Quantity', '数量')) + '</label><input id="af-qty" name="quantity" type="number" inputmode="numeric" min="1" step="1" value="' + escape(row.quantity || 1) + '"></div>'
        + '<div class="field"><label for="af-year">' + escape(L('Year acquired (optional)', '哪一年买的（可不填）')) + '</label><input id="af-year" name="yearAcquired" type="number" inputmode="numeric" min="1950" max="2100" value="' + escape(row.yearAcquired || '') + '"></div></div>'
        + '<p class="af-error" role="alert" hidden></p><div class="dialog-actions"><button type="submit" class="button primary af-wide">' + escape(L('Save', '保存')) + '</button></div></form></dialog>';
    }
    if (sheet.step === 1) {
      return '<dialog class="af-sheet"><div class="dialog-header"><h2>' + escape(L('Step 1 of 2 · Money in or out?', '第 1 步 / 共 2 步 · 钱进来还是钱出去？')) + '</h2>' + close + '</div>'
        + '<div class="af-choice"><button type="button" class="af-choice-btn af-choice-in" data-af="kind" data-kind="Income"><strong>+ ' + escape(L('Money in', '钱进来')) + '</strong><small>' + escape(L('Income, e.g. fees, donation, sales', '收入，例如会费、捐款、卖东西')) + '</small></button>'
        + '<button type="button" class="af-choice-btn af-choice-out" data-af="kind" data-kind="Expense"><strong>− ' + escape(L('Money out', '钱出去')) + '</strong><small>' + escape(L('Expense, e.g. buying things, transport', '开销，例如买东西、交通')) + '</small></button></div></dialog>';
    }
    const row = sheet.row || {};
    const income = sheet.kind === 'Income';
    const yearBooks = (state.FinBooks || []).filter(book => !book.archived && (row.bookId === book.id || root.KPT.finBookYear(state, book) === statement.year || !Number.isFinite(root.KPT.finBookYear(state, book))));
    const chip = (id, label) => '<label class="af-chip"><input type="radio" name="bookId" value="' + escape(id) + '"' + ((row.bookId || '') === id ? ' checked' : '') + '><span>' + escape(label) + '</span></label>';
    const defaultDate = row.id ? (row.date || '') : (statement.year === klYear() ? klToday() : '');
    return '<dialog class="af-sheet"><form data-af-form="entry" novalidate><div class="dialog-header"><h2>' + escape(L('Step 2 of 2 · ', '第 2 步 / 共 2 步 · ') + (income ? L('Money in', '钱进来') : L('Money out', '钱出去'))) + '</h2>' + close + '</div>'
      + (row.id ? '' : '<p><button type="button" class="button small" data-af="back">‹ ' + escape(L('Back', '回去')) + '</button></p>')
      + '<div class="field"><label for="af-desc">' + escape(L('What is it for?', '写什么？')) + '</label><input id="af-desc" name="description" maxlength="160" required value="' + escape(row.description || '') + '" placeholder="' + escape(income ? L('e.g. Membership fees', '例如 Membership fees') : L('e.g. Water for Sales Day', '例如 Water for Hari Jualan')) + '"><p class="hint">' + escape(L('Write in English or Malay: it is printed on the formal statement.', '请用英文或马来文写，因为会印在正式的账目上。')) + '</p></div>'
      + '<div class="af-two"><div class="field"><label for="af-amt">' + escape(L('Amount (RM)', '金额 (RM)')) + '</label><input id="af-amt" name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required value="' + escape(row.amount || '') + '" placeholder="0.00"></div>'
      + '<div class="field"><label for="af-date">' + escape(L('Date', '日期')) + '</label><input id="af-date" name="date" type="date" value="' + escape(defaultDate) + '"></div></div>'
      + '<div class="field"><label>' + escape(L('Belongs to which activity?', '属于哪个活动？')) + '</label><div class="af-chips">' + chip('', L('Not an activity', '不属于活动')) + yearBooks.map(book => chip(book.id, book.activityName || 'Activity')).join('') + '</div>'
      + '<p class="hint">' + escape(L('Pick an activity when an OT forgot it: it is added to that activity\'s line.', 'OT 漏掉的就选那个活动，会加进那个活动的那一行。')) + '</p></div>'
      + '<p class="af-error" role="alert" hidden></p><div class="dialog-actions"><button type="submit" class="button primary af-wide">' + escape(L('Save', '保存')) + '</button></div></form></dialog>';
  }

  function bind(host, ctx, statement) {
    const L = ctx.lang || ((en) => en);
    const state = ctx.state();
    const rerender = () => render(host, ctx);
    const closeSheet = () => { sheet = null; const dialog = host.querySelector('dialog.af-sheet'); if (dialog && dialog.open && dialog.close) dialog.close(); rerender(); };
    const dialog = host.querySelector('dialog.af-sheet');
    if (dialog) dialog.addEventListener('cancel', event => { event.preventDefault(); closeSheet(); });
    const apply = result => { if (result) ctx.onLists(result); };
    const write = async (request, message, undo) => {
      const result = await ctx.call(request);
      apply(result);
      sheet = null;
      rerender();
      if (undo) ctx.undo(message, undo); else ctx.notice(message);
      return result;
    };
    host.querySelectorAll('[data-af]').forEach(element => element.addEventListener('click', async event => {
      const name = element.dataset.af;
      const id = element.dataset.id;
      try {
        if (name === 'year') { selectedYear += Number(element.dataset.dir); rerender(); return; }
        if (name === 'addEntry') { sheet = { type: 'entry', step: 1, row: { year: selectedYear } }; rerender(); return; }
        if (name === 'kind') { sheet.kind = element.dataset.kind; sheet.step = 2; rerender(); return; }
        if (name === 'back') { sheet.step = 1; rerender(); return; }
        if (name === 'close') { closeSheet(); return; }
        if (name === 'editEntry') {
          const row = (state.annualFinance || []).find(item => item.id === id);
          if (!row) return;
          sheet = { type: 'entry', step: 2, kind: row.kind, row: Object.assign({}, row) }; rerender(); return;
        }
        if (name === 'addAsset') { sheet = { type: 'asset', row: {} }; rerender(); return; }
        if (name === 'editAsset') {
          const row = (state.divisionAssets || []).find(item => item.id === id);
          if (!row) return;
          sheet = { type: 'asset', row: Object.assign({}, row) }; rerender(); return;
        }
        if (name === 'removeEntry') {
          const row = (state.annualFinance || []).find(item => item.id === id);
          if (!row) return;
          const again = { kind: row.kind, description: row.description, amount: row.amount, date: row.date, year: row.year, bookId: row.bookId };
          await write({ action: 'annualFinRemove', id: row.id, version: row.version }, L('Deleted: ', '删除了：') + row.description,
            async () => apply(await ctx.call({ action: 'annualFinSave', entry: again })));
          return;
        }
        if (name === 'removeAsset') {
          const row = (state.divisionAssets || []).find(item => item.id === id);
          if (!row) return;
          const again = { item: row.item, quantity: row.quantity, yearAcquired: row.yearAcquired };
          await write({ action: 'assetRemove', id: row.id, version: row.version }, L('Deleted: ', '删除了：') + row.item,
            async () => apply(await ctx.call({ action: 'assetSave', asset: again })));
          return;
        }
        if (name === 'pdf' || name === 'excel') {
          const docs = root.KPTAnnualFinanceDoc;
          if (!docs) throw new Error(L('Download tools are not loaded. Reload the page.', '下载工具没有载入，请重新整理页面。'));
          element.disabled = true;
          try { await (name === 'pdf' ? docs.downloadPdf(statement) : docs.downloadExcel(statement)); }
          finally { element.disabled = false; }
          return;
        }
      } catch (error) {
        ctx.notice(error.message, true);
      }
    }));
    host.querySelectorAll('form[data-af-form]').forEach(form => form.addEventListener('input', () => { const box = form.querySelector('.af-error'); if (box) box.hidden = true; }));
    host.querySelectorAll('form[data-af-form]').forEach(form => form.addEventListener('submit', async event => {
      event.preventDefault();
      const errorBox = form.querySelector('.af-error');
      const showError = message => { errorBox.textContent = message; errorBox.hidden = false; };
      const data = new FormData(form);
      const submit = form.querySelector('[type="submit"]');
      try {
        if (form.dataset.afForm === 'entry') {
          const description = String(data.get('description') || '').trim();
          const amount = String(data.get('amount') || '').trim();
          if (!description) { showError(L('Please write what it is for.', '请写这是什么钱。')); form.querySelector('[name="description"]').focus(); return; }
          if (!(Number(amount) > 0)) { showError(L('Please write the amount, more than RM 0.', '请写金额，要大过 RM 0。')); form.querySelector('[name="amount"]').focus(); return; }
          const row = sheet.row || {};
          const entry = { id: row.id || '', version: row.version || 0, kind: sheet.kind, description, amount, date: String(data.get('date') || ''), year: selectedYear, bookId: String(data.get('bookId') || '') };
          submit.disabled = true;
          const result = await write({ action: 'annualFinSave', entry }, L('Saved: ', '保存了：') + description);
          const saved = result && result.row;
          if (saved && saved.year !== selectedYear) { selectedYear = saved.year; rerender(); }
          return;
        }
        const item = String(data.get('item') || '').trim();
        if (!item) { showError(L('Please write the item name.', '请写东西的名字。')); form.querySelector('[name="item"]').focus(); return; }
        const row = sheet.row || {};
        submit.disabled = true;
        await write({ action: 'assetSave', asset: { id: row.id || '', version: row.version || 0, item, quantity: String(data.get('quantity') || '1'), yearAcquired: String(data.get('yearAcquired') || '') } }, L('Saved: ', '保存了：') + item);
      } catch (error) {
        submit.disabled = false;
        showError(error.message);
      }
    }));
  }

  function waitingCount(state) {
    return (state && state.FinBooks || []).filter(book => !book.archived && book.status === 'Submitted').length;
  }

  root.KPTAnnualFinanceUI = { render, waitingCount, setYear: year => { selectedYear = Number(year) || 0; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KPTAnnualFinanceUI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
