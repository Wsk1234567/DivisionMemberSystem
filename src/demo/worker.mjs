// Demo site gate (Cloudflare Worker "tccd-demo"). Every file, data included, needs the
// demo login. The password is a Worker secret (DEMO_PASSWORD) and is never in the code.
const COOKIE = 'tccd_demo';
const MAX_AGE = 7 * 24 * 3600;
const encoder = new TextEncoder();
const hex = buffer => [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('');

async function sign(secret, message) {
  const key = await crypto.subtle.importKey('raw', encoder.encode('tccd-demo|' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}
// Compare signatures, not the text itself, so timing says nothing about the password.
const same = async (secret, a, b) => await sign(secret, 'cmp|' + a) === await sign(secret, 'cmp|' + b);
const cookieValue = request => (request.headers.get('Cookie') || '').split(/;\s*/).filter(part => part.startsWith(COOKIE + '=')).map(part => part.slice(COOKIE.length + 1))[0] || '';
async function signedIn(request, env) {
  const [expires, signature] = cookieValue(request).split('.');
  return /^\d+$/.test(expires || '') && Number(expires) > Date.now() && await sign(env.DEMO_PASSWORD, 'session|' + expires) === signature;
}

const SECURITY = {
  // connect-src 'self': the browser itself blocks any call to the live system.
  'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; form-action 'self'; frame-ancestors 'self'; object-src 'self' blob:",
  'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'private, no-cache'
};
const page = (body, status = 200) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TCCD Demo login</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:radial-gradient(120% 70% at 50% 110%,#2a66b8,transparent),linear-gradient(160deg,#0b1222,#142240 55%,#1a3c70);font:16px/1.5 system-ui,"Segoe UI",sans-serif;color:#18243d}
main{width:min(100%,390px);padding:30px;border-radius:20px;background:#fff;box-shadow:0 24px 70px rgba(0,0,0,.35)}h1{margin:0 0 4px;font-size:1.5rem}p{margin:0 0 20px;color:#56607a}label{display:block;margin:0 0 14px;font-weight:600}input{display:block;width:100%;margin-top:6px;padding:12px;border:1px solid #b9c2d6;border-radius:10px;font:inherit}
button{width:100%;padding:13px;border:0;border-radius:999px;background:#1f4f8f;color:#fff;font:inherit;font-weight:700;cursor:pointer}.error{padding:10px 12px;border-radius:10px;background:#fdecec;color:#8f1d1d}</style></head><body><main>${body}</main></body></html>`,
  { status, headers: { ...SECURITY, 'Content-Type': 'text/html; charset=utf-8' } });
const loginPage = (error, status) => page(`<h1>TCCD Member System</h1><p>Demo with fictional data / 虚构资料示范</p>${error ? `<p class="error" role="alert">${error}</p>` : ''}
<form method="post" action="/login"><label>Email<input name="email" type="email" autocomplete="username" required autofocus></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button>Log in</button></form>`, status);
const redirect = (location, cookie) => new Response(null, { status: 303, headers: { Location: location, 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.DEMO_PASSWORD || !env.DEMO_EMAIL) return page('<h1>Demo is not ready</h1><p>The demo password is not set yet. / 还没有设定 demo password。</p>', 503);
    const cookie = (value, age) => `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${url.protocol === 'https:' ? '; Secure' : ''}`;
    if (url.pathname === '/logout') return redirect('/login', cookie('', 0));
    if (url.pathname === '/login') {
      if (request.method !== 'POST') return await signedIn(request, env) ? redirect('/index.html') : loginPage();
      const form = await request.formData().catch(() => new FormData());
      const email = String(form.get('email') || '').trim().toLowerCase();
      const okEmail = await same(env.DEMO_PASSWORD, email, env.DEMO_EMAIL.trim().toLowerCase());
      const okPassword = await same(env.DEMO_PASSWORD, String(form.get('password') || ''), env.DEMO_PASSWORD);
      if (!okEmail || !okPassword) {
        await new Promise(resolve => setTimeout(resolve, 700));
        return loginPage('Wrong email or password. / Email 或 password 不对。', 401);
      }
      const expires = String(Date.now() + MAX_AGE * 1000);
      return redirect('/index.html', cookie(expires + '.' + await sign(env.DEMO_PASSWORD, 'session|' + expires), MAX_AGE));
    }
    if (!await signedIn(request, env)) return request.headers.get('Sec-Fetch-Dest') === 'document' || /\.html$|\/$/.test(url.pathname) ? redirect('/login') : new Response('Login required', { status: 401, headers: SECURITY });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Not allowed', { status: 405 });
    if (url.pathname === '/') url.pathname = '/index.html';
    const asset = await env.ASSETS.fetch(new Request(url, request));
    const response = new Response(asset.body, asset);
    Object.entries(SECURITY).forEach(([name, value]) => response.headers.set(name, value));
    return response;
  }
};
