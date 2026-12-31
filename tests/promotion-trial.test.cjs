const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('Promotion remains isolated and loads Firebase without Analytics or Storage', () => {
  const config = read('src/promotion-firebase.js');
  const publicCode = read('src/promotion.js');
  assert.match(config, /tccd-942b9/);
  assert.doesNotMatch(config, /getAnalytics|getStorage/);
  assert.doesNotMatch(publicCode, /signIn|localStorage|KPTTransport/);
  assert.match(publicCode, /createdAt: serverTimestamp\(\)/);
  assert.doesNotMatch(publicCode, /status:\s*['"]Pending['"]/);
});

test('Public Promotion page is bilingual throughout and removes trial language', () => {
  const page = read('src/promotion.html');
  for (const text of [
    'Member application', '会员申请', 'Your details', '个人资料',
    'Rank applied for', '申请军阶', 'Online Interview session', '线上面试场次',
    'Your preparation', '你的准备', 'Review application / 检查申请',
    'Details submitted', '资料已提交'
  ]) assert.match(page, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.doesNotMatch(page, /Firebase 试用版|prototype|只用虚构资料/);
});

test('Promotion requires 2027 identity and contact fields with the agreed placeholders', () => {
  const page = read('src/promotion.html');
  const publicCode = read('src/promotion.js');
  const rules = read('src/promotion.firestore.rules');
  assert.match(page, /placeholder="Tan Zhe Zhe"/);
  assert.match(page, /name="ic" required[^>]+pattern="\[0-9\]\{6\}-\[0-9\]\{2\}-\[0-9\]\{4\}"/);
  assert.match(page, /placeholder="081202-06-1234"/);
  assert.match(page, /SJAM ID \*[^]*name="sjam" required/);
  assert.match(page, /Form \(2027\)/);
  assert.match(page, /placeholder="012-3456789"/);
  assert.match(page, /placeholder="name@gmail.com"/);
  assert.match(publicCode, /!payload\.sjam/);
  assert.match(rules, /text\(request\.resource\.data\.sjam, 1, 40\)/);
});

test('Public page loads only open available slots and submits application plus capacity atomically', () => {
  const page = read('src/promotion.html');
  const publicCode = read('src/promotion.js');
  assert.match(page, /name="interviewSlotId"/);
  assert.match(publicCode, /getDocsFromServer\(collection\(db, 'promotionInterviewSlots'\)\)/);
  assert.match(publicCode, /data\.isOpen === true/);
  assert.match(publicCode, /data\.capacity > data\.bookedCount/);
  assert.match(publicCode, /data\.endTime > data\.startTime/);
  assert.match(publicCode, /data\.startTime \+ '–' \+ data\.endTime/);
  assert.match(publicCode, /runTransaction\(db/);
  assert.match(publicCode, /transaction\.set\(applicationRef/);
  assert.match(publicCode, /bookedCount: slot\.bookedCount \+ 1/);
  assert.match(publicCode, /lastApplicationId: pendingId/);
  assert.match(publicCode, /Interview times are not open yet/);
  assert.match(publicCode, /no longer available/);
});

test('Owner can create, edit, close and remove empty Interview slots', () => {
  const page = read('src/promotion-owner.html');
  const ownerCode = read('src/promotion-owner.js');
  assert.match(page, /建立 Interview 场次/);
  assert.match(page, /name="capacity"/);
  assert.match(page, /name="startTime"/);
  assert.match(page, /name="endTime"/);
  assert.match(ownerCode, /promotionInterviewSlots/);
  assert.match(ownerCode, /bookedCount: 0/);
  assert.match(ownerCode, /isOpen: true/);
  assert.match(ownerCode, /nextCapacity < data\.bookedCount/);
  assert.match(ownerCode, /endTime\.input\.value <= startTime\.input\.value/);
  assert.match(ownerCode, /data\.bookedCount > 0 && timeChanged/);
  assert.match(ownerCode, /申请资料会保留/);
  assert.doesNotMatch(ownerCode, /remove\.disabled = data\.bookedCount > 0/);
});

test('Owner can batch-create the weekend hourly schedule without duplicates', () => {
  const ownerHtml = read('src/promotion-owner.html');
  const ownerCode = read('src/promotion-owner.js');
  assert.match(ownerHtml, /建立 15 个场次/);
  assert.match(ownerCode, /\['2026-12-05', '09:00', '10:00'\]/);
  assert.match(ownerCode, /\['2026-12-05', '21:00', '22:00'\]/);
  assert.match(ownerCode, /\['2026-12-06', '17:00', '18:00'\]/);
  assert.match(ownerCode, /capacity: 3/);
  assert.match(ownerCode, /const missing = weekendSlots\.filter/);
  assert.match(ownerCode, /writeBatch\(db\)/);
});

test('Owner moves an application between slots in one transaction', () => {
  const ownerCode = read('src/promotion-owner.js');
  assert.match(ownerCode, /async function moveApplication/);
  assert.match(ownerCode, /runTransaction\(db/);
  assert.match(ownerCode, /bookedCount: nextSlot\.bookedCount \+ 1/);
  assert.match(ownerCode, /currentSlotSnapshot\.data\(\)\.bookedCount - 1/);
  assert.match(ownerCode, /transaction\.update\(applicationRef, \{ interviewSlotId: nextSlotId \}\)/);
});

test('Owner can save each NCO application as a polished A4 PDF through the print dialog', () => {
  const ownerCode = read('src/promotion-owner.js');
  assert.match(ownerCode, /Save as PDF \/ 保存 PDF/);
  assert.match(ownerCode, /@page \{ size: A4 portrait/);
  assert.match(ownerCode, /function openApplicationPdf\(record, currentSlot\)/);
  assert.match(ownerCode, /popup\.print\(\)/);
  assert.match(ownerCode, /ONLINE INTERVIEW \/ 线上面试/);
  assert.match(ownerCode, /interview-date/);
  assert.match(ownerCode, /interview-time/);
  assert.match(ownerCode, /font-size: 19px; font-weight: 800/);
  assert.match(ownerCode, /font-size: 17px; font-weight: 800/);
  for (const field of ['Applicant Details', 'Reason for Applying', 'Experience', 'Remarks', 'Submitted']) {
    assert.match(ownerCode, new RegExp(field));
  }
  assert.doesNotMatch(ownerCode, /doc\.write|innerHTML|insertAdjacentHTML/);
});

test('Firestore rules pair every public application with one capacity increment', () => {
  const rules = read('src/promotion.firestore.rules');
  assert.match(rules, /match \/promotionInterviewSlots\/\{slotId\}/);
  assert.match(rules, /'date', 'startTime', 'endTime', 'capacity'/);
  assert.match(rules, /allow read: if true/);
  assert.match(rules, /function slotIncremented\(slotId, applicationId\)/);
  assert.match(rules, /bookedCount[\s\S]+bookedCount \+ 1/);
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/promotionApplications/);
  assert.match(rules, /lastApplicationId == applicationId/);
  assert.match(rules, /slotIncremented\(request\.resource\.data\.interviewSlotId, applicationId\)/);
  assert.match(rules, /allow delete: if owner\(\)/);
  assert.match(rules, /!exists\(\/databases\/\$\(database\)\/documents\/promotionInterviewSlots\/\$\(resource\.data\.interviewSlotId\)\)/);
});

test('Promotion applications stay Owner-only and applicant content is immutable', () => {
  const rules = read('src/promotion.firestore.rules');
  const promotionApplications = rules.slice(
    rules.indexOf('match /promotionApplications/{applicationId}'),
    rules.indexOf('match /migrationTrials/')
  );
  assert.match(rules, /email_verified == true/);
  assert.match(rules, /sign_in_provider == 'google.com'/);
  assert.match(rules, /sttjjj1234@gmail.com/);
  assert.match(rules, /match \/promotionApplications\/\{applicationId\} \{\s+allow read: if owner\(\)/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['interviewSlotId'\]\)/);
  assert.match(rules, /allow delete: if false/);
  assert.doesNotMatch(promotionApplications, /request\.resource\.data\.status/);
});

test('Promotion rendering never inserts submitted HTML', () => {
  for (const name of ['src/promotion.js', 'src/promotion-owner.js']) {
    assert.doesNotMatch(read(name), /innerHTML|insertAdjacentHTML/);
    assert.match(read(name), /textContent/);
  }
});

test('Promotion is integrated into the public portal and Owner workspace', () => {
  const publicPage = read('src/public.html');
  const publicCode = read('src/public.js');
  const adminCode = read('src/admin.js');
  const i18n = read('src/i18n.js');
  assert.match(publicPage, /href="#promotion-apply" id="promotion-open"[\s\S]*?NCO Promotion/);
  assert.match(publicPage, /id="promotion-frame"[^>]+data-src="promotion\.html\?embedded=1"/);
  assert.match(publicCode, /openPromotionForm/);
  assert.match(publicCode, /promotionFrame\.dataset\.src/);
  assert.match(publicCode, /tccd-promotion-height/);
  assert.match(adminCode, /\['Promotion', 'Promotion'\]/);
  assert.match(adminCode, /const APP_KEYS = \['Service', 'SpecialServiceShield', 'Promotion'\];/);
  assert.match(adminCode, /promotion-owner\.html\?embedded=1/);
  assert.match(adminCode, /document\.currentScript\.src/);
  assert.match(i18n, /'nav\.Promotion': 'NCO Promotion'/);
});

test('Admin reload button styles stay off the promotion Owner page', () => {
  assert.match(read('src/promotion-owner.html'), /id="reload"/);
  const css = read('src/styles.css');
  assert.match(css, /\.admin-top #reload\{position:absolute/);
  assert.doesNotMatch(css, /^\s*#reload[ {]/m);
});
