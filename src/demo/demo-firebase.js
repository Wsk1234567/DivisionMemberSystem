// Stand-in for Firebase on the demo site: the NCO Promotion pages keep their own code,
// but slots and applications live in this browser's localStorage. Nothing goes online.
const KEY = 'tccd-demo-promotion';
const stamp = value => ({ toDate: () => new Date(value.$time), toMillis: () => value.$time });
const revive = data => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value && value.$time ? stamp(value) : value]));
const flatten = data => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value && value.$now ? { $time: Date.now() } : value && value.toMillis ? { $time: value.toMillis() } : value]));
async function read() {
  const saved = localStorage.getItem(KEY);
  return saved ? JSON.parse(saved) : (await fetch('demo-promotion.json')).json();
}
const write = store => localStorage.setItem(KEY, JSON.stringify(store));
const snapshot = (ref, data) => ({ id: ref.id, ref, exists: () => !!data, data: () => data ? revive(data) : undefined });
const newId = () => 'demo' + Math.random().toString(36).slice(2, 12);
function apply(store, [kind, ref, data]) {
  const table = store[ref.table] || (store[ref.table] = {});
  if (kind === 'delete') delete table[ref.id];
  else if (kind === 'update') { if (!table[ref.id]) throw Object.assign(new Error('not-found'), { code: 'not-found' }); Object.assign(table[ref.id], flatten(data)); }
  else table[ref.id] = flatten(data);
}
async function commit(changes) { const store = await read(); changes.forEach(change => apply(store, change)); write(store); }

export const app = {};
export const db = {};
export const ownerEmail = 'preview-owner@example.test';
export const errorText = error => 'The operation did not finish. / 操作没有完成。错误：' + (error.code || error.message || 'unknown');
export const collection = (_, table) => ({ table });
export const doc = (first, table, id) => first.table ? { table: first.table, id: newId() } : { table, id };
export const orderBy = (field, direction) => rows => rows.sort((a, b) => ((a.data()[field]?.toMillis() || 0) - (b.data()[field]?.toMillis() || 0)) * (direction === 'desc' ? -1 : 1));
export const limit = count => rows => rows.slice(0, count);
export const query = (source, ...steps) => ({ table: source.table, steps });
export async function getDocsFromServer(source) {
  const rows = Object.entries((await read())[source.table] || {}).map(([id, data]) => snapshot({ table: source.table, id }, data));
  return { docs: (source.steps || []).reduce((list, step) => step(list), rows) };
}
export const serverTimestamp = () => ({ $now: true });
export const setDoc = (ref, data) => commit([['set', ref, data]]);
export const updateDoc = (ref, data) => commit([['update', ref, data]]);
export const deleteDoc = ref => commit([['delete', ref]]);
export function writeBatch() { const changes = []; return { set: (ref, data) => changes.push(['set', ref, data]), commit: () => commit(changes) }; }
export async function runTransaction(_, work) {
  const changes = [];
  const result = await work({
    get: async ref => snapshot(ref, ((await read())[ref.table] || {})[ref.id]),
    set: (ref, data) => { changes.push(['set', ref, data]); },
    update: (ref, data) => { changes.push(['update', ref, data]); }
  });
  await commit(changes);
  return result;
}

// Sign-in: whoever passed the demo login page is the Promotion Owner.
const user = { uid: 'demo-owner', email: ownerEmail, emailVerified: true };
const auth = { currentUser: user };
const listeners = [];
const change = next => { auth.currentUser = next; listeners.forEach(listener => listener(next)); };
export const getAuth = () => auth;
export class GoogleAuthProvider { setCustomParameters() {} }
export const browserSessionPersistence = {};
export const setPersistence = async () => {};
export const signInWithPopup = async () => change(user);
export const signOut = async () => change(null);
export const onAuthStateChanged = (_, listener) => { listeners.push(listener); queueMicrotask(() => listener(auth.currentUser)); };
