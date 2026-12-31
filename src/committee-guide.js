(function (root) {
  'use strict';
  // Committee guide (Owner 2026-12-19 / 2026-12-31): help committee members who feel lost
  // after login.
  //   1. A 4-step welcome tour per role, shown once per account + role, replayable from "?".
  //   2. "Your work" (你的工作): a short list of what needs this person, each row opens the
  //      right page. When nothing is left: "Nothing to do right now ✓".
  //   3. Empty states: one sentence + one big button.
  // Nothing is sent to the server: "tour seen" is kept in this browser only.

  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const zh = () => !!(root.KPTI18n && root.KPTI18n.getLang && root.KPTI18n.getLang() === 'zh');
  const L = (en, cn) => (zh() ? cn : en);
  const phone = () => !!(root.matchMedia && root.matchMedia('(max-width: 760px)').matches);
  const attrText = attrs => Object.keys(attrs || {}).map(key => ' ' + key + '="' + escape(attrs[key]) + '"').join('');

  // ---------- 2. Your work ----------
  // task = { n: number|'' , title, sub, tone: 'warn'|'info'|'muted', attrs: { 'data-action': 'navigate', 'data-id': 'Finance' } }
  function tasksHtml(tasks, options) {
    options = options || {};
    // Some modules (Duty Record) keep their own language switch.
    const L = (en, cn) => (options.zh === undefined ? zh() : options.zh) ? cn : en;
    const list = (tasks || []).filter(Boolean);
    const total = list.reduce((sum, task) => sum + (Number(task.n) > 0 ? Number(task.n) : 1), 0);
    const head = '<div class="guide-work-head"><h2>' + escape(options.title || L('Your work', '你的工作')) + '</h2>'
      + (list.length ? '<span class="guide-work-count">' + escape(L(total + ' to do', total + ' 件要做')) + '</span>' : '') + '</div>';
    const body = list.length
      ? '<div class="guide-task-list">' + list.map(task => '<button type="button" class="guide-task"' + attrText(task.attrs) + '>'
        + '<span class="guide-tile ' + escape(task.tone || 'info') + '" aria-hidden="true">' + (task.n === '' || task.n == null ? '•' : escape(task.n)) + '</span>'
        + '<span class="guide-task-text"><strong>' + escape(task.title) + '</strong>' + (task.sub ? '<small>' + escape(task.sub) + '</small>' : '') + '</span>'
        + '<span class="guide-go" aria-hidden="true">›</span></button>').join('') + '</div>'
      : '<div class="guide-done"><span aria-hidden="true">✓</span><div><strong>' + escape(L('Nothing to do right now', '目前没有要做的')) + '</strong><small>' + escape(options.doneText || L('New work will show up here by itself.', '有新的工作会自己出现在这里。')) + '</small></div></div>';
    return '<section class="card guide-work" id="guide-work">' + head + body + '</section>';
  }

  // ---------- 3. Empty state ----------
  function emptyHtml(text, buttonLabel, attrs) {
    return '<div class="guide-empty"><p>' + escape(text) + '</p>' + (buttonLabel ? '<button type="button" class="button primary guide-empty-btn"' + attrText(attrs) + '>' + escape(buttonLabel) + '</button>' : '') + '</div>';
  }

  // ---------- 1. Welcome tour ----------
  const ROLE_TEXT = {
    admin: () => ({
      name: L('Secretary / Admin', '秘书 / Admin'),
      welcome: L('You look after member records, attendance and applications.', '你管会员资料、点名（Attendance）和申请（Applications）。'),
      page: phone() ? L('Members, Applications and Duty are in the bar at the bottom. Day to day you only need these.', '会员、申请、Duty 都在下面这一排。平时只用这几个。') : L('Members, Attendance and Applications are in this menu. Day to day you only need these.', '会员、点名、申请都在这一排。平时只用这几个。'),
      pageKey: 'Members'
    }),
    owner: () => ({
      name: 'Owner',
      welcome: L('You can see every workspace. Switch workspace at the bottom of the menu.', '你可以看到所有工作区。在菜单下面切换工作区。'),
      page: phone() ? L('Your main pages are in the bar at the bottom.', '你常用的页面都在下面这一排。') : L('Your main pages are in this menu.', '你常用的页面都在这一排。'),
      pageKey: 'Members'
    }),
    treasurer: () => ({
      name: 'Treasurer',
      welcome: L('You approve each activity\'s finance and keep the yearly account.', '你负责 Approve 每个活动的账，还有做 division 的年度账。'),
      page: L('Annual Finance is your yearly account. Approved activity accounts go into it by themselves.', 'Annual Finance 就是你的年度账。Approve 了的活动账会自己加进去。'),
      pageKey: 'AnnualFinance'
    }),
    duty: () => ({
      name: 'Duty In Charge',
      welcome: L('Your job is to keep everyone\'s Duty hours correct.', '你的工作是把大家的 Duty 时数记好。'),
      page: L('Duty Record is your page: add, change and check Duty hours here.', 'Duty Record 就是你的页面：Duty 都在这里加、改、看总数。'),
      pageKey: 'DutyRecord'
    }),
    hub: () => ({
      name: L('Activity committee (OC / OS / OT)', '活动负责人（OC / OS / OT）'),
      welcome: L('You look after one activity: its documents and its finance.', '你负责一个活动：活动的文件和账。'),
      page: (phone() ? L('Press Menu to open your pages. ', '按 Menu 打开你的页面。') : '') + L('Submissions & approvals shows what is handed in and what is waiting for whom.', '「Submissions & approvals」可以看哪些交了、在等谁。'),
      pageKey: 'hub'
    })
  };
  function steps(role) {
    const text = (ROLE_TEXT[role] || ROLE_TEXT.admin)();
    const pageTarget = () => {
      if (text.pageKey === 'hub') return phone() ? '#tabbar [data-tab-more]' : '#navigation [data-action="hubTab"][data-id="hall"]';
      return phone() ? '#tabbar [data-tab="' + text.pageKey + '"], #tabbar [data-tab-more], #tabbar [data-tab="More"]' : '#navigation [data-nav="' + text.pageKey + '"]';
    };
    return [
      { title: L('Welcome to TCCD Division records', '欢迎来到 TCCD Division records'), body: L('You are ' + text.name + '. ', '你是 ' + text.name + '。') + text.welcome + ' ' + L('This tour has 4 steps and will not show again.', '这个导览只有 4 步，看完就不会再出现。') },
      { title: L('This is "Your work"', '这是「你的工作」'), body: L('Everything that needs you shows up here. The number tells you how many. Press a row and it takes you to the right page.', '要你做的事都会出现在这里，数字就是还有几件。按一下，就会带你去对的页面，不用自己找。'), target: () => '#guide-work, #todo-host .todo-hero, #todo-host' },
      { title: L('Your page is here', '你的页面在这里'), body: text.page, target: pageTarget },
      { title: L('Not sure? Press ?', '不懂就按 ?'), body: L('Every page has a ? button. It opens the step-by-step manual for that page, or plays this tour again.', '每一页都有 ? 按钮。按它可以打开那一页的 step-by-step 手册，或者再看一次这个导览。'), target: () => '#help-link' }
    ];
  }
  const GUIDE_MANUAL = 'manuals/13_Committee_Getting_Started.pdf#page=2';
  const seenKey = (email, role) => 'tccd-tour-seen:' + String(email || '').toLowerCase() + ':' + role;
  function seen(email, role) { try { return root.localStorage.getItem(seenKey(email, role)) === '1'; } catch (error) { return true; } }
  function markSeen(email, role) { try { root.localStorage.setItem(seenKey(email, role), '1'); } catch (error) { /* private mode: show again next time */ } }

  let tour = null; // { role, email, index, list }
  function findTarget(step) {
    if (!step.target) return null;
    const selectors = step.target().split(',').map(item => item.trim());
    for (const selector of selectors) {
      const el = root.document.querySelector(selector);
      if (el && el.offsetParent !== null && el.getClientRects().length) return el;
    }
    return null;
  }
  function closeTour(finished) {
    if (!tour) return;
    markSeen(tour.email, tour.role);
    const layer = root.document.getElementById('guide-tour');
    if (layer) layer.remove();
    root.document.removeEventListener('keydown', onKey, true);
    root.removeEventListener('resize', place);
    tour = null;
    if (finished && typeof onFinish === 'function') onFinish();
  }
  let onFinish = null;
  function onKey(event) {
    if (!tour) return;
    if (event.key === 'Escape') { event.preventDefault(); closeTour(false); }
  }
  function place() {
    if (!tour) return;
    const layer = root.document.getElementById('guide-tour');
    if (!layer) return;
    const step = tour.list[tour.index];
    const target = findTarget(step);
    const spot = layer.querySelector('.guide-spot');
    const card = layer.querySelector('.guide-card');
    layer.classList.toggle('no-target', !target);
    if (!target) { spot.hidden = true; card.style.top = ''; card.style.left = ''; return; }
    if (target.scrollIntoView) {
      const r0 = target.getBoundingClientRect();
      if (r0.top < 60 || r0.bottom > root.innerHeight - 60) target.scrollIntoView({ block: 'center' });
    }
    const rect = target.getBoundingClientRect();
    const pad = 6;
    spot.hidden = false;
    spot.style.top = (rect.top - pad) + 'px';
    spot.style.left = (rect.left - pad) + 'px';
    spot.style.width = (rect.width + pad * 2) + 'px';
    spot.style.height = Math.min(rect.height + pad * 2, root.innerHeight * 0.6) + 'px';
    const cw = Math.min(360, root.innerWidth - 24);
    const ch = card.offsetHeight || 200;
    const below = rect.bottom + pad + 14;
    const above = rect.top - pad - 14 - ch;
    let top = below + ch < root.innerHeight - 8 ? below : above > 8 ? above : Math.max(8, (root.innerHeight - ch) / 2);
    let left = Math.min(Math.max(12, rect.left), root.innerWidth - cw - 12);
    card.style.top = top + 'px';
    card.style.left = left + 'px';
  }
  function drawStep() {
    const layer = root.document.getElementById('guide-tour');
    if (!layer || !tour) return;
    const step = tour.list[tour.index];
    const last = tour.index === tour.list.length - 1;
    layer.querySelector('.guide-card').innerHTML = '<div class="guide-step">' + escape(L('Step ' + (tour.index + 1) + ' of ' + tour.list.length, '第 ' + (tour.index + 1) + ' 步 / 共 ' + tour.list.length + ' 步')) + '</div>'
      + '<h2 id="guide-tour-title">' + escape(step.title) + '</h2><p>' + escape(step.body) + '</p>'
      + '<div class="guide-dots" aria-hidden="true">' + tour.list.map((item, index) => '<span' + (index === tour.index ? ' class="on"' : '') + '></span>').join('') + '</div>'
      + '<div class="guide-actions">' + (last ? '' : '<button type="button" class="button small" data-guide="skip">' + escape(L('Skip', '跳过')) + '</button>')
      + (tour.index ? '<button type="button" class="button small" data-guide="back">' + escape(L('Back', '上一步')) + '</button>' : '')
      + '<button type="button" class="button primary" data-guide="next">' + escape(last ? L('Got it', '好了，我懂了') : L('Next', '下一步')) + '</button></div>';
    place();
    const next = layer.querySelector('[data-guide="next"]');
    if (next && next.focus) next.focus();
  }
  function startTour(role, email, options) {
    options = options || {};
    if (tour) closeTour(false);
    if (!root.document || !root.document.body) return false;
    if (!options.force && seen(email, role)) return false;
    onFinish = options.onFinish || null;
    tour = { role, email, index: 0, list: steps(role) };
    const layer = root.document.createElement('div');
    layer.id = 'guide-tour';
    layer.className = 'guide-tour';
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-labelledby', 'guide-tour-title');
    layer.innerHTML = '<div class="guide-shade"></div><div class="guide-spot" hidden></div><div class="guide-card"></div>';
    layer.addEventListener('click', event => {
      const button = event.target.closest('[data-guide]');
      if (!button || !tour) return;
      const name = button.getAttribute('data-guide');
      if (name === 'skip') return closeTour(false);
      if (name === 'back') { tour.index = Math.max(0, tour.index - 1); return drawStep(); }
      if (tour.index >= tour.list.length - 1) return closeTour(true);
      tour.index += 1;
      drawStep();
    });
    root.document.body.appendChild(layer);
    root.document.addEventListener('keydown', onKey, true);
    root.addEventListener('resize', place);
    drawStep();
    return true;
  }
  const tourOpen = () => !!tour;

  // ---------- "?" menu: this page's manual + replay the tour ----------
  function bindHelp(link, getRole) {
    if (!link || link.dataset.guideBound) return;
    link.dataset.guideBound = '1';
    link.addEventListener('click', event => {
      const role = getRole();
      if (!role) return; // plain manual link
      event.preventDefault();
      let menu = root.document.getElementById('guide-help-menu');
      if (menu) { menu.remove(); return; }
      menu = root.document.createElement('div');
      menu.id = 'guide-help-menu';
      menu.className = 'guide-help-menu';
      menu.setAttribute('role', 'menu');
      const manual = link.getAttribute('data-manual') || '';
      menu.innerHTML = (manual ? '<a role="menuitem" href="' + escape(manual) + '" target="_blank" rel="noopener">' + escape(L('Open the manual for this page', '打开这一页的手册')) + '</a>' : '')
        + '<button type="button" role="menuitem" data-guide-replay>' + escape(L('Play the welcome tour again', '再看一次导览')) + '</button>'
        + '<a role="menuitem" href="' + GUIDE_MANUAL + '" target="_blank" rel="noopener">' + escape(L('Getting started manual', '新手入门手册')) + '</a>';
      root.document.body.appendChild(menu);
      const rect = link.getBoundingClientRect();
      menu.style.top = (rect.bottom + 8) + 'px';
      menu.style.left = Math.max(8, Math.min(rect.right - menu.offsetWidth, root.innerWidth - menu.offsetWidth - 8)) + 'px';
      const close = () => { menu.remove(); root.document.removeEventListener('click', outside, true); };
      const outside = ev => { if (!menu.contains(ev.target) && ev.target !== link) close(); };
      setTimeout(() => root.document.addEventListener('click', outside, true), 0);
      menu.addEventListener('click', ev => {
        if (ev.target.closest('[data-guide-replay]')) { close(); startTour(role.role, role.email, { force: true, onFinish: role.onFinish }); }
        else if (ev.target.closest('a')) close();
      });
    });
  }

  const api = { tasksHtml, emptyHtml, startTour, closeTour, tourOpen, bindHelp, seen, markSeen, steps };
  root.KPTGuide = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
