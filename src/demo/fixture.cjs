'use strict';
// Fictional data for the presentation demo site (scripts/build-demo.mjs).
// 40 members, "Sample 001" to "Sample 040"; each one shows a specific case.
// "Today" in the demo is always 2026-12-01 (see src/demo/demo-site.js).
const KPT = require('../domain.js');

const TODAY = '2026-12-01';
const YEARS = [2022, 2023, 2024, 2025, 2026];
const EMAIL = role => 'preview-' + role + '@example.test';
const OWNER = { email: EMAIL('owner'), owner: true, admin: true, treasurer: true, oc: true, roles: ['owner', 'admin', 'treasurer', 'oc'] };
const pad = (value, size) => String(value).padStart(size, '0');
const at = (date, time) => date + 'T' + (time || '02:00:00') + '.000Z';

// Year-by-year target for one member. eff = that year ends Efficient.
function memberPlans() {
  const plans = [];
  for (let i = 1; i <= 40; i++) {
    const level = 1 + (i * 2) % 5; // Form 1 to 5
    plans.push({ i, form: level, since: 2027 - level, eff: year => (year + i) % 3 !== 0, hours: {}, badges: 1 + i % 3, rank: 0, note: '' });
  }
  const set = (i, values) => Object.assign(plans[i - 1], values);
  const all = () => true;
  const none = () => false;
  set(1, { form: 5, since: 2022, eff: all, badges: 12, rank: 3, hours: { 2026: 96 } });
  set(2, { form: 3, since: 2024, eff: year => year < 2026, hours: { 2026: 59.5 }, full: true });
  set(3, { form: 3, since: 2024, eff: year => year < 2026, dim: 11, full: true });
  set(4, { form: 2, since: 2025, eff: year => year < 2026, inspection: false, full: true });
  set(5, { form: 2, since: 2025, eff: year => year < 2026, exam: 'Fail', full: true });
  set(6, { form: 4, since: 2023, eff: year => year < 2026, exam: 'Pending', full: true });
  set(7, { form: 1, since: 2026, eff: none, hours: { 2026: null }, full: true });
  set(8, { form: 4, since: 2023, eff: year => year < 2026, hours: { 2026: 48 }, full: true, override: 'Represented the division at a national competition during the main duty period (sample reason).' });
  [9, 10, 11, 12, 13].forEach((i, n) => set(i, { form: n + 1, since: 2026 - n, eff: all, pendingService: n + 1 }));
  set(14, { form: 2, since: 2025, eff: all, hours: { 2025: 50, 2026: 64 }, pendingSss: 100 });
  set(15, { form: 3, since: 2024, eff: all, hours: { 2024: 72, 2025: 74, 2026: 70 }, pendingSss: 200 });
  set(16, { form: 5, since: 2022, eff: all, hours: { 2022: 90, 2023: 110, 2024: 118, 2025: 112, 2026: 94 }, pendingSss: 500, rank: 1 });
  set(17, { form: 5, since: 2022, eff: all, hours: { 2022: 160, 2023: 168, 2024: 170, 2025: 172, 2026: 102 }, pendingSss: 750, rank: 2 });
  set(18, { form: 5, since: 2022, eff: all, hours: { 2022: 220, 2023: 225, 2024: 228, 2025: 232, 2026: 110 }, pendingSss: 1000, rank: 3 });
  [19, 20, 21, 22].forEach((i, n) => set(i, { form: n + 2, since: 2025 - n, eff: all, rank: n + 1, badges: 2 + n }));
  set(23, { form: 1, since: 2026, eff: none, badges: 0 });
  set(24, { badges: 1 });
  set(25, { form: 3, since: 2024, badges: 6 });
  set(26, { form: 5, since: 2022, badges: 26, rank: 2 });
  set(27, { form: 1, since: 2026, eff: all });
  set(28, { form: 4, since: 2023, eff: all, hours: { 2023: 66, 2024: 70, 2025: 68, 2026: 72 }, pendingSss: 200 });
  set(29, { form: 2, since: 2025, eff: all, pendingService: 2 });
  set(30, { form: 3, since: 2024, eff: all, pendingService: 3 });
  set(31, { form: 3, since: 2024, eff: all, pendingService: 3 });
  set(32, { form: 5, since: 2022, eff: all, pendingService: 5, rank: 2 });
  set(33, { form: 2, since: 2025, eff: all });
  set(34, { form: 4, since: 2023, eff: all, rank: 2, badges: 5 });
  set(35, { form: 5, since: 2022, eff: all, rank: 3, badges: 8 });
  set(36, { form: 5, since: 2021, eff: all, status: 'Graduated', last: 2025, rank: 3, badges: 7 });
  set(37, { form: 3, since: 2023, eff: none, status: 'Withdrawn', last: 2025, badges: 0 });
  set(38, { form: 2, since: 2025, noSjam: true });
  set(39, { form: 1, since: 2026, joined: '2026-10-05', eff: none, badges: 0, newcomer: true });
  set(40, { form: 'Adult', since: 2022, eff: all, badges: 0 });
  return plans;
}

function build(options) {
  const samplePdf = options.samplePdf; // base64 of a one-page fictional PDF
  let counter = 0;
  const uuid = () => 'demo' + ++counter;
  const files = {};
  const putFile = (id, fileName) => { files[id] = { fileName, mime: 'application/pdf', contentBase64: samplePdf, base64: samplePdf }; return id; };
  const pdfBytes = Buffer.from(samplePdf, 'base64').length;
  let state = KPT.applyRecommendedSetup(KPT.empty(), { actor: OWNER.email, now: at('2022-01-03'), revision: 0, uuid });
  const award = code => state.Catalog.find(row => row.code === code);
  const add = (table, row) => { const saved = KPT.normalize(table, Object.assign({ id: table.slice(0, 3).toUpperCase() + '-' + uuid(), version: 1 }, row)); saved.version = 1; state[table].push(saved); return saved; };
  const plans = memberPlans();
  const memberId = i => 'STU-' + pad(i, 6);
  const active = (plan, year) => year >= plan.since && year <= (plan.last || 2026);

  // ---- Members + yearly enrolment
  plans.forEach(plan => {
    const adult = plan.form === 'Adult';
    const born = adult ? 1988 : 2026 - 12 - plan.form;
    const status = plan.status || 'Active';
    add('Members', {
      id: memberId(plan.i), name: 'Sample ' + pad(plan.i, 3),
      // Place-of-birth code 00 does not exist, so these can never be a real person's IC.
      ic: pad(born % 100, 2) + pad(1 + plan.i % 12, 2) + pad(1 + plan.i % 28, 2) + '-00-' + pad(plan.i, 4),
      sjamId: plan.noSjam ? '' : 'PH00-' + pad(plan.i, 6),
      race: KPT.races[Math.floor(plan.i / 2) % KPT.races.length], form: adult ? 'Adult' : 'Form ' + plan.form,
      joined: plan.joined || Math.max(plan.since, 2021) + '-01-15', status
    });
    YEARS.filter(year => year >= plan.since).forEach(year => {
      const form = adult ? 'Adult' : 'Form ' + Math.min(5, Math.max(1, plan.form - ((plan.last || 2026) - Math.min(year, plan.last || 2026))));
      add('Enrolments', { memberId: memberId(plan.i), year, form, status: year > (plan.last || 2026) ? status : 'Active', effOverride: year === 2026 && plan.override ? 'Efficient' : '', effReason: year === 2026 && plan.override ? plan.override : '' });
    });
  });
  state.sequence = 40;

  // ---- What each member did each year
  const yearFacts = (plan, year) => {
    if (!active(plan, year)) return null;
    if (plan.newcomer) return { dim: 2, inspection: null, exam: null, hours: null };
    const eff = plan.eff(year);
    const current = year === 2026;
    const facts = { eff, dim: eff ? 12 + plan.i % 3 : 7 + plan.i % 4, inspection: eff || plan.i % 2 === 0, exam: eff ? 'Pass' : plan.i % 2 ? 'Fail' : 'Absent', hours: eff ? 61 + (plan.i * 7 + year) % 25 : 24 + (plan.i * 5 + year) % 30 };
    if (current && plan.full) Object.assign(facts, { dim: 13, inspection: true, exam: 'Pass', hours: 72 });
    if (current) ['dim', 'inspection', 'exam'].forEach(key => { if (plan[key] !== undefined) facts[key] = plan[key]; });
    if (year in plan.hours) facts.hours = plan.hours[year];
    return facts;
  };

  // ---- Meetings, Inspection and exams
  const dimDates = ['01-10', '01-24', '02-07', '02-28', '03-14', '04-11', '04-25', '05-09', '06-13', '07-11', '07-25', '08-08', '09-19', '10-31'];
  YEARS.forEach(year => {
    const roster = plans.filter(plan => active(plan, year));
    const facts = new Map(roster.map(plan => [plan.i, yearFacts(plan, year)]));
    const attendance = (activity, plan, present) => add('Attendance', { activityId: activity.id, memberId: memberId(plan.i), present });
    dimDates.forEach((day, n) => {
      const activity = add('Activities', { name: 'Divisional Instructional Meeting ' + (n + 1), date: year + '-' + day, tags: ['DIM'], examType: '' });
      roster.forEach(plan => {
        const fact = facts.get(plan.i);
        if (plan.newcomer && n < 13) return;
        // Spread the missed meetings through the year instead of all at the end.
        const missed = dimDates.length - fact.dim;
        attendance(activity, plan, plan.newcomer || (n * 5 + plan.i * 3) % 14 >= missed);
      });
    });
    const inspection = add('Activities', { name: 'Annual Inspection ' + year, date: year + '-08-15', tags: ['Inspection'], examType: '' });
    roster.forEach(plan => { const value = facts.get(plan.i).inspection; if (value !== null) attendance(inspection, plan, value); });
    // First exam of a member is BFA (New); later years renew or move on to EFA.
    const groups = { 'BFA (New)': [], 'BFA (Renew)': [], 'EFA (New)': [] };
    roster.forEach(plan => {
      const result = facts.get(plan.i).exam;
      if (!result || (year === 2026 && result === 'Pending')) return;
      const nth = year - Math.max(plan.since, 2022);
      groups[nth === 0 ? 'BFA (New)' : nth === 2 ? 'EFA (New)' : 'BFA (Renew)'].push([plan, result]);
    });
    const exam = (name, type, date, entries) => {
      if (!entries.length) return;
      const activity = add('Activities', { name, date, tags: ['Exam'], examType: type });
      entries.forEach(([plan, result]) => {
        const attended = result !== 'Absent';
        attendance(activity, plan, attended);
        add('Exams', { memberId: memberId(plan.i), activityId: activity.id, type, date, result, attended, certificate: result === 'Pass' ? 'SAMPLE-' + year + '-' + pad(plan.i, 3) : '' });
      });
    };
    exam('BFA Examination ' + year, 'BFA (New)', year + '-06-20', groups['BFA (New)']);
    exam('BFA Renewal ' + year, 'BFA (Renew)', year + '-06-21', groups['BFA (Renew)']);
    exam('EFA Examination ' + year, 'EFA (New)', year + '-09-12', groups['EFA (New)']);
    if (year === 2026) {
      exam('BFA Re-examination 2026', 'BFA (Recert)', '2026-11-21', [[plans[5], 'Pending']]);
      exam('Home Nursing Examination 2026', 'Home Nursing', '2026-10-10', [1, 12, 13, 16, 18, 22, 32, 35].map((i, n) => [plans[i - 1], n === 5 ? 'Fail' : 'Pass']));
      exam('AFA Examination 2026', 'AFA', '2026-10-24', [1, 18, 22, 26, 35].map((i, n) => [plans[i - 1], n === 3 ? 'Absent' : 'Pass']));
    }
  });

  // ---- Duty: older years are yearly totals, 2026 is one row per duty plus Previous
  const dutyEvents = [
    ['Merentas Desa First Aid Duty', '2026-01-31'], ['Chinese New Year Carnival Duty', '2026-02-14'], ['School Sports Day Duty', '2026-03-07'],
    ['District Football Tournament Duty', '2026-03-28'], ['Charity Run Duty', '2026-04-18'], ['Blood Donation Drive Duty', '2026-05-16'],
    ['Teachers Day Duty', '2026-05-23'], ['Swimming Gala Duty', '2026-06-27'], ['Community Health Fair Duty', '2026-07-18'],
    ['National Day Parade Duty', '2026-08-29'], ['Badminton Competition Duty', '2026-09-05'], ['Hospital Visit Duty', '2026-09-26'],
    ['Scout Camp Medical Post', '2026-10-17'], ['Year-end Concert Duty', '2026-11-14']
  ].map(([name, date]) => add('Activities', { name, date, tags: ['Other'], examType: '' }));
  const notes = ['', 'First aid station', '', 'Morning shift', '', 'Ambulance standby'];
  plans.forEach(plan => {
    const id = memberId(plan.i);
    let previous = 0;
    YEARS.filter(year => year < 2026 && active(plan, year)).forEach(year => {
      const hours = yearFacts(plan, year).hours;
      add('Duty', { memberId: id, year, hours });
      previous += hours || 0;
    });
    if (!active(plan, 2026)) return;
    let left = yearFacts(plan, 2026).hours;
    if (left == null) return;
    const chunk = left > 100 ? 8 : left > 70 ? 7 : 6;
    for (let n = 0; left > 0 && n < dutyEvents.length; n++) {
      const activity = dutyEvents[(n + plan.i) % dutyEvents.length];
      const hours = n === dutyEvents.length - 1 ? left : Math.min(chunk, left);
      add('DutyRecords', { memberId: id, activityId: activity.id, date: activity.date, year: 2026, hours, note: notes[(n + plan.i) % notes.length] });
      left = Math.round((left - hours) * 100) / 100;
    }
    // Sample 005 and Sample 024 have no Previous yet, to show the reminder.
    if (![5, 24].includes(plan.i)) add('DutyPrevious', { memberId: id, year: 2026, hours: previous, note: previous ? 'Total before 2026' : 'Joined in 2026' });
  });
  dutyEvents.slice(0, 5).forEach((activity, n) => {
    const proof = add('DutyProofs', { activityId: activity.id, fileName: 'Duty attendance ' + (n + 1) + ' (sample).pdf', mime: 'application/pdf', bytes: pdfBytes, uploadedBy: EMAIL('duty'), uploadedAt: at(activity.date, '10:00:00') });
    putFile(proof.id, proof.fileName);
  });

  // ---- Awards: badges, ranks, Service Stripe & Star, SSS
  const give = (plan, code, date, certificate) => {
    const item = award(code);
    add('Awards', { memberId: memberId(plan.i), catalogId: item.id, category: item.category, name: item.name, level: item.level, date, certificate: certificate || '', notes: '' });
  };
  // Ordered so that a few badges already cover different categories.
  const badgeOrder = [1, 2, 7, 12, 17, 22, 5, 10, 13, 20, 26, 9, 3, 4, 6, 8, 11, 14, 15, 16, 18, 19, 21, 23, 24, 25];
  plans.forEach(plan => {
    const first = Math.max(plan.since, 2022);
    const last = plan.last || 2026;
    const span = last - first + 1;
    badgeOrder.slice(0, plan.badges).forEach((badge, n) => {
      const year = first + n % span;
      give(plan, 'PROBADGE_' + pad(badge, 2), year + '-' + pad(3 + n % 8, 2) + '-1' + n % 9, 'SAMPLE-PB-' + pad(plan.i, 3) + '-' + pad(badge, 2));
    });
    for (let rank = 1; rank <= plan.rank; rank++) give(plan, 'PROMOTION_' + rank, Math.min(last, first + rank) + '-0' + (rank + 1) + '-20', 'SJAM/KPT/CNCO/APP/' + String(Math.min(last, first + rank)).slice(2) + '-' + plan.i);
    const id = memberId(plan.i);
    const efficientYears = YEARS.filter(year => KPT.summary(state, id, year).efficient === 'Efficient');
    const issuedYears = efficientYears.filter(year => year < 2026).length;
    for (let n = 1; n <= issuedYears && n !== plan.pendingService; n++) give(plan, 'SERVICE_YEAR_' + n, efficientYears[n - 1] + '-12-05', 'SAMPLE-SS-' + pad(plan.i, 3) + '-' + n);
    const lifetime = KPT.memberLifetimeDutyHours(state, id);
    [100, 200, 500, 750, 1000].filter(tier => lifetime >= tier && tier < (plan.pendingSss || Infinity)).forEach((tier, n) => give(plan, 'SSS_' + tier, Math.min(2026, first + 1 + n) + '-05-08', 'SAMPLE-SSS-' + pad(plan.i, 3) + '-' + tier));
  });

  // ---- Workflow helpers (same functions as the real system)
  const access = { owner: OWNER.email, admins: [EMAIL('secretary')], treasurers: [EMAIL('treasurer')] };
  const run = (request, email, now) => {
    const actor = email === OWNER.email ? OWNER : { email, roles: [] };
    const context = { actor: email, now, uuid, isOwner: !!actor.owner };
    const full = Object.assign({}, request, { revision: state.revision });
    const next = KPT.mutate(state, full, context);
    KPT.appendHubEvents(state, next, full, actor, access, context);
    state = next;
  };
  const lastOf = table => state[table][state[table].length - 1];

  // ---- Annual Activity packages, with documents at every step
  const steps = ['Pending', 'Draft', 'AwaitingOC', 'OCChecked', 'Submitted', 'Approved'];
  const moveDoc = (item, target, date) => {
    const goal = target === 'Rejected' ? 4 : steps.indexOf(target);
    const slug = item.title.replace(/[^A-Za-z0-9]+/g, ' ').trim();
    if (goal >= 1) run({ action: 'docItemUpload', itemId: item.id, fileName: slug + ' (sample).pdf', fileId: putFile('demo-file-' + uuid(), slug + ' (sample).pdf') }, EMAIL('os'), at(date, '01:00:00'));
    if (goal >= 2) run({ action: 'docItemSubmit', itemId: item.id }, EMAIL('os'), at(date, '02:00:00'));
    if (goal >= 3) run({ action: 'docItemCheck', itemId: item.id, approve: true }, EMAIL('oc'), at(date, '03:00:00'));
    if (goal >= 4) run({ action: 'docItemForward', itemId: item.id }, EMAIL('oc'), at(date, '04:00:00'));
    if (target === 'Approved' || target === 'Rejected') run({ action: 'docItemReview', itemId: item.id, approve: target === 'Approved', remarks: target === 'Rejected' ? 'Please add the venue and the time, then submit again (sample).' : '' }, EMAIL('secretary'), at(date, '05:00:00'));
  };
  const packages = {};
  const plan = (activityType, year, eventDate, uploadDate, items) => {
    run({ action: 'createDocPackage', activityType, year, eventDate, ocEmail: EMAIL('oc'), osEmail: EMAIL('os'), otEmail: EMAIL('ot') }, OWNER.email, at(uploadDate, '00:30:00'));
    const pkg = lastOf('DocPackages');
    packages[activityType + year] = pkg.id;
    if (activityType !== 'AGM') run({ action: 'saveDocItemsMeta', packageId: pkg.id, addItems: items.map(([title], n) => ({ title, role: n % 2 ? 'Secretary' : 'Chairperson', dueOffsetDays: -21 + n * 7, required: n < 3 })) }, OWNER.email, at(uploadDate, '00:40:00'));
    state.DocItems.filter(row => row.packageId === pkg.id).map(row => row.id).forEach((id, n) => {
      const target = (items[n] || [])[1] || 'Pending';
      if (target !== 'Pending') moveDoc(state.DocItems.find(row => row.id === id), target, uploadDate);
    });
  };
  const A = 'Approved';
  plan('CadetEnrolment', 2026, '2026-01-10', '2025-12-15', [['Enrolment Notice', A], ['Parent Consent Forms', A], ['New Member List', A]]);
  plan('OrientationDay', 2026, '2026-03-14', '2026-02-20', [['Proposal', A], ['Programme Schedule', A], ['Parent Letter', A], ['Photo Pack', A]]);
  plan('MidTermReview', 2026, '2026-06-06', '2026-05-22', [['Agenda', A], ['Meeting Minutes', 'Rejected'], ['Action Plan', A]]);
  plan('InspectionDay', 2026, '2026-08-15', '2026-07-20', [['Invitation Letter', A], ['Parade Programme', A], ['Attendance Report', A]]);
  plan('Exam', 2026, '2026-11-21', '2026-11-02', [['Exam Application', A], ['Candidate List', 'Submitted'], ['Examiner Invitation', 'OCChecked'], ['Result Sheet', 'Pending']]);
  plan('JuniorCamp', 2026, '2026-12-12', '2026-11-20', [['Camp Proposal', 'Submitted'], ['Risk Assessment', 'AwaitingOC'], ['Menu and Budget', 'Draft'], ['Tent Plan', 'Pending']]);
  plan('AGM', 2027, '2027-01-16', '2026-11-25', [['', A], ['', 'Submitted'], ['', 'Rejected'], ['', 'AwaitingOC'], ['', 'OCChecked'], ['', 'Draft']]);

  // ---- Activity finance books at every step
  const book = (packageKey, name, target, date, incomes, expenses, claims) => {
    const packageId = packages[packageKey] || '';
    run({
      action: 'saveFinanceBook', packageId,
      book: { id: '', version: 0, activityName: name, packageId,
      incomes: incomes.map(r => ({ date, description: r[0], amount: r[1] })),
      expenses: expenses.map(r => ({ date, item: r[0], description: r[1], quantity: r[2], unitCost: r[3], amount: r[4] })),
      reimbursements: claims ? [{ formSeq: 1, treasurerName: 'Sample Treasurer', formDate: date, purpose: name, chequeNo: target === 'Approved' ? 'SAMPLE-0001' : '', amount: claims.reduce((sum, r) => sum + r[2], 0), lines: claims.map((r, n) => ({ lineNo: n + 1, date, invoiceNo: r[0], particular: r[1], total: r[2] })) }] : [] }
    }, EMAIL('ot'), at(date, '01:00:00'));
    const id = lastOf('FinBooks').id;
    const fileName = 'Receipt ' + name + ' (sample).pdf';
    run({ action: 'uploadFinanceAttachment', bookId: id, fileName, mime: 'application/pdf', bytes: pdfBytes, fileId: putFile('demo-file-' + uuid(), fileName) }, EMAIL('ot'), at(date, '01:30:00'));
    const goal = target === 'Rejected' ? 4 : ['Draft', 'x', 'AwaitingOC', 'OCChecked', 'Submitted', 'Approved'].indexOf(target);
    if (goal >= 2) run({ action: 'submitFinBook', bookId: id }, EMAIL('ot'), at(date, '02:00:00'));
    if (goal >= 3) run({ action: 'checkFinBook', bookId: id, approve: true }, EMAIL('oc'), at(date, '03:00:00'));
    if (goal >= 4) run({ action: 'forwardFinBook', bookId: id }, EMAIL('oc'), at(date, '04:00:00'));
    if (target === 'Approved' || target === 'Rejected') run({ action: 'reviewFinBook', bookId: id, approve: target === 'Approved', remarks: target === 'Rejected' ? 'One receipt is missing. Attach it and submit again (sample).' : '' }, EMAIL('treasurer'), at(date, '05:00:00'));
    return id;
  };
  book('CadetEnrolment2026', 'Cadet Enrolment 2026', 'Approved', '2026-01-10', [['Registration fee', 390]], [['Printing', 'Forms', '40', '0.50', 20], ['Refreshment', 'Drinks', '40', '2', 80]]);
  const orientation = book('OrientationDay2026', 'Orientation Day 2026', 'Approved', '2026-03-14', [['Participant fee', 450]], [['Food', 'Lunch', '40', '7', 280], ['Stationery', 'Name tags', '40', '0.80', 32]], [['SAMPLE-101', 'Lunch', 280], ['SAMPLE-102', 'Name tags', 32]]);
  book('InspectionDay2026', 'Annual Inspection 2026', 'Approved', '2026-08-15', [['Division fund', 300]], [['Food', 'Guest refreshment', '20', '8', 160], ['Decoration', 'Stage banner', '1', '95', 95]], [['SAMPLE-201', 'Guest refreshment', 160], ['SAMPLE-202', 'Stage banner', 95]]);
  book('MidTermReview2026', 'Mid-term Review 2026', 'Rejected', '2026-06-06', [['Division fund', 60]], [['Food', 'Snacks', '20', '3', 60]]);
  book('Exam2026', 'BFA Exam November 2026', 'Submitted', '2026-11-21', [['Exam fee', 520]], [['Exam', 'Examiner allowance', '2', '100', 200], ['Training', 'Bandage', '20', '4.50', 90]], [['SAMPLE-301', 'Bandage', 90]]);
  book('JuniorCamp2026', 'Junior Camp 2026', 'AwaitingOC', '2026-11-26', [['Camp fee', 1500]], [['Food', 'Camp meals', '30', '25', 750], ['Transport', 'Bus', '1', '380', 380]]);
  book('AGM2027', 'AGM 2027', 'Draft', '2026-11-28', [['Division fund', 200]], [['Printing', 'AGM booklet', '40', '1.20', 48]]);
  const badminton = book('', 'Badminton Competition 2026', 'Approved', '2026-09-05', [['Registration fee', 1075], ['Sponsor: Sample Shop', 300]], [['Shuttlecock', 'Sample brand', '4', '58/tube', 232], ['Badminton court', 'Hall rental', '1', '350', 350], ['Medals', 'Champion and runner-up', '12', '15', 180]], [['SAMPLE-401', 'Shuttlecock', 232], ['SAMPLE-402', 'Medals', 180]]);

  // ---- Annual Finance: Treasurer lines, one fund note, assets
  const annual = (request, now) => KPT.annualFinApply(state, request, { actor: EMAIL('treasurer'), now, uuid });
  annual({ action: 'annualFinSave', entry: { kind: 'Income', description: 'Membership fees', amount: 2220, date: '2026-02-15' } }, at('2026-02-15'));
  annual({ action: 'annualFinSave', entry: { kind: 'Income', description: 'Donation from Sample Sponsor', amount: 500, date: '2026-04-02' } }, at('2026-04-02'));
  annual({ action: 'annualFinSave', entry: { kind: 'Expense', description: 'First aid supplies', amount: 684.5, date: '2026-05-11' } }, at('2026-05-11'));
  annual({ action: 'annualFinSave', entry: { kind: 'Expense', description: 'Uniform badges', amount: 415, date: '2026-07-03' } }, at('2026-07-03'));
  annual({ action: 'annualFinSave', entry: { kind: 'Income', description: 'Membership fees', amount: 2010, date: '2025-02-16' } }, at('2025-02-16'));
  annual({ action: 'annualFinSave', entry: { kind: 'Expense', description: 'First aid supplies', amount: 590, date: '2025-06-10' } }, at('2025-06-10'));
  annual({ action: 'annualNoteSave', note: { year: 2026, title: 'Badminton Competition fund', refs: ['Income:' + badminton], rows: [
    { date: '2026-08-10', description: 'Fund received from the division', ref: 'SAMPLE-F1', kind: 'In', amount: 800 },
    { date: '2026-08-28', description: 'Hall deposit paid', ref: 'SAMPLE-F2', kind: 'Out', amount: 350 },
    { date: '2026-09-04', description: 'Shuttlecock and medals', ref: 'SAMPLE-F3', kind: 'Out', amount: 412 },
    { date: '2026-09-12', description: 'Balance returned', ref: 'SAMPLE-F4', kind: 'Out', amount: 38 }
  ] } }, at('2026-09-12'));
  [['Canvas stretcher', 2, 2022], ['Camping tent (4-person)', 5, 2024], ['CPR training manikin', 1, 2025], ['First aid bag', 6, 2026]].forEach(([item, quantity, yearAcquired]) => annual({ action: 'assetSave', asset: { item, quantity, yearAcquired } }, at('2026-10-02')));

  // ---- Letter Head (submitted for 2026; 2027 is left for the presenter to make)
  const person = (name, n) => ({ name, email: 'committee' + n + '@example.com', phone: '010-000 000' + n });
  KPT.letterheadSave(state, { submit: true, letterhead: { year: 2026, president: { title: 'DIVISIONAL PRESIDENT', name: 'SAMPLE PRESIDENT' }, officer: { title: 'DIVISIONAL OFFICER', name: 'SAMPLE OFFICER' }, positions: [
    { title: 'DIVISIONAL OFFICER', people: [person('MS. SAMPLE OFFICER', 1)] }, { title: 'DIVISION CHAIRMAN', people: [person('MR. SAMPLE 001', 2)] },
    { title: 'DIVISION HONORARY SECRETARY', people: [person('MS. SAMPLE 022', 3)] }, { title: 'DIVISION HONORARY TREASURER', people: [person('MR. SAMPLE 035', 4)] },
    { title: 'DIVISION STOREKEEPER', people: [person('MS. SAMPLE 018', 5)] }, { title: 'DUTY IN CHARGE', people: [person('MR. SAMPLE 017', 6), person('MS. SAMPLE 026', 7)] }
  ] } }, { actor: EMAIL('secretary'), now: at('2026-01-20'), uuid });

  // ---- Service Stripe & Star / SSS applications, one per status
  const service = (i, type, target, date, year) => {
    const member = state.Members.find(row => row.id === memberId(i));
    const sss = type === 'SSS';
    const owner = { actor: OWNER.email, now: at(date, '06:00:00'), uuid, isOwner: true };
    const { reference: id } = KPT.serviceSubmit(state, { awardType: sss ? 'SpecialServiceShield' : 'ServiceStripeStar', clientRequestId: 'demo-request-' + i, declaredYear: sss ? null : year, declaredTier: sss ? year : null, declaredCurrentSss: sss ? ({ 200: 100, 500: 200, 750: 500 }[year] || 0) : null, applicant: { name: member.name, ic: member.ic, gender: i % 2 ? 'Male' : 'Female', rank: ['Cadet', 'Lance Corporal', 'Corporal', 'Sergeant'][plans[i - 1].rank], joined: member.joined, phone: '010-000 0' + pad(i, 3), email: 'sample' + pad(i, 3) + '@example.com', occupation: 'Student' } }, { actor: 'anonymous', now: at(date), uuid });
    const app = () => state.serviceApplications.find(row => row.id === id);
    const go = (status, extra) => KPT.serviceTransition(state, Object.assign({ applicationId: id, version: app().version, status }, extra), owner);
    if (target === 'PendingSecretary') return id;
    if (target === 'NeedsInfo') { go('NeedsInfo', { remarks: 'Please check your IC number and send your Duty Book (sample).' }); return id; }
    KPT.serviceSave(state, { application: Object.assign({ id, version: app().version, memberId: member.id }, sss ? {} : { confirmedYear: year }) }, owner);
    go('Preparing');
    if (target === 'Preparing') return id;
    const attach = kind => { const fileName = kind + ' ' + member.name + ' (sample).pdf'; const result = KPT.serviceUploadMeta(state, { applicationId: id, kind, fileName, mime: 'application/pdf', bytes: pdfBytes }, owner); putFile(result.attachment.id, fileName); };
    attach('duty');
    if (target === 'AwaitingSignature') { go('AwaitingSignature'); return id; }
    KPT.serviceRequiredSignedKinds(app().confirmedYear, app().awardType).forEach(attach);
    if (target === 'AwaitingOwner') { go('AwaitingOwner'); return id; }
    go('Ready');
    if (target === 'Ready') return id;
    go('Submitted', { submittedAt: date });
    if (target === 'Submitted') return id;
    go('Approved');
    if (target === 'Recorded') KPT.serviceAward(state, { applicationId: id, version: app().version, date, certificate: 'SAMPLE-SS-' + pad(i, 3) }, owner);
    return id;
  };
  service(27, 'SS', 'PendingSecretary', '2026-11-30', 1);
  service(9, 'SS', 'PendingSecretary', '2026-11-29', 1);
  service(28, 'SSS', 'Preparing', '2026-11-27', 200);
  service(12, 'SS', 'AwaitingSignature', '2026-11-24', 4);
  service(29, 'SS', 'AwaitingOwner', '2026-11-20', 2);
  service(30, 'SS', 'NeedsInfo', '2026-11-18', 3);
  service(16, 'SSS', 'Ready', '2026-11-12', 500);
  service(31, 'SS', 'Submitted', '2026-11-05', 3);
  service(32, 'SS', 'Approved', '2026-10-28', 5);
  service(10, 'SS', 'Recorded', '2026-10-20', 2);
  const batchDraft = [service(11, 'SS', 'Preparing', '2026-11-26', 3), service(13, 'SS', 'Preparing', '2026-11-26', 5)];
  KPT.serviceSaveBatch(state, { batch: { year: 2026, title: 'Service Star December 2026', awardType: 'ServiceStripeStar', applicationIds: batchDraft, remarks: 'Sample batch' } }, { actor: EMAIL('secretary'), now: at('2026-11-28'), uuid });

  // ---- Cadet Leader Application (Owner tool)
  const applicant = (i, recommendFor, currentRank, position) => {
    const member = state.Members.find(row => row.id === memberId(i));
    return { recommendFor, memberId: member.id, name: member.name, ic: member.ic, sjamId: member.sjamId, gender: i % 2 ? 'Male' : 'Female', currentRank, position, joinDate: member.joined, phone: '010-000 0' + pad(i, 3), email: 'sample' + pad(i, 3) + '@example.com', dutyHours: String(KPT.memberLifetimeDutyHours(state, member.id)), sss: '200', certNo: '2026-' + i, contributions: 'Led first aid duty teams at school events.\nTrained new members in bandaging and CPR.' };
  };
  KPT.promoAppSave(state, { application: { date: '2026-11-15', applicants: [applicant(35, 'Cadet Leader', 'Sergeant', 'Division Honorary Treasurer'), applicant(34, 'Cadet Sergeant', 'Corporal', 'Squad Leader')], checklist: [1, 2, 3, 4, 5].map(n => ({ answer: n === 3 ? 'NO' : 'YES', comment: n === 3 ? 'To follow' : '' })) } }, { actor: OWNER.email, now: at('2026-11-15'), uuid });

  // ---- Recycle Bin: one duplicate member the Owner deleted
  KPT.validateState(state);
  run({ action: 'save', table: 'Members', year: 2026, row: { name: 'Sample 041 (duplicate)', ic: '130101-00-0041', sjamId: '', race: 'Other', form: 'Form 1', joined: '2026-01-15', status: 'Active' } }, OWNER.email, at('2026-11-22'));
  state = KPT.recycleDelete(state, 'Members', 'STU-000041', { actor: OWNER.email, now: at('2026-11-23'), uuid, revision: state.revision });

  state.updatedAt = at(TODAY, '00:30:00');
  state.publishedRevision = state.revision;
  state = KPT.upgradeState(KPT.validateState(state));
  return { state, files, counter, orientation };
}

// NCO Promotion page (its own small store in the real system).
function promotion(state) {
  const slots = {};
  const slot = (id, date, startTime, endTime, capacity, bookedCount, isOpen) => { slots[id] = { date, startTime, endTime, capacity, bookedCount, isOpen, lastApplicationId: '', createdAt: { $time: Date.parse(at('2026-11-16')) }, updatedAt: { $time: Date.parse(at('2026-11-16')) } }; };
  slot('slot-1', '2026-12-05', '09:00', '10:00', 1, 1, true); // full
  slot('slot-2', '2026-12-05', '10:00', '11:00', 3, 1, true);
  slot('slot-3', '2026-12-05', '14:00', '15:00', 3, 1, true);
  slot('slot-4', '2026-12-06', '09:00', '10:00', 3, 0, true);
  slot('slot-5', '2026-12-06', '21:00', '22:00', 3, 0, false); // closed
  const applications = {};
  [[33, 'Cadet / Member', 'Lance Corporal', 'slot-2'], [34, 'Corporal', 'Sergeant', 'slot-3'], [35, 'Sergeant', 'Cadet Leader', 'slot-1']].forEach(([i, current, rank, interviewSlotId], n) => {
    const member = state.Members.find(row => row.id === 'STU-' + pad(i, 6));
    applications['app-' + i] = { name: member.name, ic: member.ic, sjam: member.sjamId, form: member.form, current, rank, phone: '010-000 0' + pad(i, 3), email: 'sample' + pad(i, 3) + '@example.com', interviewSlotId, reason: 'I am ready to take on more responsibility and guide younger members.', experience: 'Helped at ' + (5 + n) + ' school duties and one camp.', note: n ? '' : 'Free after 10am on Saturday.', createdAt: { $time: Date.parse(at('2026-11-2' + n)) } };
  });
  return { promotionInterviewSlots: slots, promotionApplications: applications };
}

module.exports = { build, promotion, TODAY };
