import { app, db, ownerEmail, errorText } from './promotion-firebase.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, setPersistence, browserSessionPersistence } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { collection, deleteDoc, doc, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const auth = getAuth(app);
const notice = document.querySelector('#notice');
const workspace = document.querySelector('#owner-workspace');
const slotHost = document.querySelector('#slots');
const applicationHost = document.querySelector('#applications');
const slotForm = document.querySelector('#slot-form');
const slotFormFeedback = document.querySelector('#slot-form-feedback');
const batchButton = document.querySelector('#create-weekend-slots');
const batchFeedback = document.querySelector('#batch-feedback');
const isOwner = user => user?.emailVerified && user.email === ownerEmail;
let slots = new Map();
let applications = [];

const weekendSlots = [
  ['2026-12-05', '09:00', '10:00'],
  ['2026-12-05', '10:00', '11:00'],
  ['2026-12-05', '11:00', '12:00'],
  ['2026-12-05', '14:00', '15:00'],
  ['2026-12-05', '15:00', '16:00'],
  ['2026-12-05', '16:00', '17:00'],
  ['2026-12-05', '17:00', '18:00'],
  ['2026-12-05', '21:00', '22:00'],
  ['2026-12-06', '09:00', '10:00'],
  ['2026-12-06', '10:00', '11:00'],
  ['2026-12-06', '11:00', '12:00'],
  ['2026-12-06', '14:00', '15:00'],
  ['2026-12-06', '15:00', '16:00'],
  ['2026-12-06', '16:00', '17:00'],
  ['2026-12-06', '17:00', '18:00']
];

function malaysiaDate() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = type => parts.find(part => part.type === type)?.value || '';
  return get('year') + '-' + get('month') + '-' + get('day');
}

function detail(parent, label, value) {
  const row = document.createElement('p');
  row.style.whiteSpace = 'pre-wrap';
  row.style.overflowWrap = 'anywhere';
  row.textContent = label + '：' + (value || '—');
  parent.append(row);
}

function field(label, type, value) {
  const wrapper = document.createElement('label');
  const input = document.createElement('input');
  wrapper.className = 'field';
  wrapper.append(document.createTextNode(label));
  input.type = type;
  input.value = value;
  wrapper.append(input);
  return { wrapper, input };
}

function slotLabel(data) {
  const remaining = Math.max(0, Number(data.capacity || 0) - Number(data.bookedCount || 0));
  return data.date + ' · ' + data.startTime + '–' + (data.endTime || '待补') + ' · 剩余 ' + remaining + ' 位';
}

function validTimeRange(data) {
  return typeof data.startTime === 'string' && typeof data.endTime === 'string' && data.endTime > data.startTime;
}

function usableForMove(record, currentId) {
  const data = record.data;
  return record.id === currentId || (data.isOpen && validTimeRange(data) && data.date >= malaysiaDate() && data.bookedCount < data.capacity);
}

function renderSlots() {
  slotHost.replaceChildren();
  const records = [...slots.values()].sort((a, b) => (a.data.date + 'T' + a.data.startTime).localeCompare(b.data.date + 'T' + b.data.startTime));
  if (!records.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = '还没有 Interview 场次。先在上方建立一个场次。';
    slotHost.append(empty);
    return;
  }
  for (const record of records) {
    const data = record.data;
    const card = document.createElement('article');
    card.className = 'slot-card';
    const heading = document.createElement('h3');
    heading.textContent = data.date + ' · ' + data.startTime + '–' + (data.endTime || '结束时间待补');
    const meta = document.createElement('p');
    meta.className = 'slot-meta';
    meta.textContent = data.bookedCount + ' / ' + data.capacity + ' 人已选择 · ' + (data.isOpen ? 'Open' : 'Closed');
    const fields = document.createElement('div');
    fields.className = 'slot-fields';
    const date = field('日期', 'date', data.date);
    const startTime = field('开始时间', 'time', data.startTime);
    const endTime = field('结束时间', 'time', data.endTime || '');
    const capacity = field('人数上限', 'number', String(data.capacity));
    capacity.input.min = '1';
    capacity.input.step = '1';
    fields.append(date.wrapper, startTime.wrapper, endTime.wrapper, capacity.wrapper);
    const openLabel = document.createElement('label');
    openLabel.className = 'inline-check';
    const open = document.createElement('input');
    open.type = 'checkbox';
    open.checked = data.isOpen;
    openLabel.append(open, document.createTextNode('开放给申请者选择'));
    const actions = document.createElement('div');
    actions.className = 'slot-actions';
    const save = document.createElement('button');
    save.className = 'button primary';
    save.textContent = '保存场次';
    const remove = document.createElement('button');
    remove.className = 'button danger';
    remove.textContent = '删除场次';
    const feedback = document.createElement('p');
    feedback.setAttribute('role', 'status');
    save.onclick = async () => {
      const nextCapacity = Number(capacity.input.value);
      if (!date.input.value || !startTime.input.value || !endTime.input.value || endTime.input.value <= startTime.input.value || !Number.isInteger(nextCapacity) || nextCapacity < 1) {
        feedback.textContent = '请填写有效的日期、开始时间、结束时间和人数上限；结束时间必须晚于开始时间。';
        return;
      }
      if (nextCapacity < data.bookedCount) {
        feedback.textContent = '人数上限不能少于已经选择此场次的人数。';
        return;
      }
      const timeChanged = date.input.value !== data.date || startTime.input.value !== data.startTime || endTime.input.value !== data.endTime;
      if (data.bookedCount > 0 && timeChanged && !confirm('这个场次已有 ' + data.bookedCount + ' 位申请者。保存后请私下通知他们新的日期或时间。继续保存吗？')) return;
      save.disabled = true;
      try {
        await updateDoc(doc(db, 'promotionInterviewSlots', record.id), {
          date: date.input.value,
          startTime: startTime.input.value,
          endTime: endTime.input.value,
          capacity: nextCapacity,
          isOpen: open.checked,
          updatedAt: serverTimestamp()
        });
        feedback.textContent = '场次已保存。';
        await load();
      } catch (error) {
        feedback.textContent = errorText(error);
      } finally {
        save.disabled = false;
      }
    };
    remove.onclick = async () => {
      const warning = data.bookedCount > 0
        ? '这个场次已有 ' + data.bookedCount + ' 位申请者。删除后申请资料会保留，但他们会显示为需要重新分配场次。确定删除吗？'
        : '确定删除这个场次吗？';
      if (!confirm(warning)) return;
      remove.disabled = true;
      try {
        await deleteDoc(doc(db, 'promotionInterviewSlots', record.id));
        await load();
      } catch (error) {
        feedback.textContent = errorText(error);
        remove.disabled = false;
      }
    };
    actions.append(save, remove);
    card.append(heading, meta, fields, openLabel, actions, feedback);
    slotHost.append(card);
  }
}

async function moveApplication(record, nextSlotId, feedback, button) {
  if (!nextSlotId || nextSlotId === record.data.interviewSlotId) {
    feedback.textContent = nextSlotId ? '申请者已经在这个场次。' : '请选择新场次。';
    return;
  }
  button.disabled = true;
  try {
    await runTransaction(db, async transaction => {
      const applicationRef = doc(db, 'promotionApplications', record.id);
      const applicationSnapshot = await transaction.get(applicationRef);
      if (!applicationSnapshot.exists()) throw new Error('申请已经不存在。');
      const currentSlotId = applicationSnapshot.data().interviewSlotId || '';
      const nextSlotRef = doc(db, 'promotionInterviewSlots', nextSlotId);
      const nextSlotSnapshot = await transaction.get(nextSlotRef);
      if (!nextSlotSnapshot.exists()) throw new Error('新场次已经不存在。');
      const nextSlot = nextSlotSnapshot.data();
      if (!nextSlot.isOpen || !validTimeRange(nextSlot) || nextSlot.bookedCount >= nextSlot.capacity) throw new Error('新场次已经关闭、时间不完整或满额。');
      let currentSlotSnapshot = null;
      let currentSlotRef = null;
      if (currentSlotId && currentSlotId !== nextSlotId) {
        currentSlotRef = doc(db, 'promotionInterviewSlots', currentSlotId);
        currentSlotSnapshot = await transaction.get(currentSlotRef);
      }
      if (currentSlotId === nextSlotId) throw new Error('申请者已经在这个场次。');
      transaction.update(nextSlotRef, {
        bookedCount: nextSlot.bookedCount + 1,
        lastApplicationId: record.id,
        updatedAt: serverTimestamp()
      });
      if (currentSlotSnapshot?.exists()) {
        transaction.update(currentSlotRef, {
          bookedCount: Math.max(0, currentSlotSnapshot.data().bookedCount - 1),
          updatedAt: serverTimestamp()
        });
      }
      transaction.update(applicationRef, { interviewSlotId: nextSlotId });
    });
    feedback.textContent = '场次已更改。记得私下通知申请者。';
    await load();
  } catch (error) {
    feedback.textContent = error.code ? errorText(error) : error.message;
  } finally {
    button.disabled = false;
  }
}

function renderApplications() {
  applicationHost.replaceChildren();
  if (!applications.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = '还没有会员申请。';
    applicationHost.append(empty);
    return;
  }
  for (const record of applications) {
    const data = record.data;
    const card = document.createElement('article');
    card.className = 'application-card';
    const title = document.createElement('h2');
    title.textContent = data.name + ' · ' + data.rank;
    card.append(title);
    for (const [key, label] of [['ic', 'IC'], ['sjam', 'SJAM ID'], ['current', '目前军阶'], ['form', '年级'], ['phone', '电话'], ['email', 'Email'], ['reason', '申请原因'], ['experience', '工作经验'], ['note', '备注']]) detail(card, label, data[key]);
    detail(card, '提交时间', data.createdAt?.toDate?.().toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' }));
    const currentSlot = slots.get(data.interviewSlotId);
    const legacyTime = data.interviewDate ? data.interviewDate + ' · ' + (data.interviewTime || '未填时间') : '';
    detail(card, 'Online Interview', currentSlot ? slotLabel(currentSlot.data) : (legacyTime || (data.interviewSlotId ? '原场次已删除，请重新分配' : '尚未分配场次')));
    const moveLabel = document.createElement('label');
    moveLabel.className = 'field';
    moveLabel.append(document.createTextNode('更换 Interview 场次'));
    const select = document.createElement('select');
    select.add(new Option('请选择新场次', ''));
    const available = [...slots.values()].filter(slot => usableForMove(slot, data.interviewSlotId)).sort((a, b) => (a.data.date + a.data.startTime).localeCompare(b.data.date + b.data.startTime));
    for (const slot of available) {
      const option = new Option(slotLabel(slot.data), slot.id);
      option.selected = slot.id === data.interviewSlotId;
      select.add(option);
    }
    moveLabel.append(select);
    const move = document.createElement('button');
    move.className = 'button primary';
    move.textContent = '保存新场次';
    const feedback = document.createElement('p');
    feedback.setAttribute('role', 'status');
    move.onclick = () => moveApplication(record, select.value, feedback, move);
    card.append(moveLabel, move, feedback);
    applicationHost.append(card);
  }
}

async function load() {
  if (!isOwner(auth.currentUser)) return;
  const uid = auth.currentUser.uid;
  notice.textContent = '正在载入场次和申请……';
  try {
    const [slotResult, applicationResult] = await Promise.all([
      getDocsFromServer(collection(db, 'promotionInterviewSlots')),
      getDocsFromServer(query(collection(db, 'promotionApplications'), orderBy('createdAt', 'desc'), limit(100)))
    ]);
    if (auth.currentUser?.uid !== uid || !isOwner(auth.currentUser)) return;
    slots = new Map(slotResult.docs.map(record => [record.id, { id: record.id, data: record.data() }]));
    applications = applicationResult.docs.map(record => ({ id: record.id, data: record.data() }));
    renderSlots();
    renderApplications();
    notice.textContent = '已载入 ' + slots.size + ' 个场次及 ' + applications.length + ' 份申请。';
  } catch (error) {
    if (auth.currentUser?.uid === uid) notice.textContent = errorText(error);
  }
}

slotForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!isOwner(auth.currentUser)) return;
  const data = new FormData(slotForm);
  const date = String(data.get('date') || '');
  const startTime = String(data.get('startTime') || '');
  const endTime = String(data.get('endTime') || '');
  const capacity = Number(data.get('capacity'));
  if (!date || !startTime || !endTime || endTime <= startTime || !Number.isInteger(capacity) || capacity < 1) {
    slotFormFeedback.textContent = '请填写有效的日期、开始时间、结束时间和人数上限；结束时间必须晚于开始时间。';
    return;
  }
  const button = slotForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const slotRef = doc(collection(db, 'promotionInterviewSlots'));
    await setDoc(slotRef, {
      date,
      startTime,
      endTime,
      capacity,
      bookedCount: 0,
      isOpen: true,
      lastApplicationId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    slotForm.reset();
    slotForm.elements.capacity.value = '1';
    slotFormFeedback.textContent = '场次已建立，并已开放给申请者选择。';
    await load();
  } catch (error) {
    slotFormFeedback.textContent = errorText(error);
  } finally {
    button.disabled = false;
  }
});

batchButton.addEventListener('click', async () => {
  if (!isOwner(auth.currentUser)) return;
  batchButton.disabled = true;
  batchFeedback.textContent = '正在检查并建立本周末场次……';
  try {
    const snapshot = await getDocsFromServer(collection(db, 'promotionInterviewSlots'));
    const existing = new Set(snapshot.docs.map(record => {
      const data = record.data();
      return [data.date, data.startTime, data.endTime].join('|');
    }));
    const missing = weekendSlots.filter(slot => !existing.has(slot.join('|')));
    if (!missing.length) {
      batchFeedback.textContent = '本周末 15 个场次都已经存在，没有重复建立。';
      await load();
      return;
    }
    const batch = writeBatch(db);
    for (const [date, startTime, endTime] of missing) {
      batch.set(doc(collection(db, 'promotionInterviewSlots')), {
        date,
        startTime,
        endTime,
        capacity: 3,
        bookedCount: 0,
        isOpen: true,
        lastApplicationId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    await batch.commit();
    const skipped = weekendSlots.length - missing.length;
    batchFeedback.textContent = '已建立 ' + missing.length + ' 个场次' + (skipped ? '，并跳过 ' + skipped + ' 个已存在场次。' : '。');
    await load();
  } catch (error) {
    batchFeedback.textContent = errorText(error);
  } finally {
    batchButton.disabled = false;
  }
});

document.querySelector('#login').onclick = async () => {
  try {
    await setPersistence(auth, browserSessionPersistence);
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  } catch (error) {
    notice.textContent = errorText(error);
  }
};
document.querySelector('#logout').onclick = () => signOut(auth).catch(error => { notice.textContent = errorText(error); });
document.querySelector('#reload').onclick = load;
onAuthStateChanged(auth, user => {
  slotHost.replaceChildren();
  applicationHost.replaceChildren();
  document.querySelector('#identity').textContent = user?.email || '请用 Owner 的 Google 账号登录。';
  document.querySelector('#logout').hidden = !user;
  document.querySelector('#reload').hidden = !isOwner(user);
  workspace.hidden = !isOwner(user);
  if (isOwner(user)) load();
  else notice.textContent = user ? 'Access denied：这个账号不是 Promotion Owner。' : '';
});
