import { app, db, ownerEmail, errorText } from './promotion-firebase.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, setPersistence, browserSessionPersistence } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collection, query, orderBy, limit, getDocsFromServer, updateDoc, doc } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
const auth = getAuth(app);
const notice = document.querySelector('#notice');
const host = document.querySelector('#applications');
const isOwner = user => user?.emailVerified && user.email === ownerEmail;
function detail(parent, label, value) {
  const row = document.createElement('p');
  row.style.whiteSpace = 'pre-wrap'; row.style.overflowWrap = 'anywhere';
  row.textContent = label + '：' + (value || '—'); parent.append(row);
}
async function load() {
  host.replaceChildren();
  if (!isOwner(auth.currentUser)) return;
  const uid = auth.currentUser.uid;
  notice.textContent = '载入中…';
  try {
    const result = await getDocsFromServer(query(collection(db, 'promotionApplications'), orderBy('createdAt', 'desc'), limit(100)));
    if (auth.currentUser?.uid !== uid || !isOwner(auth.currentUser)) return;
    for (const record of result.docs) {
      const data = record.data(), card = document.createElement('article');
      card.className = 'card';
      const title = document.createElement('h2'); title.textContent = data.name + ' · ' + data.rank; card.append(title);
      for (const [key, label] of [['sjam', 'SJAM ID'], ['current', '目前军阶'], ['form', '年级'], ['phone', '电话'], ['email', 'Email'], ['reason', '申请原因'], ['experience', '工作经验'], ['note', '备注']]) detail(card, label, data[key]);
      detail(card, '提交时间', data.createdAt?.toDate().toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' }));
      detail(card, 'Interview', 'Online，时间由 Owner 之后安排；保存不会自动通知会员');
      const fields = {};
      for (const [key, label, type] of [['interviewDate', '日期', 'date'], ['interviewTime', '时间（马来西亚时间）', 'time']]) {
        const field = document.createElement('label'), input = document.createElement('input');
        field.className = 'field'; field.textContent = label; input.type = type; input.value = data[key] || '';
        field.append(input); card.append(field); fields[key] = input;
      }
      const save = document.createElement('button'); save.className = 'button primary'; save.textContent = '保存 Interview 时间';
      const feedback = document.createElement('p'); feedback.setAttribute('role', 'status');
      save.onclick = async () => {
        save.disabled = true;
        try {
          await updateDoc(doc(db, 'promotionApplications', record.id), { interviewDate: fields.interviewDate.value, interviewTime: fields.interviewTime.value });
          feedback.textContent = '已保存。记得自行通知会员。';
        } catch (error) { feedback.textContent = errorText(error); }
        finally { save.disabled = false; }
      };
      card.append(save, feedback); host.append(card);
    }
    notice.textContent = result.empty ? '还没有申请。' : '已载入 ' + result.size + ' 份申请（最多显示最新 100 份）。';
  } catch (error) { if (auth.currentUser?.uid === uid) notice.textContent = errorText(error); }
}
document.querySelector('#login').onclick = async () => {
  try {
    await setPersistence(auth, browserSessionPersistence);
    const provider = new GoogleAuthProvider(); provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  } catch (error) { notice.textContent = errorText(error); }
};
document.querySelector('#logout').onclick = () => signOut(auth).catch(error => { notice.textContent = errorText(error); });
document.querySelector('#reload').onclick = load;
onAuthStateChanged(auth, user => {
  host.replaceChildren();
  document.querySelector('#identity').textContent = user?.email || '请用 Owner 的 Google 账号登录。';
  document.querySelector('#logout').hidden = !user;
  document.querySelector('#reload').hidden = !isOwner(user);
  if (isOwner(user)) load();
  else notice.textContent = user ? 'Access denied：这个账号不是 Promotion Owner。' : '';
});
