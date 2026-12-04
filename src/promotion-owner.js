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

const printCss = `
  @page { size: A4 portrait; margin: 14mm; }
  * { box-sizing: border-box; }
  html { background: #ece8e5; }
  body { margin: 0; color: #191719; background: #ece8e5; font-family: Arial, "Noto Sans CJK SC", "Microsoft YaHei", sans-serif; }
  .print-toolbar { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; justify-content: center; gap: 16px; padding: 12px; color: #fff; background: #221f20; }
  .print-toolbar button { border: 0; border-radius: 7px; padding: 10px 18px; color: #fff; background: #922b43; font: 700 14px Arial, sans-serif; cursor: pointer; }
  .sheet { width: 210mm; min-height: 297mm; margin: 18px auto; padding: 15mm 16mm 14mm; background: #fff; box-shadow: 0 8px 30px rgba(42, 28, 33, .16); }
  .masthead { display: flex; justify-content: space-between; gap: 20px; padding-bottom: 12px; border-bottom: 3px solid #8f2941; }
  .eyebrow { margin: 0 0 5px; color: #8f2941; font-size: 10px; font-weight: 800; letter-spacing: .15em; text-transform: uppercase; }
  h1 { margin: 0; font-size: 25px; line-height: 1.12; }
  .private { align-self: flex-start; padding: 6px 9px; border: 1px solid #d7c5ca; border-radius: 999px; color: #6f2134; font-size: 9px; font-weight: 700; letter-spacing: .08em; }
  .candidate { margin: 18px 0 14px; }
  .candidate h2 { margin: 0 0 4px; font-size: 21px; }
  .candidate p { margin: 0; color: #686167; font-size: 12px; }
  .interview { margin: 0 0 18px; padding: 14px 16px; border-radius: 10px; color: #fff; background: #861f39; }
  .interview-label { margin: 0 0 8px; font-size: 9px; font-weight: 800; letter-spacing: .15em; text-transform: uppercase; opacity: .9; }
  .interview-date { margin: 0 0 5px; font-size: 19px; font-weight: 800; line-height: 1.2; }
  .interview-time { margin: 0; font-size: 17px; font-weight: 800; }
  .section { margin-top: 17px; break-inside: avoid; }
  .section-title { margin: 0 0 9px; padding-bottom: 5px; border-bottom: 1px solid #d8d1d4; color: #6f2134; font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 18px; }
  .item { min-width: 0; padding: 7px 0; border-bottom: 1px solid #eee9eb; }
  .item.wide { grid-column: 1 / -1; }
  .label { display: block; margin-bottom: 3px; color: #756e72; font-size: 9px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
  .value { margin: 0; font-size: 11.5px; line-height: 1.48; overflow-wrap: anywhere; white-space: pre-wrap; }
  .narrative { margin-bottom: 9px; padding: 10px 12px; border-left: 3px solid #c7a1ab; background: #faf7f8; break-inside: avoid; }
  .narrative .value { min-height: 20px; }
  .footer { display: flex; justify-content: space-between; gap: 12px; margin-top: 20px; padding-top: 8px; border-top: 1px solid #bfb7ba; color: #777075; font-size: 8.5px; }
  @media print {
    html, body { background: #fff; }
    .print-toolbar { display: none !important; }
    .sheet { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; }
  }
`;

function addTextElement(doc, parent, tag, text, className) {
  const element = doc.createElement(tag);
  if (className) element.className = className;
  element.textContent = text == null || text === '' ? '—' : String(text);
  parent.append(element);
  return element;
}

function addPrintItem(doc, parent, label, value, wide = false) {
  const item = doc.createElement('div');
  item.className = 'item' + (wide ? ' wide' : '');
  addTextElement(doc, item, 'span', label, 'label');
  addTextElement(doc, item, 'p', value, 'value');
  parent.append(item);
}

function addNarrative(doc, parent, label, value) {
  const block = doc.createElement('div');
  block.className = 'narrative';
  addTextElement(doc, block, 'span', label, 'label');
  addTextElement(doc, block, 'p', value, 'value');
  parent.append(block);
}

function formatInterviewDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return date || 'Session requires reassignment / 场次需要重新安排';
  const [year, month, day] = date.split('-').map(Number);
  const readable = new Intl.DateTimeFormat('en-MY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, day)));
  return date + ' · ' + readable;
}

function openApplicationPdf(record, currentSlot) {
  const data = record.data;
  const popup = window.open('', '_blank');
  if (!popup) throw new Error('浏览器阻止了打印视窗。请允许此网站开启 pop-up 后再试。');
  const doc = popup.document;
  doc.documentElement.lang = 'zh-Hans';
  doc.title = 'NCO-Promotion-' + String(data.name || 'Application').replace(/[^A-Za-z0-9_-]+/g, '-');
  doc.head.replaceChildren();
  doc.body.replaceChildren();
  const meta = doc.createElement('meta');
  meta.name = 'viewport';
  meta.content = 'width=device-width,initial-scale=1';
  const title = doc.createElement('title');
  title.textContent = doc.title;
  const style = doc.createElement('style');
  style.textContent = printCss;
  doc.head.append(meta, title, style);

  const toolbar = doc.createElement('div');
  toolbar.className = 'print-toolbar';
  addTextElement(doc, toolbar, 'span', '在打印视窗选择 Save as PDF / 另存为 PDF');
  const printButton = doc.createElement('button');
  printButton.type = 'button';
  printButton.textContent = 'Save as PDF / 保存 PDF';
  printButton.onclick = () => popup.print();
  toolbar.append(printButton);

  const sheet = doc.createElement('main');
  sheet.className = 'sheet';
  const masthead = doc.createElement('header');
  masthead.className = 'masthead';
  const heading = doc.createElement('div');
  addTextElement(doc, heading, 'p', 'TCCD · MEMBER DATA SYSTEM', 'eyebrow');
  addTextElement(doc, heading, 'h1', 'NCO Promotion Application');
  addTextElement(doc, masthead, 'span', 'PRIVATE · OWNER COPY', 'private');
  masthead.prepend(heading);
  sheet.append(masthead);

  const candidate = doc.createElement('section');
  candidate.className = 'candidate';
  addTextElement(doc, candidate, 'h2', data.name || 'Unnamed applicant');
  addTextElement(doc, candidate, 'p', 'Applying for / 申请军阶：' + (data.rank || '—'));
  sheet.append(candidate);

  const slot = currentSlot?.data;
  const interview = doc.createElement('section');
  interview.className = 'interview';
  addTextElement(doc, interview, 'p', 'ONLINE INTERVIEW / 线上面试', 'interview-label');
  addTextElement(doc, interview, 'p', formatInterviewDate(slot?.date || data.interviewDate), 'interview-date');
  const interviewTime = slot ? slot.startTime + ' - ' + slot.endTime : (data.interviewTime || 'Time requires confirmation / 时间待确认');
  addTextElement(doc, interview, 'p', interviewTime + ' · Malaysia Time', 'interview-time');
  sheet.append(interview);

  const details = doc.createElement('section');
  details.className = 'section';
  addTextElement(doc, details, 'h3', 'Applicant Details / 申请人资料', 'section-title');
  const grid = doc.createElement('div');
  grid.className = 'grid';
  for (const [label, value] of [
    ['Name / 姓名', data.name], ['IC', data.ic], ['SJAM ID', data.sjam],
    ['Form (2027) / 年级', data.form], ['Current Rank / 目前军阶', data.current],
    ['Rank Applied For / 申请军阶', data.rank], ['Phone / 电话', data.phone], ['Email', data.email]
  ]) addPrintItem(doc, grid, label, value);
  details.append(grid);
  sheet.append(details);

  const preparation = doc.createElement('section');
  preparation.className = 'section';
  addTextElement(doc, preparation, 'h3', 'Preparation / 申请准备', 'section-title');
  addNarrative(doc, preparation, 'Reason for Applying / 申请原因', data.reason);
  addNarrative(doc, preparation, 'Experience / 工作经验', data.experience);
  addNarrative(doc, preparation, 'Remarks / 备注', data.note);
  sheet.append(preparation);

  const submitted = data.createdAt?.toDate?.().toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'long', timeStyle: 'medium' }) || '—';
  const footer = doc.createElement('footer');
  footer.className = 'footer';
  addTextElement(doc, footer, 'span', 'Submitted / 提交：' + submitted);
  addTextElement(doc, footer, 'span', 'Generated by TCCD Member System');
  sheet.append(footer);
  doc.body.append(toolbar, sheet);
  popup.focus();
  popup.setTimeout(() => popup.print(), 250);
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
    const pdf = document.createElement('button');
    pdf.className = 'button';
    pdf.type = 'button';
    pdf.textContent = 'Save as PDF / 保存 PDF';
    const pdfFeedback = document.createElement('p');
    pdfFeedback.setAttribute('role', 'status');
    pdf.onclick = () => {
      pdfFeedback.textContent = '';
      try {
        openApplicationPdf(record, currentSlot);
      } catch (error) {
        pdfFeedback.textContent = error.message;
      }
    };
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
    card.append(pdf, pdfFeedback, moveLabel, move, feedback);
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
