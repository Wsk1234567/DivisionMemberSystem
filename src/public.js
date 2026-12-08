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
    const find = '<a href="#member-search">Find Member</a>';
    const service = '<a href="#service-apply" id="nav-service">Service award</a>';
    const promotion = '<a href="#promotion-apply" id="nav-promotion">NCO Promotion</a>';
    if (!session) {
      nav.innerHTML = find + service + promotion + '<a id="login-link" class="button primary portal-login" target="_top" href="' + escape(loginHref()) + '">Login</a>';
      bindTopLinks();
      return;
    }
    const parts = [find, service, promotion];
    if (session.treasurer) parts.push('<a class="portal-link treasurer" href="' + escape(workspaceHref('treasurer')) + '">Treasurer Work</a>');
    if (session.admin || session.owner) parts.push('<a class="portal-link admin" href="' + escape(workspaceHref('admin')) + '">Admin Work</a>');
    (session.packages || []).forEach(pkg => {
      parts.push('<a class="portal-link package-link" href="' + escape(packageHref(session, pkg.id)) + '" title="' + escape(packageHref(session, pkg.id)) + '">' + escape(pkg.label) + '</a>');
    });
    parts.push('<span class="portal-email" title="Signed in">' + escape(session.email || '') + '</span>');
    parts.push('<button type="button" id="logout-link" class="button portal-login">Logout</button>');
    nav.innerHTML = parts.join('');
    bindTopLinks();
    const logout = byId('logout-link');
    if (logout) logout.addEventListener('click', () => {
      clearSession();
      renderNavbar(null);
    });
  }

  const fromHash = portalFromHash();
  if (fromHash) {
    saveSession(fromHash);
    clearHash();
    renderNavbar(fromHash);
  } else {
    renderNavbar(loadSession());
  }

  byId('search-mode').addEventListener('change', () => { byId('query').placeholder = byId('search-mode').value === 'name' ? 'Enter a name' : 'Enter the complete SJAM ID'; });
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
  // directories have no dutyHours field, so the line is simply left out.
  function dutyLine(member) {
    const hours = Number(member.dutyHours);
    if (member.dutyHours == null || !Number.isFinite(hours)) return '';
    return '<div class="duty-hours"><span>Duty hours</span><strong>' + escape(hours.toLocaleString('en-MY', { maximumFractionDigits: 2 })) + ' h</strong></div>';
  }
  byId('search-form').addEventListener('submit', async event => {
    event.preventDefault();
    const query = byId('query').value.trim().toLowerCase();
    if (!query) return;
    const mode = byId('search-mode').value;
    const button = byId('search-button');
    button.disabled = true;
    button.textContent = 'Searching…';
    byId('message').textContent = '';
    try {
      const payload = await fetchPublic();
      if (!payload || !Array.isArray(payload.members)) throw new Error('The directory returned an invalid response.');
      const members = payload.members.filter(member => mode === 'name' ? String(member.name).toLowerCase().includes(query) : String(member.sjamId).trim().toLowerCase() === query);
      byId('results-title').textContent = members.length + (members.length === 1 ? ' member found' : ' members found');
      byId('updated').textContent = payload.updatedAt ? 'Updated ' + new Date(payload.updatedAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' }) : '';
      byId('results').innerHTML = members.length ? members.map(member => '<article class="card member-card"><div class="member-heading"><div><h2>' + escape(member.name) + '</h2><small>SJAM ID · ' + escape(member.sjamId || 'Not assigned') + '</small></div><span class="pill ' + (['Active', 'Graduated', 'Withdrawn'].includes(member.status) ? member.status : '') + '">' + escape(member.status) + '</span></div>' + dutyLine(member) + (member.awards.length ? member.awards.map(award => '<div class="award-item"><strong>' + escape(award.name) + '</strong><div class="award-meta"><span>' + escape(award.category) + '</span><span>' + escape(award.level) + '</span><time>' + escape(award.date) + '</time></div></div>').join('') : '<div class="award-item muted">No awards recorded yet.</div>') + '</article>').join('') : '<div class="card empty" style="grid-column:1/-1"><strong>No matching member</strong>Try another spelling or check the complete SJAM ID.</div>';
    } catch (error) {
      byId('message').className = 'message error';
      byId('message').textContent = error.message;
      byId('results-title').textContent = 'Member records';
      byId('updated').textContent = '';
      byId('results').innerHTML = '<div class="card empty" style="grid-column:1/-1"><strong>Search unavailable</strong>Please retry when the connection is available.</div>';
      return;
    } finally { button.disabled = false; button.textContent = 'Search members'; }
    const resultsTitle = byId('results-title');
    resultsTitle.focus({ preventScroll: true });
    resultsTitle.scrollIntoView({ block: 'center' });
  });

  // ---- Service Stripe & Star application (public, anonymous) ----
  // The transport + service modules arrive via __SERVICE_SCRIPTS__ (build injects
  // domain + transport + service-applications + service-pdf + service-ui).
  const serviceHost = byId('service-apply');
  const serviceOpen = byId('service-open');
  const serviceTeaser = byId('service-teaser');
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
    if (serviceTeaser) serviceTeaser.hidden = true;
    if (serviceHost) serviceHost.hidden = false;
    if (mountServiceForm(awardType)) {
      const heading = serviceHost.querySelector('h2');
      if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus(); }
      return;
    }
    if (serviceHost) {
      serviceHost.hidden = false;
      serviceHost.innerHTML = '<div class="card empty"><strong>The application form is not ready yet.</strong>Please refresh the page in a moment.</div>';
    }
  }
  if (serviceOpen) serviceOpen.addEventListener('click', () => openServiceForm('ServiceStripeStar'));
  const serviceOpenSSS = byId('service-open-sss');
  if (serviceOpenSSS) serviceOpenSSS.addEventListener('click', () => openServiceForm('SpecialServiceShield'));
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
  const promotionTeaser = byId('promotion-teaser');
  const promotionFrame = byId('promotion-frame');
  function openPromotionForm() {
    if (promotionFrame && !promotionFrame.getAttribute('src')) {
      promotionFrame.src = promotionFrame.dataset.src + (assetVersion ? '&v=' + encodeURIComponent(assetVersion) : '');
    }
    if (promotionTeaser) promotionTeaser.hidden = true;
    if (promotionHost) promotionHost.hidden = false;
    if (promotionHost) promotionHost.scrollIntoView({ block: 'start' });
  }
  const promotionOpen = byId('promotion-open');
  if (promotionOpen) promotionOpen.addEventListener('click', () => {
    if (location.hash !== '#promotion-apply') location.hash = 'promotion-apply';
    else openPromotionForm();
  });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#promotion-apply') openPromotionForm();
  });
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || !event.data || event.data.type !== 'tccd-promotion-height') return;
    if (promotionFrame) promotionFrame.style.height = Math.max(700, Number(event.data.height) || 0) + 'px';
  });
  if (location.hash === '#promotion-apply') openPromotionForm();
})();
