(function (root) {
  'use strict';
  // Announcements page (Admin and Owner): write a notice, it shows on the public homepage at once.
  // Data = state.announcements; rules and limits are in KPT.announcementSave (domain.js).
  // Uses the same rows, sheet and chips as Annual Finance (.af-*) and the homepage tags (.pub-tag).
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const klToday = () => new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).slice(0, 10);
  const TAG_ZH = { Notice: '通知', Activity: '活动', Award: '奖项' };
  let editing = null; // the row in the open form; {} = new

  function render(host, ctx) {
    if (!host) return;
    const L = ctx.lang || (en => en);
    const rows = root.KPT.publicAnnouncements(ctx.state());
    const tagName = tag => L(tag, TAG_ZH[tag] || tag);
    const list = rows.length
      ? rows.map(row => '<div class="af-row"><div class="af-row-text"><small class="ann-meta"><span class="pub-tag ' + escape(row.tag) + '">' + escape(tagName(row.tag)) + '</span>' + (row.pinned ? '<span class="pub-pin">' + escape(L('Pinned', '置顶')) + '</span>' : '') + '<span>' + escape(row.date) + '</span></small>'
        + '<strong>' + escape(row.title) + '</strong>' + (row.body ? '<small class="ann-snip">' + escape(row.body.split('\n')[0]) + '</small>' : '') + '</div>'
        + '<div class="af-row-tools"><button type="button" class="button small" data-ann="edit" data-id="' + escape(row.id) + '">' + escape(L('Edit', '改')) + '</button>'
        + '<button type="button" class="button small danger" data-ann="remove" data-id="' + escape(row.id) + '">' + escape(L('Delete', '删除')) + '</button></div></div>').join('')
      : '<p class="af-empty">' + escape(L('No announcement yet. The homepage hides this section until you publish one.', '还没有公告。没有公告的时候，主页不会显示这一栏。')) + '</p>';
    host.innerHTML = '<div class="af"><section class="card"><button type="button" class="button primary af-wide ann-new" data-ann="add">+ ' + escape(L('New announcement', '写公告')) + '</button>' + list + '</section></div>' + formHtml(L, tagName);
    bind(host, ctx, L);
    const dialog = host.querySelector('dialog.af-sheet');
    if (dialog && !dialog.open) { if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', ''); }
  }

  function formHtml(L, tagName) {
    if (!editing) return '';
    const row = editing;
    const tag = row.tag || 'Notice';
    const optional = L(' (optional)', '（可不填）');
    return '<dialog class="af-sheet"><form class="ann-form" novalidate><div class="dialog-header"><h2>' + escape(row.id ? L('Edit announcement', '改公告') : L('New announcement', '写公告')) + '</h2><button type="button" class="button small" data-ann="close">' + escape(L('Cancel', '取消')) + '</button></div>'
      + '<div class="field"><label for="ann-title">' + escape(L('Title', '标题')) + '</label><input id="ann-title" name="title" maxlength="120" required value="' + escape(row.title || '') + '"></div>'
      + '<div class="field"><label for="ann-body">' + escape(L('Text', '内容') + optional) + '</label><textarea id="ann-body" name="body" rows="5" maxlength="2000">' + escape(row.body || '') + '</textarea><p class="hint">' + escape(L('Everyone can read this. Do not write IC or private phone numbers.', '所有人都看得到，不要写 IC 或私人电话。')) + '</p></div>'
      + '<div class="field"><label>' + escape(L('Type', '类别')) + '</label><div class="af-chips">' + root.KPT.ANNOUNCEMENT_TAGS.map(name => '<label class="af-chip"><input type="radio" name="tag" value="' + name + '"' + (name === tag ? ' checked' : '') + '><span>' + escape(tagName(name)) + '</span></label>').join('') + '</div></div>'
      + '<div class="af-two"><div class="field"><label for="ann-date">' + escape(L('Date', '日期')) + '</label><input id="ann-date" name="date" type="date" required value="' + escape(row.date || klToday()) + '"></div>'
      + '<div class="field"><label for="ann-link">' + escape(L('Link', '链接') + optional) + '</label><input id="ann-link" name="link" type="url" inputmode="url" maxlength="500" placeholder="https://" value="' + escape(row.link || '') + '"></div></div>'
      + '<div class="af-chips"><label class="af-chip"><input type="checkbox" name="pinned"' + (row.pinned ? ' checked' : '') + '><span>' + escape(L('Pin to the top', '置顶')) + '</span></label></div>'
      + '<p class="af-error" role="alert" hidden></p><div class="dialog-actions"><button type="submit" class="button primary af-wide">' + escape(row.id ? L('Save', '保存') : L('Publish', '发布')) + '</button></div></form></dialog>';
  }

  function bind(host, ctx, L) {
    const rerender = () => render(host, ctx);
    const find = id => (ctx.state().announcements || []).find(row => row.id === id);
    const dialog = host.querySelector('dialog.af-sheet');
    const close = () => { editing = null; if (dialog && dialog.open && dialog.close) dialog.close(); rerender(); };
    if (dialog) dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    host.querySelectorAll('[data-ann]').forEach(element => element.addEventListener('click', async () => {
      const name = element.dataset.ann;
      if (name === 'close') { close(); return; }
      if (name === 'add') { editing = {}; rerender(); return; }
      const row = find(element.dataset.id);
      if (!row) return;
      if (name === 'edit') { editing = Object.assign({}, row); rerender(); return; }
      element.disabled = true;
      try {
        ctx.onSaved(await ctx.call({ action: 'announcementRemove', id: row.id, version: row.version }));
        rerender();
        const { title, body, date, tag, link, pinned } = row;
        ctx.undo(L('Deleted: ', '删除了：') + title, async () => ctx.onSaved(await ctx.call({ action: 'announcementSave', announcement: { title, body, date, tag, link, pinned } })));
      } catch (error) { element.disabled = false; ctx.notice(error.message, true); }
    }));
    const form = dialog && dialog.querySelector('form');
    if (form) form.addEventListener('submit', async event => {
      event.preventDefault();
      const data = new FormData(form);
      const text = name => String(data.get(name) || '').trim();
      const button = form.querySelector('[type="submit"]');
      const message = form.querySelector('.af-error');
      const isNew = !editing.id;
      message.hidden = true;
      button.disabled = true;
      try {
        const result = await ctx.call({ action: 'announcementSave', announcement: { id: editing.id || '', version: editing.version || 0, title: text('title'), body: text('body'), date: text('date'), tag: text('tag'), link: text('link'), pinned: data.get('pinned') === 'on' } });
        ctx.onSaved(result);
        close();
        if (result.sync && !result.sync.ok) ctx.notice(L('Saved. The homepage will update in a few minutes.', '保存了，主页几分钟后会更新。'));
        else ctx.notice(isNew ? L('Published. It is on the homepage now.', '发布了，主页现在看得到。') : L('Saved. The homepage is updated.', '保存了，主页已经更新。'));
      } catch (error) {
        button.disabled = false;
        message.textContent = error.message;
        message.hidden = false;
      }
    });
  }

  root.KPTAnnouncementsUI = { render };
})(typeof globalThis !== 'undefined' ? globalThis : this);
