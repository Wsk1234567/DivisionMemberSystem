// Demo site only (scripts/build-demo.mjs). Loaded first on every page.
(function () {
  'use strict';
  // ---- The demo's "today" is always 2026-12-01, so the sample year never looks empty.
  const RealDate = Date;
  const DAY = 86400000;
  const KL = 8 * 3600000;
  const shift = Math.floor((RealDate.now() + KL) / DAY) * DAY - RealDate.UTC(2026, 11, 1);
  const now = () => RealDate.now() - shift;
  window.Date = new Proxy(RealDate, {
    construct: (target, args) => args.length ? new target(...args) : new target(now()),
    apply: () => new RealDate(now()).toString(),
    get: (target, key) => key === 'now' ? now : Reflect.get(target, key)
  });

  // ---- The visitor's own copy of the data, in this browser only
  const STAMP = 'tccd-demo-stamp';
  const ROLE = 'tccd-demo-role';
  const ROLES = [['owner', 'Owner (everything)'], ['admin', 'Secretary / Admin'], ['treasurer', 'Treasurer'], ['duty', 'Duty In Charge']];
  let database = null;
  let mine = '';
  const open = () => database || (database = new Promise((resolve, reject) => {
    const request = indexedDB.open('tccd-demo', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('session');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
  const tx = async (mode, work) => {
    const store = (await open()).transaction('session', mode).objectStore('session');
    return new Promise((resolve, reject) => { const request = work(store); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  };
  const load = () => tx('readonly', store => store.get('current'));
  const logout = async () => { await fetch('/logout', { method: 'POST' }); location.href = '/login'; await new Promise(() => {}); };
  window.KPTDemoStore = {
    load,
    async loadIfChanged() {
      const stamp = localStorage.getItem(STAMP) || '';
      if (stamp === mine) return null;
      mine = stamp;
      return load();
    },
    async save(session) {
      await tx('readwrite', store => store.put(session, 'current'));
      mine = RealDate.now() + '-' + Math.random().toString(36).slice(2);
      localStorage.setItem(STAMP, mine);
    },
    role() { const saved = localStorage.getItem(ROLE); return ROLES.some(([role]) => role === saved) ? saved : ''; },
    setRole(role) { localStorage.setItem(ROLE, role); const select = document.getElementById('demo-role'); if (select) select.value = role; },
    logout
  };

  // ---- The public search shows the visitor's own changes too
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, options) => {
    if (String(input) !== 'demo-public.json') return realFetch(input, options);
    const saved = localStorage.getItem(STAMP) ? await load() : null;
    const session = saved || await (await realFetch('demo-private.json')).json();
    return new Response(JSON.stringify(window.KPT.projectPublic(session.state)), { headers: { 'Content-Type': 'application/json' } });
  };

  function toast(text) {
    const box = document.createElement('div');
    box.className = 'demo-toast';
    box.setAttribute('role', 'status');
    box.textContent = text;
    document.body.append(box);
    setTimeout(() => box.remove(), 4500);
  }
  // Google Drive, Telegram and other outside links have nothing behind them here.
  document.addEventListener('click', event => {
    const link = event.target.closest && event.target.closest('a[href]');
    if (!link || !/^https?:/.test(link.href) || new URL(link.href).origin === location.origin) return;
    event.preventDefault();
    event.stopPropagation();
    toast('Demo only: this link opens Google Drive or another outside service in the real system. / Demo 不会连去外面的服务。');
  }, true);

  async function reset() {
    if (!confirm('Reset the demo? Everything changed in this browser goes back to the sample data. / 重设 demo？这个浏览器里改过的东西会恢复成原本的 sample data。')) return;
    await tx('readwrite', store => store.clear());
    localStorage.clear();
    sessionStorage.clear();
    await new Promise(resolve => { const request = indexedDB.deleteDatabase('kpt-letter-tools'); request.onsuccess = request.onerror = request.onblocked = resolve; });
    location.href = 'index.html';
  }
  document.addEventListener('DOMContentLoaded', () => {
    const banner = document.getElementById('demo-banner');
    if (!banner) {
      if (window.top !== window) return; // the page around this one already says it
      const line = document.createElement('div');
      line.className = 'demo-bar';
      line.style.cssText = 'padding:7px 14px;background:#fff5dc;color:#6c5000;text-align:center;font-size:.8rem';
      line.textContent = 'Demo · fictional data';
      document.body.prepend(line);
      return;
    }
    const admin = !!document.getElementById('navigation');
    banner.innerHTML = '<strong>Demo · fictional data</strong>'
      + (admin ? '<a class="demo-go" href="index.html">← Open public directory</a>' : '<a class="demo-go" href="admin.html">Enter admin side →</a>')
      + (admin ? '<label>View as <select id="demo-role">' + ROLES.map(([value, label]) => '<option value="' + value + '">' + label + '</option>').join('') + '</select></label><a href="sample-import-members.xlsx" download>Sample Excel</a>' : '')
      + '<button type="button" id="demo-reset">Reset demo</button><button type="button" id="demo-logout">Log out</button>';
    const directory = document.getElementById('public-link');
    if (directory) { // from the small print at the bottom to a button under the logo
      directory.removeAttribute('target');
      directory.textContent = '← Open public directory';
      document.querySelector('.sidebar .brand').after(directory);
    }
    const select = document.getElementById('demo-role');
    if (select) {
      select.value = window.KPTDemoStore.role() || 'owner';
      select.addEventListener('change', () => { window.KPTDemoStore.setRole(select.value); location.href = 'admin.html'; });
    }
    document.getElementById('demo-reset').addEventListener('click', reset);
    document.getElementById('demo-logout').addEventListener('click', logout);
  });
})();
