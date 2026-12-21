(function () {
  'use strict';
  const config = window.KPT_CONFIG || {};
  const assetVersion = (() => { try { return new URL(document.currentScript.src, location.href).searchParams.get('v') || ''; } catch (error) { return ''; } })();
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const byId = id => document.getElementById(id);
  const approvedUrl = value => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(value || '');
  const demo = config.demo === true;
  byId('organization').textContent = config.organization || byId('organization').textContent;
  byId('region').textContent = config.region || byId('region').textContent;
  byId('demo-banner').hidden = !demo;

  // ---- 中文 / English (homepage text only; proper names such as Service Stripe, SSS,
  // NCO Promotion, Duty and SJAM ID stay in English). Same 'tccd-lang' setting as the admin.
  const TEXT = {
    en: {
      'hero.title': 'For the Service<br>of Mankind', 'hero.lead': 'Find your member record, view your awards or apply for a promotion.',
      'search.label': 'Name or SJAM ID', 'search.hint': 'Search by name or SJAM ID', 'search.short': 'Name or SJAM ID', 'search.go': 'Search', 'search.busy': 'Searching…',
      'apply.title': 'Applications', 'apply.serviceSub': 'Service Stripe, Star &amp; SSS', 'apply.ncoSub': 'Application form &amp; online interview', 'apply.open': 'Open for applications',
      'news.title': 'Announcements', 'news.all': 'Show all ({n})', 'news.less': 'Show less', 'news.pinned': 'Pinned', 'news.open': 'Open link',
      'tag.Notice': 'Notice', 'tag.Activity': 'Activity', 'tag.Award': 'Award',
      'foot.help': 'Need help?', 'lang.switch': '中文', 'staff': 'Staff login', 'logout': 'Logout',
      'found.one': '1 member found', 'found.many': '{n} members found', 'records': 'Member records', 'updated': 'Updated {d}',
      'duty': 'Duty hours', 'awards': 'Awards', 'noAwards': 'No awards recorded yet.', 'noMatch': 'No matching member', 'noMatchHint': 'Try another spelling or check the complete SJAM ID.',
      'noSjam': 'No SJAM ID', 'sjamNone': 'Not assigned', 'unavailable': 'Search unavailable', 'unavailableHint': 'Please retry when the connection is available.'
    },
    zh: {
      'hero.title': '为人类服务', 'hero.lead': '查询会员资料与荣誉记录，申请服务奖项或晋升。',
      'search.label': '姓名或 SJAM ID', 'search.hint': '输入姓名或 SJAM ID', 'search.short': '姓名或 SJAM ID', 'search.go': '搜索', 'search.busy': '搜索中…',
      'apply.title': '申请中心', 'apply.serviceSub': 'Service Stripe、Star 与 SSS', 'apply.ncoSub': '申请表格与线上面试', 'apply.open': '开放申请中',
      'news.title': '公告', 'news.all': '查看全部（{n}）', 'news.less': '收起', 'news.pinned': '置顶', 'news.open': '打开链接',
      'tag.Notice': '通知', 'tag.Activity': '活动', 'tag.Award': '奖项',
      'foot.help': '需要帮助？', 'lang.switch': 'English', 'staff': '职员登录', 'logout': '登出',
      'found.one': '找到 1 位会员', 'found.many': '找到 {n} 位会员', 'records': '会员资料', 'updated': '更新于 {d}',
      'duty': 'Duty 时数', 'awards': '奖项', 'noAwards': '暂无奖项记录。', 'noMatch': '找不到会员', 'noMatchHint': '请检查拼写，或输入完整的 SJAM ID。',
      'noSjam': '没有 SJAM ID', 'sjamNone': '未分配', 'unavailable': '暂时无法搜索', 'unavailableHint': '请在网络恢复后再试。'
    }
  };
  let lang = (() => { try { return localStorage.getItem('tccd-lang') === 'zh' ? 'zh' : 'en'; } catch (error) { return 'en'; } })();
  const t = (key, vars) => String((TEXT[lang] || TEXT.en)[key] != null ? TEXT[lang][key] : TEXT.en[key] || key).replace(/\{(\w+)\}/g, (all, name) => vars && vars[name] != null ? vars[name] : all);
  const lockIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 10H18Q20 10 20 12V19Q20 21 18 21H6Q4 21 4 19V12Q4 10 6 10ZM7 10V7a5 5 0 0 1 10 0v3M12 14v3"/></svg>';
  const languageListeners = [];
  function paintLanguage() {
    document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : 'en';
    document.querySelectorAll('[data-t]').forEach(node => { node.innerHTML = t(node.dataset.t); });
    const hint = lang === 'en' && innerWidth < 480 ? t('search.short') : t('search.hint');
    byId('query').placeholder = hint;
    byId('query').setAttribute('aria-label', t('search.hint'));
    const go = byId('search-button');
    if (!go.disabled) go.textContent = t('search.go');
    byId('lang-label').textContent = t('lang.switch');
    byId('lang-toggle').setAttribute('lang', lang === 'zh' ? 'en' : 'zh-Hans');
    languageListeners.forEach(listener => listener());
  }
  byId('lang-toggle').addEventListener('click', () => {
    lang = lang === 'zh' ? 'en' : 'zh';
    try { localStorage.setItem('tccd-lang', lang); } catch (error) { /* ignore */ }
    paintLanguage();
  });
  window.addEventListener('resize', () => {
    byId('query').placeholder = lang === 'en' && innerWidth < 480 ? t('search.short') : t('search.hint');
  });
  const nav = byId('portal-nav');
  const PUBLIC_HOME = 'https://wsk1234567.github.io/DivisionMemberSystem/';
  const workspaceBase = () => {
    if (config.firebaseAuthEnabled) return 'admin.html';
    if (demo) return 'admin.html';
    if (approvedUrl(config.adminUrl)) return config.adminUrl;
    return '';
  };
  function decodeBase64Url(value) {
    const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '==='.slice((normalized.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function parsePortalPayload(raw) {
    try {
      const payload = JSON.parse(decodeBase64Url(raw));
      if (!payload || typeof payload !== 'object') return null;
      if (payload.exp && Number(payload.exp) < Date.now()) return null;
      return payload;
    } catch (error) {
      return null;
    }
  }
  function portalFromHash() {
    const hash = String(location.hash || '').replace(/^#/, '');
    if (hash.startsWith('portal=')) return parsePortalPayload(hash.slice('portal='.length));
    return null;
  }
  function clearHash() {
    try { history.replaceState({}, '', location.pathname + location.search); } catch (error) { location.hash = ''; }
  }
  function saveSession(payload) {
    try { sessionStorage.setItem('tccd-portal', JSON.stringify(payload)); } catch (error) { /* ignore */ }
  }
  function loadSession() {
    try {
      const raw = sessionStorage.getItem('tccd-portal');
      if (!raw) return null;
      const payload = JSON.parse(raw);
      if (payload && payload.exp && Number(payload.exp) < Date.now()) {
        sessionStorage.removeItem('tccd-portal');
        return null;
      }
      return payload;
    } catch (error) {
      return null;
    }
  }
  function clearSession() {
    try { sessionStorage.removeItem('tccd-portal'); } catch (error) { /* ignore */ }
    clearHash();
  }
  function loginHref() {
    // Admin UI is hosted on GitHub Pages (Plan B); Google sign-in is inside admin.html.
    return 'admin.html';
  }
  function workspaceHref(mode) {
    const base = workspaceBase();
    if (!base) return '#';
    return base + (base.includes('?') ? '&' : '?') + 'mode=' + mode;
  }
  function packageHref(session, packageId) {
    const base = workspaceBase();
    if (!base || !packageId) return '#';
    return base + (base.includes('?') ? '&' : '?') + 'mode=oc&package=' + encodeURIComponent(packageId);
  }
  function openTop(url) {
    if (!url || url === '#') return;
    try {
      if (window.top && window.top !== window) window.top.location.href = url;
      else window.location.href = url;
    } catch (error) {
      window.open(url, '_blank', 'noopener');
    }
  }
  function bindTopLinks() {
    nav.querySelectorAll('a[href]').forEach(anchor => {
      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('#')) return;
      anchor.setAttribute('target', '_top');
      anchor.addEventListener('click', event => {
        event.preventDefault();
        openTop(href);
      });
    });
  }
  function renderNavbar(session) {
    if (!session) {
      nav.innerHTML = '<a id="login-link" class="pub-login" target="_top" href="' + escape(loginHref()) + '">' + lockIcon + escape(t('staff')) + '</a>';
      bindTopLinks();
      return;
    }
    const parts = [];
    if (session.treasurer) parts.push('<a class="pub-login portal-link treasurer" href="' + escape(workspaceHref('treasurer')) + '">Treasurer Work</a>');
    if (session.admin || session.owner) parts.push('<a class="pub-login portal-link admin" href="' + escape(workspaceHref('admin')) + '">Admin Work</a>');
    (session.packages || []).forEach(pkg => {
      parts.push('<a class="pub-login portal-link package-link" href="' + escape(packageHref(session, pkg.id)) + '" title="' + escape(packageHref(session, pkg.id)) + '">' + escape(pkg.label) + '</a>');
    });
    parts.push('<span class="portal-email" title="Signed in">' + escape(session.email || '') + '</span>');
    parts.push('<button type="button" id="logout-link" class="pub-login">' + escape(t('logout')) + '</button>');
    nav.innerHTML = parts.join('');
    bindTopLinks();
    const logout = byId('logout-link');
    if (logout) logout.addEventListener('click', () => {
      clearSession();
      currentSession = null;
      renderNavbar(null);
    });
  }

  const fromHash = portalFromHash();
  if (fromHash) {
    saveSession(fromHash);
    clearHash();
  }
  let currentSession = fromHash || loadSession();
  languageListeners.push(() => renderNavbar(currentSession));

  // One directory read serves every search on this page for 5 minutes (R8).
  let publicCache = null;
  function fetchPublic() {
    if (publicCache && Date.now() - publicCache.at < 5 * 60 * 1000) return publicCache.promise;
    const promise = fetchPublicFresh();
    publicCache = { at: Date.now(), promise };
    promise.catch(() => { if (publicCache && publicCache.promise === promise) publicCache = null; });
    return promise;
  }
  function fetchPublicFresh() {
    if (!demo && config.firebasePublicEnabled) {
      return fetch('https://firestore.googleapis.com/v1/projects/tccd-942b9/databases/(default)/documents/tccdPublic/directory', { cache: 'no-store', credentials: 'omit' })
        .then(response => { if (!response.ok) throw new Error('会员查询暂时不可用，请稍后重试。'); return response.json(); })
        .then(document => {
          const payload = JSON.parse(document.fields.json.stringValue);
          if (payload.schema !== 1 || !Array.isArray(payload.members)) throw new Error('公开资料格式不正确。');
          return payload;
        });
    }
    if (demo) return fetch('demo-public.json', { cache: 'no-store' }).then(response => { if (!response.ok) throw new Error('Preview data could not be loaded.'); return response.json(); });
    if (!approvedUrl(config.publicApiUrl)) return Promise.reject(new Error('The member directory is not connected yet. Please contact the division administrator.'));
    return fetch(config.publicApiUrl + '?t=' + Date.now(), { cache: 'no-store', credentials: 'omit', mode: 'cors' })
      .then(response => { if (!response.ok) throw new Error('The directory is temporarily unavailable.'); return response.json(); })
      .then(response => { if (response.ok) return response.data; throw new Error(response.error || 'The directory is temporarily unavailable.'); });
  }
  // Total Duty hours only (same total as the SSS recommendation). Older published
  // directories have no dutyHours field, so the number is simply left out.
  function dutyHoursOf(member) {
    const hours = Number(member.dutyHours);
    if (member.dutyHours == null || !Number.isFinite(hours)) return null;
    return hours.toLocaleString('en-MY', { maximumFractionDigits: 2 });
  }
  function initials(name) {
    const all = String(name || '').trim().split(/\s+/).filter(Boolean);
    const letters = all.filter(word => /^\p{L}/u.test(word));
    const words = letters.length ? letters : all;
    return ((words[0] || '?')[0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
  }
  function statusClass(status) {
    return ['Active', 'Graduated', 'Withdrawn'].includes(status) ? status : '';
  }
  function memberCard(member) {
    const hours = dutyHoursOf(member);
    const awards = Array.isArray(member.awards) ? member.awards : [];
    const stats = (hours == null ? '' : '<div class="pub-stat"><strong>' + escape(hours) + '</strong><span>' + escape(t('duty')) + '</span></div>')
      + '<div class="pub-stat"><strong>' + awards.length + '</strong><span>' + escape(t('awards')) + '</span></div>';
    const list = awards.length
      ? awards.map(award => '<div class="award-item"><span><strong>' + escape(award.name) + '</strong><span class="award-meta"><span>' + escape(award.category) + '</span><span>' + escape(award.level) + '</span></span></span><time>' + escape(award.date) + '</time></div>').join('')
      : '<div class="award-item muted">' + escape(t('noAwards')) + '</div>';
    return '<article class="member-card pub-member">'
      + '<div class="pub-member-top"><span class="pub-avatar" aria-hidden="true">' + escape(initials(member.name)) + '</span>'
      + '<div class="pub-member-name"><h3>' + escape(member.name) + '</h3><small>SJAM ID · ' + escape(member.sjamId || t('sjamNone')) + '</small></div>'
      + '<span class="pill ' + statusClass(member.status) + '">' + escape(member.status) + '</span></div>'
      + '<div class="pub-stats">' + stats + '</div>'
      + '<div class="pub-awards">' + list + '</div></article>';
  }
  function matchMembers(payload, query) {
    const exact = payload.members.filter(member => String(member.sjamId || '').trim().toLowerCase() === query);
    return exact.length ? exact : payload.members.filter(member => String(member.name).toLowerCase().includes(query));
  }
  function showResults(payload, members) {
    byId('results-wrap').hidden = false;
    byId('results-title').textContent = members.length === 1 ? t('found.one') : t('found.many', { n: members.length });
    byId('updated').textContent = payload.updatedAt ? t('updated', { d: new Date(payload.updatedAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' }) }) : '';
    byId('results').innerHTML = members.length ? members.map(memberCard).join('') : '<div class="card empty"><strong>' + escape(t('noMatch')) + '</strong>' + escape(t('noMatchHint')) + '</div>';
    const resultsTitle = byId('results-title');
    resultsTitle.focus({ preventScroll: true });
    resultsTitle.scrollIntoView({ block: 'start' });
  }
  function showSearchError(error) {
    byId('message').className = 'message error';
    byId('message').textContent = error.message;
    byId('results-wrap').hidden = false;
    byId('results-title').textContent = t('records');
    byId('updated').textContent = '';
    byId('results').innerHTML = '<div class="card empty"><strong>' + escape(t('unavailable')) + '</strong>' + escape(t('unavailableHint')) + '</div>';
  }

  // Live suggestions: the first keystroke loads the directory once (cached 5 min),
  // then every letter filters it locally. Tap a name to open that one record.
  const queryInput = byId('query');
  const suggestions = byId('suggestions');
  let suggestionItems = [];
  let activeSuggestion = -1;
  let suggestTimer = 0;
  let suggestSeq = 0;
  function highlight(name, query) {
    const text = String(name || '');
    const at = text.toLowerCase().indexOf(query);
    if (!query || at < 0) return escape(text);
    return escape(text.slice(0, at)) + '<mark>' + escape(text.slice(at, at + query.length)) + '</mark>' + escape(text.slice(at + query.length));
  }
  function closeSuggestions() {
    suggestions.hidden = true;
    suggestions.innerHTML = '';
    suggestionItems = [];
    activeSuggestion = -1;
    queryInput.setAttribute('aria-expanded', 'false');
    queryInput.removeAttribute('aria-activedescendant');
  }
  function setActiveSuggestion(index) {
    const options = suggestions.querySelectorAll('[role="option"]');
    if (!options.length) return;
    activeSuggestion = (index + options.length) % options.length;
    options.forEach((option, i) => option.setAttribute('aria-selected', i === activeSuggestion ? 'true' : 'false'));
    queryInput.setAttribute('aria-activedescendant', options[activeSuggestion].id);
    options[activeSuggestion].scrollIntoView({ block: 'nearest' });
  }
  function pickSuggestion(index) {
    const item = suggestionItems[index];
    if (!item) return;
    queryInput.value = item.member.name;
    closeSuggestions();
    byId('message').textContent = '';
    showResults(item.payload, [item.member]);
  }
  function renderSuggestions(payload, query) {
    const members = matchMembers(payload, query).slice(0, 6);
    suggestionItems = members.map(member => ({ member, payload }));
    activeSuggestion = -1;
    if (!members.length) {
      suggestions.innerHTML = '<li class="pub-suggest-empty">' + escape(t('noMatch')) + '</li>';
    } else {
      suggestions.innerHTML = members.map((member, index) => {
        const hours = dutyHoursOf(member);
        return '<li id="suggest-' + index + '" role="option" aria-selected="false" data-index="' + index + '">'
          + '<span class="pub-avatar small" aria-hidden="true">' + escape(initials(member.name)) + '</span>'
          + '<span class="pub-suggest-text"><strong>' + highlight(member.name, query) + '</strong>'
          + '<small>' + escape(member.sjamId || t('noSjam')) + (hours == null ? '' : ' · ' + escape(hours) + ' ' + escape(t('duty'))) + '</small></span></li>';
      }).join('');
    }
    suggestions.hidden = false;
    queryInput.setAttribute('aria-expanded', 'true');
  }
  queryInput.addEventListener('input', () => {
    clearTimeout(suggestTimer);
    const query = queryInput.value.trim().toLowerCase();
    if (query.length < 2) { closeSuggestions(); return; }
    const seq = ++suggestSeq;
    suggestTimer = setTimeout(() => {
      fetchPublic().then(payload => {
        if (seq !== suggestSeq || !payload || !Array.isArray(payload.members)) return;
        if (queryInput.value.trim().toLowerCase() !== query) return;
        renderSuggestions(payload, query);
      }).catch(() => closeSuggestions());
    }, 150);
  });
  queryInput.addEventListener('keydown', event => {
    if (suggestions.hidden) return;
    if (event.key === 'ArrowDown') { event.preventDefault(); setActiveSuggestion(activeSuggestion + 1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActiveSuggestion(activeSuggestion - 1); }
    else if (event.key === 'Escape') { closeSuggestions(); }
    else if (event.key === 'Enter' && activeSuggestion >= 0) { event.preventDefault(); pickSuggestion(activeSuggestion); }
  });
  suggestions.addEventListener('mousedown', event => event.preventDefault());
  suggestions.addEventListener('click', event => {
    const option = event.target.closest('[role="option"]');
    if (option) pickSuggestion(Number(option.dataset.index));
  });
  queryInput.addEventListener('blur', () => setTimeout(closeSuggestions, 120));

  byId('search-form').addEventListener('submit', async event => {
    event.preventDefault();
    const query = queryInput.value.trim().toLowerCase();
    if (!query) return;
    closeSuggestions();
    suggestSeq++;
    const button = byId('search-button');
    button.disabled = true;
    button.textContent = t('search.busy');
    byId('message').textContent = '';
    try {
      const payload = await fetchPublic();
      if (!payload || !Array.isArray(payload.members)) throw new Error('The directory returned an invalid response.');
      showResults(payload, matchMembers(payload, query));
    } catch (error) {
      showSearchError(error);
    } finally { button.disabled = false; button.textContent = t('search.go'); }
  });

  // ---- Service Stripe & Star application (public, anonymous) ----
  // The transport + service modules arrive via __SERVICE_SCRIPTS__ (build injects
  // domain + transport + service-applications + service-pdf + service-ui).
  const serviceHost = byId('service-apply');
  const serviceOpen = byId('service-open');
  let mountedAwardType;
  function mountServiceForm(awardType) {
    if (mountedAwardType === awardType) return true;
    if (!window.KPTServiceUI || !window.KPTServiceUI.renderPublicForm) return false;
    if (!window.KPTTransport || typeof window.KPTTransport.call !== 'function') return false;
    window.KPTServiceUI.renderPublicForm(serviceHost, {
      call: request => window.KPTTransport.call(request)
    }, { awardType });
    mountedAwardType = awardType;
    return true;
  }
  function openServiceForm(awardType) {
    if (serviceHost) serviceHost.hidden = false;
    if (mountServiceForm(awardType)) {
      const heading = serviceHost.querySelector('h2');
      if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
      serviceHost.scrollIntoView({ block: 'start' });
      return;
    }
    if (serviceHost) {
      serviceHost.hidden = false;
      serviceHost.innerHTML = '<div class="card empty"><strong>The application form is not ready yet.</strong>Please refresh the page in a moment.</div>';
    }
  }
  if (serviceOpen) serviceOpen.addEventListener('click', () => openServiceForm('ServiceStripeStar'));
  // Deep link: #service-apply opens the form directly.
  function openServiceFromHash() {
    if (location.hash === '#service-apply') openServiceForm('ServiceStripeStar');
    if (location.hash === '#service-apply-sss') openServiceForm('SpecialServiceShield');
  }
  window.addEventListener('hashchange', openServiceFromHash);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openServiceFromHash, { once: true });
  else openServiceFromHash();

  // ---- NCO Promotion application (public, anonymous) ----
  const promotionHost = byId('promotion-apply');
  const promotionFrame = byId('promotion-frame');
  function openPromotionForm() {
    if (promotionFrame && !promotionFrame.getAttribute('src')) {
      promotionFrame.src = promotionFrame.dataset.src + (assetVersion ? '&v=' + encodeURIComponent(assetVersion) : '');
    }
    if (promotionHost) promotionHost.hidden = false;
    if (promotionHost) promotionHost.scrollIntoView({ block: 'start' });
  }
  const promotionOpen = byId('promotion-open');
  // The tile is a #promotion-apply link; a second tap (hash unchanged) still opens it.
  if (promotionOpen) promotionOpen.addEventListener('click', () => {
    if (location.hash === '#promotion-apply') openPromotionForm();
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#promotion-apply') openPromotionForm();
  });
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || !event.data || event.data.type !== 'tccd-promotion-height') return;
    if (promotionFrame) promotionFrame.style.height = Math.max(700, Number(event.data.height) || 0) + 'px';
  });
  if (location.hash === '#promotion-apply') openPromotionForm();
  // ---- Announcements ----
  // Shape: { id, title, body, date: 'YYYY-MM-DD', tag: 'Notice' | 'Activity' | 'Award', pinned, link }.
  // The Admin "publish announcement" feature is not built yet, so the live site keeps this
  // section hidden; the fictional preview shows sample items so the design can be checked.
  const DEMO_ANNOUNCEMENTS = [
    { id: 'd1', pinned: true, tag: 'Notice', date: '2026-12-20', title: 'NCO Promotion interviews: book your slot', body: 'Online interviews run every Saturday in January.\nApply with the NCO Promotion card above, then choose an Interview session in the form.' },
    { id: 'd2', tag: 'Activity', date: '2026-12-14', title: 'Year-end first aid duty roster is out', body: 'Check the duty list with your Cadet Leader.\nPlease reply to your OC by 28 December.' },
    { id: 'd3', tag: 'Award', date: '2026-12-08', title: 'Service Stripe & Star results for 2026', body: 'Congratulations to all members who received a Service Stripe, Service Star or SSS this year. Search your name above to see your award.' },
    { id: 'd4', tag: 'Notice', date: '2026-11-30', title: 'Uniform inspection on 10 January', body: 'Full uniform, name tag and SJAM ID card.' }
  ];
  const SHOW_FIRST = 3;
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  let announcements = [];
  let showAllNews = false;
  const newsSection = byId('announcements');
  const newsList = byId('announcement-list');
  const newsMore = byId('announcement-more');
  function cleanAnnouncements(list) {
    return (Array.isArray(list) ? list : [])
      .filter(item => item && item.title && /^\d{4}-\d{2}-\d{2}$/.test(String(item.date || '')))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.date).localeCompare(String(a.date)));
  }
  function announcementHtml(item) {
    const [, month, day] = String(item.date).split('-');
    const tag = ['Notice', 'Activity', 'Award'].includes(item.tag) ? item.tag : 'Notice';
    const body = String(item.body || '');
    const link = /^https:\/\/[^\s"'<>]+$/.test(String(item.link || '')) ? '<br><a href="' + escape(item.link) + '" target="_blank" rel="noopener">' + escape(t('news.open')) + ' ↗</a>' : '';
    return '<details class="pub-news-item' + (item.pinned ? ' pinned' : '') + '"><summary>'
      + '<span class="pub-date" aria-hidden="true"><b>' + Number(day) + '</b><small>' + MONTHS[Number(month) - 1] + '</small></span>'
      + '<span class="pub-news-main"><span class="pub-news-meta"><span class="pub-tag ' + tag + '">' + escape(t('tag.' + tag)) + '</span>'
      + (item.pinned ? '<span class="pub-pin">' + escape(t('news.pinned')) + '</span>' : '') + '<time datetime="' + escape(item.date) + '" class="sr-only">' + escape(item.date) + '</time></span>'
      + '<span class="pub-news-title">' + escape(item.title) + '</span>'
      + (body ? '<span class="pub-news-snip">' + escape(body.split('\n')[0]) + '</span>' : '') + '</span>'
      + '<svg class="pub-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></summary>'
      + (body || link ? '<div class="pub-news-body">' + escape(body) + link + '</div>' : '') + '</details>';
  }
  function renderAnnouncements() {
    newsSection.hidden = !announcements.length;
    if (!announcements.length) return;
    const shown = showAllNews ? announcements : announcements.slice(0, SHOW_FIRST);
    newsList.innerHTML = shown.map(announcementHtml).join('');
    newsMore.hidden = announcements.length <= SHOW_FIRST;
    newsMore.textContent = showAllNews ? t('news.less') : t('news.all', { n: announcements.length });
  }
  newsMore.addEventListener('click', () => { showAllNews = !showAllNews; renderAnnouncements(); });
  if (demo) announcements = cleanAnnouncements(DEMO_ANNOUNCEMENTS);
  languageListeners.push(renderAnnouncements);

  paintLanguage();
})();
