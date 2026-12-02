import { db, errorText } from './promotion-firebase.js';
import { collection, doc, getDocsFromServer, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const form = document.querySelector('#promotion-form');
const application = document.querySelector('#application');
const review = document.querySelector('#review');
const success = document.querySelector('#success');
const message = document.querySelector('#firebase-message');
const slotStatus = document.querySelector('#slot-status');
const slotSelect = document.querySelector('#interview-slot');
const send = document.querySelector('#send');
let slots = new Map();
let payload;
let pendingId;
let saving = false;

function setFormEnabled(enabled) {
  for (const control of form.elements) control.disabled = !enabled;
}

function malaysiaDate() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = type => parts.find(part => part.type === type)?.value || '';
  return get('year') + '-' + get('month') + '-' + get('day');
}

function slotLabel(data) {
  const remaining = Math.max(0, Number(data.capacity || 0) - Number(data.bookedCount || 0));
  return data.date + ' · ' + data.startTime + '–' + data.endTime + ' · ' + remaining + ' place' + (remaining === 1 ? '' : 's') + ' left / 剩余 ' + remaining + ' 位';
}

function availableSlot(record) {
  const data = record.data();
  return data.isOpen === true && Number.isInteger(data.capacity) && Number.isInteger(data.bookedCount)
    && data.capacity > data.bookedCount && typeof data.date === 'string' && data.date >= malaysiaDate()
    && typeof data.startTime === 'string' && typeof data.endTime === 'string' && data.endTime > data.startTime;
}

async function loadSlots() {
  slotStatus.classList.remove('ready');
  slotStatus.replaceChildren(document.createTextNode('Loading available Interview sessions… / 正在载入可选择的面试场次……'));
  application.hidden = false;
  setFormEnabled(false);
  try {
    const result = await getDocsFromServer(collection(db, 'promotionInterviewSlots'));
    const available = result.docs.filter(availableSlot).sort((a, b) => {
      const left = a.data().date + 'T' + a.data().startTime;
      const right = b.data().date + 'T' + b.data().startTime;
      return left.localeCompare(right);
    });
    slots = new Map(available.map(record => [record.id, record.data()]));
    slotSelect.replaceChildren(new Option('Select a session / 请选择场次', ''));
    for (const record of available) slotSelect.add(new Option(slotLabel(record.data()), record.id));
    if (!available.length) {
      slotStatus.textContent = 'Interview times are not open yet. Please return after the Officers publish the sessions. / 面试时间尚未开放，请在 Officer 发布场次后再回来填写。';
      return false;
    }
    slotStatus.textContent = available.length + ' Interview session' + (available.length === 1 ? ' is' : 's are') + ' available. Choose one before submitting. / 目前有 ' + available.length + ' 个可选场次，请在提交前选择。';
    slotStatus.classList.add('ready');
    setFormEnabled(true);
    return true;
  } catch (error) {
    slotStatus.textContent = errorText(error);
    return false;
  }
}

setFormEnabled(false);

function reviewRows() {
  return [
    ['name', 'Name / 姓名'], ['ic', 'IC'], ['sjam', 'SJAM ID'], ['form', 'Form / 年级'],
    ['current', 'Current rank / 目前军阶'], ['rank', 'Rank applied for / 申请军阶'],
    ['phone', 'Phone / 电话'], ['email', 'Email / 电邮'],
    ['interviewSlotId', 'Online Interview / 线上面试', value => slots.has(value) ? slotLabel(slots.get(value)) : 'Unavailable / 已失效'],
    ['reason', 'Reason / 申请原因'], ['experience', 'Experience / 工作与带队经验'], ['note', 'Other notes / 其他备注']
  ];
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(form);
  payload = Object.fromEntries(['name', 'ic', 'sjam', 'form', 'current', 'rank', 'phone', 'email', 'interviewSlotId', 'reason', 'experience', 'note'].map(key => [key, String(data.get(key) || '').trim()]));
  if (!payload.name || !payload.ic || !payload.sjam || !payload.interviewSlotId || !payload.reason) {
    message.textContent = 'Complete every required field. / 请填写所有必填资料。';
    return;
  }
  if (!slots.has(payload.interviewSlotId)) {
    message.textContent = 'Choose an available Interview session. / 请选择仍有名额的面试场次。';
    return;
  }
  pendingId ||= doc(collection(db, 'promotionApplications')).id;
  const list = document.querySelector('#review-data');
  list.replaceChildren();
  for (const [key, label, display] of reviewRows()) {
    const term = document.createElement('dt');
    const value = document.createElement('dd');
    term.textContent = label;
    value.textContent = display ? display(payload[key]) : (payload[key] || 'Not provided / 未填写');
    list.append(term, value);
  }
  application.hidden = true;
  review.hidden = false;
  message.textContent = '';
  document.querySelector('#review-title').focus();
});

document.querySelector('#back').onclick = () => {
  if (saving) return;
  review.hidden = true;
  application.hidden = false;
  form.querySelector('input').focus();
};

send.onclick = async () => {
  if (saving || !payload || !pendingId) return;
  saving = true;
  send.disabled = true;
  send.textContent = 'Sending… / 提交中……';
  message.textContent = 'Saving your application. Keep this page open. / 正在保存，请不要关闭页面。';
  const applicationRef = doc(db, 'promotionApplications', pendingId);
  const slotRef = doc(db, 'promotionInterviewSlots', payload.interviewSlotId);
  try {
    await runTransaction(db, async transaction => {
      const slotSnapshot = await transaction.get(slotRef);
      if (!slotSnapshot.exists()) throw new Error('slot-unavailable');
      const slot = slotSnapshot.data();
      if (!slot.isOpen || slot.date < malaysiaDate() || typeof slot.endTime !== 'string' || slot.endTime <= slot.startTime || slot.bookedCount >= slot.capacity) throw new Error('slot-unavailable');
      transaction.set(applicationRef, { ...payload, createdAt: serverTimestamp() });
      transaction.update(slotRef, {
        bookedCount: slot.bookedCount + 1,
        lastApplicationId: pendingId,
        updatedAt: serverTimestamp()
      });
    });
    review.hidden = true;
    success.hidden = false;
    message.textContent = '';
    document.querySelector('#success-title').focus();
    pendingId = null;
  } catch (error) {
    if (error.message === 'slot-unavailable' || error.code === 'aborted' || error.code === 'failed-precondition') {
      message.textContent = 'That Interview session is no longer available. Choose another session. / 这个面试场次已经没有名额，请重新选择。';
      review.hidden = true;
      await loadSlots();
      if (!application.hidden) slotSelect.focus();
    } else {
      message.textContent = errorText(error) + ' The result may be uncertain after a network interruption; contact the Owner before submitting again. / 网络中断后结果可能尚未确认，请先联络 Owner，避免重复提交。';
    }
  } finally {
    saving = false;
    send.disabled = false;
    send.textContent = 'Send application / 提交申请';
  }
};

document.querySelector('#again').onclick = async () => {
  form.reset();
  payload = null;
  success.hidden = true;
  message.textContent = '';
  await loadSlots();
  if (!application.hidden) form.querySelector('input').focus();
};

loadSlots();
