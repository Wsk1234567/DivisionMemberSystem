const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const modulePromise = import('../src/fast-data-google.mjs');
const projectId = 'test-project';
const resource = 'projects/test-project/databases/(default)/documents/items/example';
const timestamp = 1800000000000;
const claims = () => ({ aud: projectId, iss: 'https://securetoken.google.com/' + projectId, exp: timestamp / 1000 + 600, sub: 'example-user', email: 'example@example.invalid', email_verified: true, firebase: { sign_in_provider: 'google.com' } });
const user = () => ({ localId: 'example-user', email: 'example@example.invalid', emailVerified: true, disabled: false, providerUserInfo: [{ providerId: 'google.com' }] });
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const idToken = value => encode({ alg: 'RS256' }) + '.' + encode(value) + '.c2ln';
const reply = (value, status = 200) => new Response(JSON.stringify(value), { status });
const accountPromise = (async () => {
  const keys = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const exported = await webcrypto.subtle.exportKey('pkcs8', keys.privateKey);
  return { keys, account: { project_id: projectId, client_email: 'local@example.invalid', private_key: '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(exported).toString('base64') + '\n-----END PRIVATE KEY-----' } };
})();

test('identity requires remote validation and matching Google identity', async () => {
  const { createGoogleServices } = await modulePromise;
  let calls = 0;
  const services = createGoogleServices({ now: () => timestamp, fetchImpl: async (url, options) => {
    calls++;
    assert.equal(url, 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=local-key');
    assert.equal(JSON.parse(options.body).idToken, idToken(claims()));
    assert.equal(options.redirect, 'manual');
    return reply({ users: [user()] });
  } });
  assert.deepEqual(await services.verifyIdToken(idToken(claims()), { projectId, apiKey: 'local-key' }), claims());
  assert.equal(calls, 1);
  for (const patch of [{ aud: 'other-project' }, { iss: 'wrong' }, { exp: timestamp / 1000 }, { exp: '9999999999' }, { sub: '' }, { sub: 'x'.repeat(129) }, { email: '' }, { email_verified: false }, { firebase: { sign_in_provider: 'password' } }]) {
    await assert.rejects(services.verifyIdToken(idToken({ ...claims(), ...patch }), { projectId, apiKey: 'local-key' }), /Identity verification failed/);
  }
  await assert.rejects(services.verifyIdToken('malformed', { projectId, apiKey: 'local-key' }), /Identity verification failed/);
  assert.equal(calls, 1);
  for (const result of [{ users: [] }, { users: [user(), user()] }, ...[{ localId: 'different' }, { email: 'other@example.invalid' }, { emailVerified: false }, { disabled: true }, { providerUserInfo: [] }].map(patch => ({ users: [{ ...user(), ...patch }] }))]) {
    const denied = createGoogleServices({ now: () => timestamp, fetchImpl: async () => reply(result) });
    await assert.rejects(denied.verifyIdToken(idToken(claims()), { projectId, apiKey: 'local-key' }), /Identity verification failed/);
  }
  for (const fetchImpl of [async () => reply({ secret: 'do-not-expose' }, 400), async () => { throw new Error('do-not-expose'); }, async () => new Response('do-not-expose')]) {
    const denied = createGoogleServices({ now: () => timestamp, fetchImpl });
    await assert.rejects(denied.verifyIdToken(idToken(claims()), { projectId, apiKey: 'local-key' }), { message: 'Identity verification failed.' });
  }
});

test('identity diagnostics expose only allowlisted failure codes, never token or remote contents', async () => {
  const { createGoogleServices } = await modulePromise;
  const services = createGoogleServices({ now: () => timestamp, fetchImpl: async () => reply({ error: { message: 'API key not valid. Please pass a valid API key.' } }, 400) });
  await assert.rejects(services.verifyIdToken(idToken(claims()), { projectId, apiKey: 'local-key' }), /\[API_KEY_INVALID\]/);
  await assert.rejects(services.verifyIdToken(idToken({ ...claims(), aud: 'another-project' }), { projectId, apiKey: 'local-key' }), /\[TOKEN_PROJECT\]/);
  await assert.rejects(services.verifyIdToken(idToken({ ...claims(), exp: 1 }), { projectId, apiKey: 'local-key' }), /\[TOKEN_EXPIRED\]/);
  const unknown = createGoogleServices({ now: () => timestamp, fetchImpl: async () => reply({ error: { message: 'private-token-do-not-show', details: [{ reason: 'private-key-do-not-show' }] } }, 403) });
  await assert.rejects(unknown.verifyIdToken(idToken(claims()), { projectId, apiKey: 'local-key' }), { message: 'Identity verification failed.' });
});

test('Google requests use Worker-compatible manual redirects and never forward credentials to a redirect', async () => {
  const { createGoogleServices } = await modulePromise;
  let requests = 0;
  const services = createGoogleServices({ now: () => timestamp, fetchImpl: async (url, options) => {
    requests += 1;
    if (options.redirect === 'error') throw new TypeError('Unsupported redirect mode');
    assert.equal(options.redirect, 'manual');
    return new Response(null, { status: 302, headers: { Location: 'https://untrusted.example.invalid' } });
  } });
  await assert.rejects(services.verifyIdToken(idToken(claims()), { projectId, apiKey: 'local-key' }), { message: 'Identity verification failed.' });
  assert.equal(requests, 1);
});

test('OAuth signs an ephemeral RS256 assertion and caches only before expiry', async () => {
  const { createGoogleServices } = await modulePromise;
  const { keys, account } = await accountPromise;
  let clock = timestamp, exchanges = 0;
  const services = createGoogleServices({ cryptoImpl: webcrypto, now: () => clock, fetchImpl: async (url, options) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      exchanges++;
      const parameters = new URLSearchParams(options.body);
      assert.equal(parameters.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
      const parts = parameters.get('assertion').split('.');
      assert.deepEqual(JSON.parse(Buffer.from(parts[0], 'base64url')), { alg: 'RS256', typ: 'JWT' });
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url'));
      assert.equal(payload.iss, account.client_email);
      assert.equal(payload.aud, url);
      assert.equal(payload.scope, 'https://www.googleapis.com/auth/datastore');
      assert.equal(payload.iat, Math.floor(clock / 1000));
      assert.equal(payload.exp, payload.iat + 3600);
      assert.equal(await webcrypto.subtle.verify('RSASSA-PKCS1-v1_5', keys.publicKey, Buffer.from(parts[2], 'base64url'), Buffer.from(parts.slice(0, 2).join('.'))), true);
      return reply({ access_token: 'mock-access-' + exchanges, token_type: 'Bearer', expires_in: 120 });
    }
    assert.equal(url, 'https://firestore.googleapis.com/v1/' + resource);
    assert.equal(options.headers.Authorization, 'Bearer mock-access-' + exchanges);
    return reply({ name: resource });
  } });
  const options = { projectId, serviceAccount: JSON.stringify(account) };
  assert.deepEqual(await services.request(options, 'get', resource), { name: resource });
  clock += 59000;
  await services.request({ projectId, serviceAccount: account }, 'get', resource);
  assert.equal(exchanges, 1);
  clock += 1000;
  await services.request(options, 'get', resource);
  assert.equal(exchanges, 2);
  clock += 120000;
  await services.request(options, 'get', resource);
  assert.equal(exchanges, 3);
});

test('project and resource binding reject before network access', async () => {
  const { createGoogleServices } = await modulePromise;
  const { account } = await accountPromise;
  const services = createGoogleServices({ fetchImpl: async () => { assert.fail('Unexpected network access'); } });
  for (const serviceAccount of ['bad-json', null, { ...account, project_id: 'other-project' }]) {
    await assert.rejects(services.request({ projectId, serviceAccount }, 'get', resource), /Invalid service account/);
  }
  for (const name of [resource.replace(projectId, 'other-project'), resource.replace('(default)', 'other'), resource + '/../secret', resource + '/%2e%2e', resource + '?key=secret', resource + '\\secret', 'https://example.invalid/' + resource, resource.replace('/documents/', '/documents-other/')]) {
    await assert.rejects(services.request({ projectId, serviceAccount: account }, 'get', name), /Invalid Firestore resource/);
  }
});

test('Firestore errors and authentication failures never expose response or thrown secrets', async () => {
  const { createGoogleServices } = await modulePromise;
  const { account } = await accountPromise;
  const options = { projectId, serviceAccount: account };
  for (const [status, method, message] of [[404, 'get', null], [404, 'post', 'Firestore request failed.'], [409, 'patch', 'Conflict'], [412, 'post', 'Conflict'], [429, 'get', 'Firestore rate limit.'], [403, 'get', 'Firestore request failed.'], [500, 'get', 'Firestore request failed.']]) {
    const services = createGoogleServices({ cryptoImpl: webcrypto, fetchImpl: async url => url.includes('oauth2') ? reply({ access_token: 'mock-only', token_type: 'Bearer', expires_in: 3600 }) : reply({ error: 'secret-body' }, status) });
    if (message) await assert.rejects(services.request(options, method, resource), { message });
    else assert.equal(await services.request(options, method, resource), null);
  }
  for (const fetchImpl of [async () => reply({ error: 'secret' }, 400), async () => { throw new Error('secret'); }, async () => reply({ access_token: 'secret', token_type: 'Bearer', expires_in: 0 })]) {
    const services = createGoogleServices({ cryptoImpl: webcrypto, fetchImpl });
    await assert.rejects(services.request(options, 'get', resource), { message: 'Google authentication failed.' });
  }
  const invalidKey = createGoogleServices({ cryptoImpl: webcrypto, fetchImpl: async () => assert.fail('Unexpected network access') });
  await assert.rejects(invalidKey.request({ projectId, serviceAccount: { ...account, private_key: 'secret' } }, 'get', resource), { message: 'Google authentication failed.' });
});

test('Firestore quota exhaustion pauses outgoing retries for one minute', async () => {
  const { createGoogleServices } = await modulePromise;
  const { account } = await accountPromise;
  let clock = timestamp, reads = 0;
  const services = createGoogleServices({ cryptoImpl: webcrypto, now: () => clock, fetchImpl: async url => {
    if (url.includes('oauth2')) return reply({ access_token: 'mock-only', token_type: 'Bearer', expires_in: 3600 });
    reads += 1;
    return reply({ error: { status: 'RESOURCE_EXHAUSTED' } }, 429);
  } });
  const options = { projectId, serviceAccount: account };
  await assert.rejects(services.request(options, 'get', resource), /rate limit/);
  await assert.rejects(services.request(options, 'get', resource), /rate limit/);
  assert.equal(reads, 1);
  clock += 60001;
  await assert.rejects(services.request(options, 'get', resource), /rate limit/);
  assert.equal(reads, 2);
});
