import { db, errorText } from './promotion-firebase.js';
import { collection, doc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
const form = document.querySelector('#promotion-form');
const application = document.querySelector('#application');
const review = document.querySelector('#review');
const success = document.querySelector('#success');
const message = document.querySelector('#firebase-message');
const send = document.querySelector('#send');
let payload;
let pendingId;
let saving = false;
form.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(form);
  payload = Object.fromEntries(['name', 'sjam', 'form', 'current', 'rank', 'phone', 'email', 'reason', 'experience', 'note'].map(key => [key, String(data.get(key) || '').trim()]));
  if (!payload.name || !payload.reason) { message.textContent = '姓名和申请原因不能只填空格。'; return; }
  pendingId ||= doc(collection(db, 'promotionApplications')).id;
  const list = document.querySelector('#review-data');
  list.replaceChildren();
  for (const [key, label] of [['name', '姓名'], ['sjam', 'SJAM ID'], ['form', '年级'], ['current', '目前军阶'], ['rank', '申请军阶'], ['phone', '电话'], ['email', 'Email'], ['reason', '申请原因'], ['experience', '工作与带队经验'], ['note', '其他想说的']]) {
    const term = document.createElement('dt'), value = document.createElement('dd');
    term.textContent = label; value.textContent = payload[key] || '未填写'; list.append(term, value);
  }
  application.hidden = true; review.hidden = false; message.textContent = '';
  document.querySelector('#review-title').focus();
});
document.querySelector('#back').onclick = () => {
  if (saving) return;
  review.hidden = true; application.hidden = false; form.querySelector('input').focus();
};
send.onclick = async () => {
  if (saving || !payload) return;
  saving = true; send.disabled = true; send.textContent = '提交中…';
  message.textContent = '正在保存，请不要关闭页面。';
  try {
    await setDoc(doc(db, 'promotionApplications', pendingId), {
      ...payload, createdAt: serverTimestamp(), status: 'Pending',
      interviewDate: '', interviewTime: '', interviewLocation: 'Online'
    });
    review.hidden = true; success.hidden = false; message.textContent = '';
    document.querySelector('#success-title').focus(); pendingId = null;
  } catch (error) {
    message.textContent = errorText(error) + ' 如果网络中断，提交结果可能尚未确认，请先联系 Owner 检查，避免重复填写。';
  } finally {
    saving = false; send.disabled = false; send.textContent = '提交申请';
  }
};
document.querySelector('#again').onclick = () => {
  form.reset(); payload = null; success.hidden = true; application.hidden = false;
  form.querySelector('input').focus();
};
