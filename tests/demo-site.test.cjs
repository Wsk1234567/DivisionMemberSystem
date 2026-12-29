const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const KPT = require('../src/domain.js');
const demo = require('../src/demo/fixture.cjs');

const { state, files } = demo.build({ samplePdf: 'JVBERi0=' });
const member = number => state.Members.find(row => row.name === 'Sample ' + String(number).padStart(3, '0'));
const year = number => KPT.summary(state, member(number).id, 2026);

test('demo data is valid and only holds fictional people', () => {
  KPT.validateState(state);
  assert.equal(state.Members.length, 40);
  state.Members.forEach(row => {
    assert.match(row.name, /^Sample \d{3}$/);
    if (row.ic) assert.match(row.ic, /^\d{6}-00-\d{4}$/);
    if (row.sjamId) assert.match(row.sjamId, /^PH00-\d{6}$/);
  });
  const text = JSON.stringify(state) + JSON.stringify(demo.promotion(state));
  (text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || []).forEach(email => assert.match(email, /@example\.(com|test)$/));
  assert.ok(Object.keys(files).length > 20);
});

test('demo data covers met, not met and pending Efficient cases', () => {
  const efficient = number => year(number).efficient;
  assert.equal(efficient(1), 'Efficient');
  [2, 3, 4, 5, 6, 7].forEach(number => assert.notEqual(efficient(number), 'Efficient', 'Sample 00' + number));
  assert.equal(new Set(state.serviceApplications.map(app => app.status)).size >= 7, true);
  assert.ok(new Set(state.FinBooks.map(book => book.status)).size >= 4);
  assert.ok(state.FinIncomes.length && state.FinExpenses.length && state.DutyRecords.length && state.Trash.length);
});

test('demo login gate lets nobody in without the right email and password', async () => {
  const worker = (await import('../src/demo/worker.mjs')).default;
  const env = { DEMO_EMAIL: 'tester@example.com', DEMO_PASSWORD: 'unit-test-only', ASSETS: { fetch: async () => new Response('page') } };
  const get = (url, headers) => worker.fetch(new Request('https://demo.example' + url, { headers }), env);
  const login = body => worker.fetch(new Request('https://demo.example/login', { method: 'POST', body: new URLSearchParams(body) }), env);
  assert.equal((await get('/demo-private.json')).status, 401);
  assert.equal((await get('/admin.html')).headers.get('Location'), '/login');
  assert.equal((await get('/demo-private.json', { Cookie: 'tccd_demo=9999999999999.00' })).status, 401);
  assert.equal((await login({ email: 'tester@example.com', password: 'wrong' })).status, 401);
  assert.equal((await login({ email: 'other@example.com', password: 'unit-test-only' })).status, 401);
  const ok = await login({ email: 'Tester@example.com', password: 'unit-test-only' });
  const cookie = ok.headers.get('Set-Cookie');
  assert.match(cookie, /HttpOnly; SameSite=Lax; Secure/);
  const page = await get('/admin.html', { Cookie: cookie.split(';')[0] });
  assert.equal(await page.text(), 'page');
  assert.match(page.headers.get('Content-Security-Policy'), /connect-src 'self'/);
  assert.equal((await worker.fetch(new Request('https://demo.example/'), { ...env, DEMO_PASSWORD: '' })).status, 503);
});

test('demo files never reach the published site', () => {
  const build = fs.readFileSync(path.join(__dirname, '../scripts/build.mjs'), 'utf8');
  assert.doesNotMatch(build, /src\/demo\/|demo-site|build-demo/);
});
