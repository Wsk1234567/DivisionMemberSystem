const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const crypto = require('node:crypto');

function fixture(extra = {}) {
  const pending = [];
  const values = new Map();
  const sandbox = vm.createContext({
    sessionStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) },
    ...extra,
    google: { script: { run: {
      withSuccessHandler(success) {
        return { withFailureHandler(failure) { return { rpc(request) { pending.push({ request, success, failure }); } }; } };
      }
    } } }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/transport.js'), 'utf8'), sandbox);
  return { transport: sandbox.KPTTransport, pending };
}

test('upload retries reuse operation IDs without automatic retries or sharing across sign-outs', async () => {
  const { transport, pending } = fixture({ crypto: crypto.webcrypto, TextEncoder });
  const request = { action: 'serviceUpload', applicationId: 'qa-app', base64: 'fictional-private-content' };
  async function attempt(fail) {
    const response = transport.call(request);
    const rejected = fail ? assert.rejects(response, /offline/) : null;
    const expected = pending.length + 1;
    while (pending.length < expected) await new Promise(resolve => setTimeout(resolve, 1));
    const entry = pending.at(-1);
    entry.success(fail ? { ok: false, error: 'offline' } : { ok: true, data: {} });
    await (rejected || response);
    return entry.request.operationId;
  }
  const first = await attempt(true);
  assert.match(first, /^[a-f0-9-]{36}$/);
  assert.equal(await attempt(false), first);
  transport.clearTokens();
  assert.notEqual(await attempt(false), first);
  assert.doesNotMatch(JSON.stringify(transport.getPerformanceSummary()), /operationId|fictional-private-content/);
});

test('overlapping background reads share one request, not a persistent cache', async () => {
  const { transport, pending } = fixture();
  const first = transport.call({ action: 'liveProbe' });
  const second = transport.call({ action: 'liveProbe' });
  assert.equal(pending.length, 1);
  pending[0].success({ ok: true, data: { revision: 1 } });
  assert.equal((await first).revision, 1);
  assert.equal((await second).revision, 1);
  const next = transport.call({ action: 'liveProbe' });
  assert.equal(pending.length, 2);
  pending[1].success({ ok: true, data: { revision: 2 } });
  assert.equal((await next).revision, 2);
});

test('writes and identity changes prevent sharing older background reads', async () => {
  const { transport, pending } = fixture();
  const calls = [transport.call({ action: 'liveProbe' }), transport.call({ action: 'save' }), transport.call({ action: 'liveProbe' })];
  transport.clearTokens();
  calls.push(transport.call({ action: 'liveProbe' }));
  assert.equal(pending.length, 4);
  pending.forEach(entry => entry.success({ ok: true, data: {} }));
  await Promise.all(calls);
});

test('failed shared reads reject all callers and can be retried', async () => {
  const { transport, pending } = fixture();
  const first = transport.call({ action: 'getHubNotifications' });
  const second = transport.call({ action: 'getHubNotifications' });
  const failures = [assert.rejects(first, /offline/), assert.rejects(second, /offline/)];
  pending[0].success({ ok: false, error: 'offline' });
  await Promise.all(failures);
  const retry = transport.call({ action: 'getHubNotifications' });
  assert.equal(pending.length, 2);
  pending[1].success({ ok: true, data: {} });
  await retry;
});

test('performance diagnostics contain no request payload or account tokens', async () => {
  const { transport, pending } = fixture();
  const saving = transport.call({ action: 'save', ic: 'fake-private-value', sessionToken: 'fake-secret' });
  pending[0].success({ ok: true, data: {} });
  await saving;
  const summary = transport.getPerformanceSummary();
  assert.equal(summary[0].action, 'save');
  assert.equal(summary[0].succeeded, true);
  assert.equal(typeof summary[0].milliseconds, 'number');
  assert.doesNotMatch(JSON.stringify(summary), /fake-private|fake-secret/);
  summary[0].action = 'changed';
  assert.equal(transport.getPerformanceSummary()[0].action, 'save');
});

test('fast route handles ordinary data while PDF, ZIP and Drive retain the original endpoint', async () => {
  const calls = [];
  const { transport } = fixture({
    KPT_CONFIG: { fastApiUrl: 'https://fake.example.test/api', adminUrl: 'https://script.google.com/macros/s/fake/exec', firebaseAuthEnabled: true },
    KPTFirebaseAuth: { token: async () => 'fake-id-token' },
    fetch: async (url, options) => {
      calls.push({ url, options });
      const payload = { ok: true, data: { accepted: true } };
      return { ok: true, json: async () => payload, text: async () => JSON.stringify(payload), headers: { get: () => 'application/json' } };
    }
  });
  await transport.call({ action: 'save', table: 'Members', row: { name: 'Fictional' } });
  assert.equal(calls[0].url, 'https://fake.example.test/api');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer fake-id-token');
  await transport.call({ action: 'serviceList' });
  await transport.call({ action: 'serviceSummary' });
  assert.ok(calls.slice(0, 3).every(call => call.url === 'https://fake.example.test/api'));
  for (const action of ['serviceRemoveAttachment', 'serviceAward', 'dutyReportBundle', 'dutyRecordSave', 'promoAppSave']) await transport.call({ action });
  for (const status of ['NeedsInfo', 'Submitted', 'Approved']) await transport.call({ action: 'serviceTransition', status });
  assert.ok(calls.slice(0, 11).every(call => call.url === 'https://fake.example.test/api'));
  for (const action of ['serviceGetTemplates', 'serviceAttachGenerated', 'serviceUpload', 'serviceDownload', 'serviceBatchBundle', 'dutyImportCommit', 'dutyProofUpload', 'backup', 'restore', 'commitImport']) await transport.call({ action });
  await transport.call({ action: 'serviceTransition', status: 'Ready' });
  assert.ok(calls.slice(11).every(call => call.url.startsWith('https://script.google.com/')));
});

test('fast save failure is not replayed or silently sent to the old backend', async () => {
  let requests = 0;
  const { transport } = fixture({
    KPT_CONFIG: { fastApiUrl: 'https://fake.example.test/api', firebaseAuthEnabled: true },
    KPTFirebaseAuth: { token: async () => 'fake-id-token' },
    fetch: async () => { requests += 1; throw new Error('offline'); }
  });
  await assert.rejects(transport.call({ action: 'save', table: 'Members' }), /offline/);
  assert.equal(requests, 1);
});
