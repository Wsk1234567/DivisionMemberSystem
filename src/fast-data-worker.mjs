import './domain.js';
import { createFastDataStore } from './fast-data-store.mjs';
import { createFastDataCore } from './fast-data-core.mjs';
import { createGoogleServices } from './fast-data-google.mjs';

const encoder = new TextEncoder();
const googleServices = createGoogleServices();
async function hash(value) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))), byte => byte.toString(16).padStart(2, '0')).join('');
}
async function readLimitedBody(request, limit) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        throw new Error('Request is too large.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder('utf-8', { fatal: true }).decode(body);
}
export function createWorker({ services = googleServices } = {}) {
  const snapshotCache = {};
  let cacheProject;
  return {
    async fetch(request, env) {
      const allowedOrigin = env.ALLOWED_ORIGIN || 'https://wsk1234567.github.io';
      const origin = request.headers.get('Origin');
      const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Vary': 'Origin' };
      if (origin === allowedOrigin) Object.assign(headers, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '600' });
      const response = (value, status = 200) => new Response(JSON.stringify(value), { status, headers });
      if (origin !== allowedOrigin) return response({ ok: false, error: 'Origin not allowed.' }, 403);
      if (new URL(request.url).pathname !== '/api') return response({ ok: false, error: 'Not found.' }, 404);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
      if (request.method !== 'POST') return response({ ok: false, error: 'POST required.' }, 405);
      try {
        if (env.ENABLED !== 'true') throw new Error('Fast data service is paused.');
        const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
        if (!token || token.length > 8192) throw new Error('Sign-in required.');
        if (Number(request.headers.get('Content-Length') || 0) > 2000000) throw new Error('Request is too large.');
        const payload = await readLimitedBody(request, 2000000);
        const input = JSON.parse(payload);
        const projectId = env.FIRESTORE_PROJECT_ID;
        if (cacheProject !== projectId) { snapshotCache.current = null; cacheProject = projectId; }
        const store = createFastDataStore({
          projectId, hash, snapshotCache, manifestSchema: env.MANIFEST_SCHEMA === '2' ? 2 : 1, byteLength: value => encoder.encode(value).length, validate: globalThis.KPT.validateState,
          request: (method, resource, body) => services.request({ projectId, serviceAccount: env.GOOGLE_SERVICE_ACCOUNT }, method, resource, body)
        });
        const core = createFastDataCore({ domain: globalThis.KPT, store, hash, now: () => new Date().toISOString(), uuid: () => crypto.randomUUID(), verify: value => services.verifyIdToken(value, { projectId, apiKey: env.FIREBASE_WEB_API_KEY }) });
        return response({ ok: true, data: await core.execute(input, token) });
      } catch (error) {
        const message = String(error.message || error);
        const status = /rate limit|quota/i.test(message) ? 429 : /Access denied|Sign-in|sign-in|Owner|token|Identity verification|authentication/i.test(message) ? 403 : /Conflict/.test(message) ? 409 : 400;
        if (status === 429) headers['Retry-After'] = '60';
        return response({ ok: false, error: message.slice(0, 300) }, status);
      }
    }
  };
}
export default createWorker();
