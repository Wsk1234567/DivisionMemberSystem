const oauthUrl = 'https://oauth2.googleapis.com/token';
const encoder = new TextEncoder();

function base64url(value) {
  const bytes = typeof value === 'string' ? encoder.encode(value) : new Uint8Array(value);
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export function createGoogleServices({ fetchImpl = fetch, cryptoImpl = crypto, now = Date.now } = {}) {
  const tokens = new Map();
  const blockedUntil = new Map();
  async function send(url, options, failure) {
    try {
      const response = await fetchImpl(url, { ...options, redirect: 'manual' });
      if (response.status >= 300 && response.status < 400) throw new Error(failure);
      return response;
    } catch {
      throw new Error(failure);
    }
  }
  async function json(response, failure) {
    try {
      return await response.json();
    } catch {
      throw new Error(failure);
    }
  }
  function project(value) {
    if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(value)) throw new Error('Invalid project.');
  }
  async function verifyIdToken(token, { projectId, apiKey }) {
    const failure = 'Identity verification failed.';
    const rejected = code => new Error(failure + ' [' + code + ']');
    let claims;
    try {
      project(projectId);
    } catch { throw rejected('PROJECT_CONFIG'); }
    if (typeof apiKey !== 'string' || !apiKey.trim()) throw rejected('API_KEY_CONFIG');
    apiKey = apiKey.trim();
    try {
      if (typeof token !== 'string') throw new Error();
      const parts = token.split('.');
      if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) throw new Error();
      const header = JSON.parse(atob(parts[0].replace(/-/g, '+').replace(/_/g, '/')));
      claims = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')), value => value.charCodeAt(0))));
      if (header.alg !== 'RS256' || !Number.isFinite(claims.exp) || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128 ||
          typeof claims.email !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(claims.email)) throw new Error();
    } catch {
      throw rejected('TOKEN_FORMAT');
    }
    if (claims.aud !== projectId || claims.iss !== 'https://securetoken.google.com/' + projectId) throw rejected('TOKEN_PROJECT');
    if (claims.exp <= now() / 1000) throw rejected('TOKEN_EXPIRED');
    if (claims.email_verified !== true || claims.firebase?.sign_in_provider !== 'google.com') throw rejected('GOOGLE_IDENTITY_REQUIRED');
    const response = await send('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token })
    }, failure);
    if (!response.ok) {
      let result;
      try { result = await response.json(); } catch { throw rejected('GOOGLE_HTTP_' + response.status); }
      const reason = result?.error?.details?.find(item => typeof item?.reason === 'string')?.reason;
      const message = result?.error?.message;
      const allowed = new Set(['INVALID_ID_TOKEN', 'TOKEN_EXPIRED', 'USER_DISABLED', 'API_KEY_INVALID', 'API_KEY_HTTP_REFERRER_BLOCKED', 'API_KEY_SERVICE_BLOCKED', 'PROJECT_NUMBER_MISMATCH', 'CREDENTIAL_MISMATCH', 'USER_NOT_FOUND', 'OPERATION_NOT_ALLOWED']);
      if (allowed.has(reason)) throw rejected(reason);
      if (allowed.has(message)) throw rejected(message);
      if (typeof message === 'string' && /API key not valid/i.test(message)) throw rejected('API_KEY_INVALID');
      throw new Error(failure);
    }
    const result = await json(response, failure);
    const user = result?.users?.length === 1 && result.users[0];
    if (!user || user.localId !== claims.sub || user.email !== claims.email || user.emailVerified !== true ||
        (user.disabled !== undefined && user.disabled !== false) || !Array.isArray(user.providerUserInfo) ||
        !user.providerUserInfo.some(provider => provider.providerId === 'google.com')) throw rejected('GOOGLE_ACCOUNT_MISMATCH');
    return claims;
  }
  async function accessToken(account) {
    const failure = 'Google authentication failed.';
    const cacheKey = JSON.stringify([account.project_id, account.client_email, account.private_key]);
    const cached = tokens.get(cacheKey);
    if (cached && now() < cached.expiresAt) return cached.token;
    try {
      const issued = Math.floor(now() / 1000);
      const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
      const payload = base64url(JSON.stringify({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: oauthUrl, iat: issued, exp: issued + 3600 }));
      const signingInput = header + '.' + payload;
      const pem = account.private_key;
      if (!/^-----BEGIN PRIVATE KEY-----[\s\S]+-----END PRIVATE KEY-----\s*$/.test(pem)) throw new Error();
      const bytes = Uint8Array.from(atob(pem.replace('-----BEGIN PRIVATE KEY-----', '').replace('-----END PRIVATE KEY-----', '').replace(/\s/g, '')), value => value.charCodeAt(0));
      const key = await cryptoImpl.subtle.importKey('pkcs8', bytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
      const signature = await cryptoImpl.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(signingInput));
      const started = now();
      const response = await send(oauthUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signingInput + '.' + base64url(signature) }).toString() }, failure);
      if (!response.ok) throw new Error();
      const result = await json(response, failure);
      if (typeof result.access_token !== 'string' || !result.access_token || result.token_type !== 'Bearer' || !Number.isFinite(result.expires_in) || result.expires_in <= 0) throw new Error();
      tokens.set(cacheKey, { token: result.access_token, expiresAt: started + Math.min(result.expires_in, 3600) * 1000 - 60000 });
      return result.access_token;
    } catch {
      throw new Error(failure);
    }
  }
  async function request({ projectId, serviceAccount }, method, resource, body) {
    project(projectId);
    let account;
    try {
      account = typeof serviceAccount === 'string' ? JSON.parse(serviceAccount) : serviceAccount;
      if (!account || account.project_id !== projectId || typeof account.client_email !== 'string' || !account.client_email || typeof account.private_key !== 'string') throw new Error();
    } catch {
      throw new Error('Invalid service account for project.');
    }
    const prefix = 'projects/' + projectId + '/databases/(default)/documents';
    if (typeof resource !== 'string' || !(resource === prefix || resource.startsWith(prefix + '/') || /^:(commit|batchGet|beginTransaction|rollback|runQuery)$/.test(resource.slice(prefix.length)) && resource.startsWith(prefix)) ||
        /[%?#\\\s]/.test(resource) || resource.split('/').some(segment => segment === '.' || segment === '..' || !segment)) throw new Error('Invalid Firestore resource.');
    if (typeof method !== 'string' || !['GET', 'POST', 'PATCH', 'DELETE'].includes(method.toUpperCase())) throw new Error('Invalid Firestore method.');
    method = method.toUpperCase();
    if ((blockedUntil.get(projectId) || 0) > now()) throw new Error('Firestore rate limit.');
    const token = await accessToken(account);
    let serialized;
    try {
      serialized = body === undefined ? undefined : JSON.stringify(body);
    } catch {
      throw new Error('Invalid Firestore body.');
    }
    const response = await send('https://firestore.googleapis.com/v1/' + resource, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: serialized }, 'Firestore request failed.');
    if (response.status === 404 && method === 'GET') return null;
    if (response.status === 409 || response.status === 412) throw new Error('Conflict');
    if (response.status === 429) {
      blockedUntil.set(projectId, now() + 60000);
      throw new Error('Firestore rate limit.');
    }
    if (!response.ok) throw new Error('Firestore request failed.');
    if (response.status === 204) return null;
    return json(response, 'Invalid Firestore response.');
  }
  return { verifyIdToken, request };
}
