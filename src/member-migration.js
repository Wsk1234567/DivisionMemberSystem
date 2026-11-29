import { app, db, ownerEmail, errorText } from './promotion-firebase.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, setPersistence, browserSessionPersistence } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { doc, runTransaction, getDocFromServer, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
const auth = getAuth(app), byId = id => document.getElementById(id);
const reference = doc(db, 'migrationTrials', 'members-20261129');
let snapshot = null, fullState = null, busy = false;
const owner = () => auth.currentUser?.emailVerified && auth.currentUser.email === ownerEmail;
const canonical = rows => JSON.stringify(rows.map(row => Object.fromEntries(KPT.fields.Members.map(key => [key, row[key]]))).sort((first, second) => first.id.localeCompare(second.id)));
function controls() {
  byId('import').disabled = busy || !snapshot || !owner();
  byId('verify').disabled = busy || !snapshot || !owner();
  byId('source').disabled = busy || !owner();
  byId('prepare-backend').disabled = busy || !fullState || !owner();
}
async function operate(work) {
  if (busy || !owner()) return;
  busy = true; controls();
  const uid = auth.currentUser.uid;
  try { const message = await work(); if (auth.currentUser?.uid === uid) byId('notice').textContent = message; }
  catch (error) { if (auth.currentUser?.uid === uid) byId('notice').textContent = error.code ? errorText(error) : error.message; }
  finally { busy = false; controls(); }
}
byId('login').onclick = async () => {
  try {
    await setPersistence(auth, browserSessionPersistence);
    const provider = new GoogleAuthProvider(); provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  } catch (error) { byId('notice').textContent = errorText(error); }
};
byId('logout').onclick = () => signOut(auth).catch(error => { byId('notice').textContent = errorText(error); });
onAuthStateChanged(auth, user => {
  snapshot = null; fullState = null; byId('source').value = ''; byId('summary').textContent = '';
  byId('prepare-workspace').hidden = !owner();
  window.KPTTransport.clearTokens();
  byId('workspace').hidden = !owner(); byId('logout').hidden = !user;
  byId('identity').textContent = user?.email || '尚未登录';
  byId('notice').textContent = user && !owner() ? '这个账号没有迁移权限。' : '';
  controls();
});
byId('source').onchange = async () => {
  snapshot = null; fullState = null; controls();
  const uid = auth.currentUser?.uid;
  try {
    const file = byId('source').files[0];
    if (!file) return;
    if (file.size > 500000) throw new Error('文件过大。');
    const candidate = JSON.parse(await file.text());
    if (auth.currentUser?.uid !== uid || !owner()) return;
    if (candidate.Members?.length !== 51) throw new Error('人数不符。');
    KPT.validateState(candidate);
    if (KPT.tables.some(table => table !== 'Members' && candidate[table].length)) throw new Error('包含其他资料。');
    snapshot = candidate.Members.map(row => Object.fromEntries(KPT.fields.Members.map(key => [key, row[key]])));
    fullState = candidate;
    byId('summary').textContent = '51 位会员 · 保留内部编号和版本 · 不迁移其他表';
    byId('notice').textContent = '本地检查通过。确认后才会写入 Firebase。';
  } catch { byId('notice').textContent = '副本检查未通过，请选择正确的 members-staging.json。'; }
  controls();
};
byId('import').onclick = () => operate(async () => {
  const members = snapshot;
  await runTransaction(db, async transaction => {
    if ((await transaction.get(reference)).exists()) throw new Error('副本已经存在，不会覆盖。请用下方按钮核对。');
    transaction.set(reference, { schema: 1, count: 51, members, createdAt: serverTimestamp() });
  });
  return '私人副本已保存。请重新读取对比，正式系统没有切换。';
});
byId('verify').onclick = () => operate(async () => {
  const result = await getDocFromServer(reference);
  if (!result.exists()) throw new Error('试跑区还没有副本。');
  if (result.data().count !== 51 || canonical(result.data().members) !== canonical(snapshot)) throw new Error('资料对比不一致，不能切换。');
  return '核对通过：51 人全部会员字段、编号和版本一致。仍未切换正式系统。';
});
byId('prepare-backend').onclick = () => operate(async () => {
  if (!confirm('这会先备份旧系统，再在 Firestore 建立私人后台副本。不会切换入口。继续？')) return '操作已取消，没有准备后台。';
  const token = await auth.currentUser.getIdToken();
  window.KPTTransport.clearTokens();
  await window.KPTTransport.loginWithIdToken(token);
  const result = await window.KPTTransport.call({ action: 'migrationPrepareFirestore', state: fullState });
  if (!result.verified || result.count !== 51 || result.activeBackend !== 'sheets') throw new Error('迁移核对结果不正确，不要切换。');
  return '51 人后台已准备并核对，旧系统仍然启用。按发布清单做权限和速度验收后才允许切换。';
});
