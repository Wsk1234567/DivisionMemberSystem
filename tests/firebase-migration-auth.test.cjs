const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
function fixture(overrides = {}, http = 200) {
  const claims = { aud: 'tccd-942b9', iss: 'https://securetoken.google.com/tccd-942b9', exp: Date.now() / 1000 + 3600, sub: 'uid-1', email: 'fake@example.test', email_verified: true, firebase: { sign_in_provider: 'google.com' }, ...overrides };
  const token = 'header.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.signature';
  let remoteCalls = 0;
  const sandbox = vm.createContext({
    properties_: () => ({ getProperty: key => ({ FIRESTORE_PROJECT_ID: 'tccd-942b9', FIREBASE_WEB_API_KEY: 'test-public-key' })[key] }),
    Utilities: { base64DecodeWebSafe: text => Buffer.from(text, 'base64url'), newBlob: bytes => ({ getDataAsString: () => bytes.toString() }) },
    UrlFetchApp: { fetch: () => { remoteCalls++; return { getResponseCode: () => http, getContentText: () => JSON.stringify({ users: [{ localId: 'uid-1', email: 'fake@example.test', emailVerified: true }] }) }; } },
    actorFromEmail_: email => ({ email })
  });
  vm.runInContext(read('apps-script/admin/FirebaseIdentity.gs'), sandbox);
  return { verify: () => sandbox.verifyFirebaseIdToken_(token), calls: () => remoteCalls };
}
test('Firebase identity uses remote token validation and never trusts decoded claims alone', () => {
  const valid = fixture();
  assert.equal(valid.verify().email, 'fake@example.test');
  assert.equal(valid.calls(), 1);
  assert.throws(() => fixture({}, 400).verify(), /sign-in failed/);
  assert.throws(() => fixture({ sub: 'forged' }).verify(), /Verified Google/);
  assert.throws(() => fixture({ firebase: { sign_in_provider: 'password' } }).verify(), /Verified Google/);
});
test('Firebase identity rejects foreign projects, unverified emails and expired tokens', () => {
  const foreign = fixture({ aud: 'another-project' });
  assert.throws(() => foreign.verify(), /audience/);
  assert.equal(foreign.calls(), 0);
  assert.throws(() => fixture({ exp: 1 }).verify(), /expiry/);
  assert.throws(() => fixture({ email_verified: false }).verify(), /Verified Google/);
});
test('production fast data routing requires Firebase login and the Firestore public directory', () => {
  const config = JSON.parse(read('config.public.json'));
  assert.equal(config.firebaseAuthEnabled, true);
  assert.equal(config.firebasePublicEnabled, true);
  assert.equal(config.fastApiUrl, 'https://tccd-fast-data.wskang1230.workers.dev/api');
  assert.match(read('src/firebase-admin-auth.js'), /tccd-firebase-uid/);
  assert.match(read('src/transport.js'), /tokens.sessionToken = getTokens\(\).sessionToken/);
  const rules = read('src/promotion.firestore.rules');
  assert.match(rules, /match \/tccdPublic\/directory/);
  assert.doesNotMatch(rules, /match \/tccdPrivate/);
});
test('a token Google accepted is remembered by hash for at most 10 minutes, so each button skips the extra check', () => {
  const claims = { aud: 'tccd-942b9', iss: 'https://securetoken.google.com/tccd-942b9', exp: Date.now() / 1000 + 3600, sub: 'uid-1', email: 'fake@example.test', email_verified: true, firebase: { sign_in_provider: 'google.com' } };
  const token = 'header.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.signature';
  const store = new Map();
  let remoteCalls = 0;
  const crypto = require('node:crypto');
  const sandbox = vm.createContext({
    properties_: () => ({ getProperty: key => ({ FIRESTORE_PROJECT_ID: 'tccd-942b9', FIREBASE_WEB_API_KEY: 'test-public-key' })[key] }),
    Utilities: { base64DecodeWebSafe: text => Buffer.from(text, 'base64url'), newBlob: bytes => ({ getDataAsString: () => bytes.toString() }),
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (alg, text) => Array.from(crypto.createHash('sha256').update(text).digest()).map(b => b > 127 ? b - 256 : b) },
    CacheService: { getScriptCache: () => ({ get: key => (store.get(key) || {}).value || null, put: (key, value, seconds) => { store.set(key, { value, seconds }); } }) },
    UrlFetchApp: { fetch: () => { remoteCalls++; return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ users: [{ localId: 'uid-1', email: 'fake@example.test', emailVerified: true }] }) }; } },
    actorFromEmail_: email => ({ email })
  });
  vm.runInContext(read('apps-script/admin/FirebaseIdentity.gs'), sandbox);
  assert.equal(sandbox.verifyFirebaseIdToken_(token).email, 'fake@example.test');
  assert.equal(sandbox.verifyFirebaseIdToken_(token).email, 'fake@example.test');
  assert.equal(remoteCalls, 1);
  const [[name, entry]] = [...store.entries()];
  assert.match(name, /^fbid:[0-9a-f]{64}$/);
  assert.doesNotMatch(name, /header|signature/);
  assert.ok(entry.seconds <= 600);
  // Expiry and audience are still checked before the cache.
  const expired = 'header.' + Buffer.from(JSON.stringify({ ...claims, exp: 1 })).toString('base64url') + '.signature';
  assert.throws(() => sandbox.verifyFirebaseIdToken_(expired), /expiry/);
});
