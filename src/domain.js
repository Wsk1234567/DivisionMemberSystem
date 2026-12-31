(function (root) {
  'use strict';
  const fields = {
    Members: ['id', 'version', 'name', 'ic', 'sjamId', 'race', 'form', 'joined', 'status'],
    Activities: ['id', 'version', 'name', 'date', 'tags', 'examType', 'archived'],
    Attendance: ['id', 'version', 'activityId', 'memberId', 'present'],
    Exams: ['id', 'version', 'memberId', 'activityId', 'type', 'date', 'result', 'attended', 'certificate', 'archived'],
    Duty: ['id', 'version', 'memberId', 'year', 'hours'],
    DutyRecords: ['id', 'version', 'memberId', 'activityId', 'date', 'year', 'hours', 'note'],
    DutyPrevious: ['id', 'version', 'memberId', 'year', 'hours', 'note'],
    DutyProofs: ['id', 'version', 'activityId', 'fileName', 'mime', 'bytes', 'uploadedBy', 'uploadedAt'],
    Awards: ['id', 'version', 'memberId', 'catalogId', 'category', 'name', 'date', 'level', 'certificate', 'notes', 'archived'],
    Enrolments: ['id', 'version', 'memberId', 'year', 'form', 'status', 'effOverride', 'effReason'],
    Catalog: ['id', 'version', 'code', 'sortOrder', 'kind', 'category', 'name', 'level', 'eligibilityMetric', 'eligibilityThreshold', 'archived'],
    FinBooks: ['id', 'version', 'activityName', 'packageId', 'status', 'remarks', 'rejectStage', 'submittedBy', 'submittedAt', 'checkedBy', 'checkedAt', 'forwardedBy', 'forwardedAt', 'reviewedBy', 'reviewedAt'],
    FinIncomes: ['id', 'version', 'bookId', 'date', 'description', 'amount'],
    FinExpenses: ['id', 'version', 'bookId', 'date', 'item', 'description', 'quantity', 'unitCost', 'amount'],
    FinReimbursements: ['id', 'version', 'bookId', 'formSeq', 'treasurerName', 'formDate', 'purpose', 'chequeNo', 'amount'],
    FinReimburseLines: ['id', 'version', 'reimbursementId', 'lineNo', 'date', 'invoiceNo', 'particular', 'total'],
    DocPackages: ['id', 'version', 'activityType', 'year', 'eventDate', 'status', 'basePackageId', 'ocEmail', 'osEmail', 'otEmail', 'createdBy', 'createdAt', 'approvedAt', 'archived'],
    DocItems: ['id', 'version', 'packageId', 'sortOrder', 'title', 'role', 'assignee', 'dueOffsetDays', 'required', 'templateId', 'status', 'taskStatus', 'fileName', 'fileId', 'uploadedBy', 'uploadedAt', 'submittedBy', 'submittedAt', 'checkedBy', 'checkedAt', 'forwardedBy', 'forwardedAt', 'reviewedBy', 'reviewedAt', 'remarks', 'rejectStage', 'archived'],
    DocTemplates: ['id', 'version', 'activityType', 'title', 'fileName', 'mime', 'fileId', 'versionLabel', 'active', 'archived']
  };
  const money = value => {
    if (value === '' || value == null) return null;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || number > 1e8) return NaN;
    return Math.round(number * 100) / 100;
  };
  const categories = ['Probadge', 'Promotion', 'Special Service Shield', 'Service Stripe & Star'];
  const statuses = ['Active', 'Graduated', 'Withdrawn'];
  const EFF_OVERRIDES = ['Efficient', 'Not efficient'];
  const results = ['Pass', 'Fail', 'Pending', 'Absent'];
  const forms = ['Peralihan', 'Form 1', 'Form 2', 'Form 3', 'Form 4', 'Form 5', 'Adult'];
  const races = ['Melayu', 'India', 'Cina', 'Other'];
  const docActivityTypes = ['AGM', 'CadetEnrolment', 'OrientationDay', 'Exam', 'MidTermReview', 'JuniorCamp', 'InspectionDay'];
  const docItemStatuses = ['Pending', 'Draft', 'AwaitingOC', 'OCChecked', 'Submitted', 'Approved', 'Rejected', 'NotRequired'];
  const docPackageStatuses = ['Open', 'Completed', 'Archived'];
  const docUploadMimes = ['.docx', '.xlsx', '.pdf', '.pptx', '.jpg', '.jpeg', '.png', '.zip'];
  const finStatuses = ['Draft', 'AwaitingOC', 'OCChecked', 'Submitted', 'Approved', 'Rejected'];
  const workflowLockedStatuses = ['AwaitingOC', 'OCChecked', 'Submitted', 'Approved'];
  const taskStatuses = ['Open', 'Done', 'Cancelled'];
  const recommendedCatalog = [];
  const addRecommended = (code, sortOrder, kind, category, name, level, eligibilityMetric, eligibilityThreshold) => recommendedCatalog.push({ code, sortOrder, kind, category, name, level: level || '', eligibilityMetric: eligibilityMetric || '', eligibilityThreshold: eligibilityThreshold == null ? null : eligibilityThreshold, archived: false });
  ['EFA (New)', 'EFA (Recert)', 'BFA (New)', 'BFA (Recert)', 'BFA (Renew)', 'Home Nursing', 'AFA'].forEach((name, index) => addRecommended('EXAM_' + name.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase(), index + 1, 'Exam', '', name));
  [
    [0, 'Knowledge of the Order of St. John'],
    [1, 'Combating Drugs & Substance Abuse'], [1, 'Caring for Animals'], [1, 'Caring for the Community'], [1, 'Caring for the Sick'], [1, 'Caring for the Children'],
    [2, 'Road Safety & Accident Prevention'], [2, 'Civil Defence'], [2, 'Fire Fighting & Prevention'], [2, 'Casualty Simulation'], [2, 'Survival Technique & Life Saving'],
    [3, 'Outdoor Pursuits'], [3, 'Physical Health & Fitness'], [3, 'Crafts'], [3, 'Map Reading & Navigation'], [3, 'Musician'],
    [4, 'Communication with People with Disabilities'], [4, 'Administrative & Management Skills'], [4, 'International St. John Friendship'], [4, 'Computer Technology & Social Media Skills'], [4, 'Signaling & Radio Communication'],
    [5, 'Citizenship'], [5, 'Living Skills'], [5, 'Cookery and Nutrition'], [5, 'Do-It-Yourself'], [5, 'Cadet Leadership & Training Course']
  ].forEach(([category, name], index) => addRecommended('PROBADGE_' + String(index + 1).padStart(2, '0'), 100 + index, 'Award', 'Probadge', name, 'Category ' + category));
  ['Lance Corporal', 'Corporal', 'Sergeant', 'Cadet Leader'].forEach((level, index) => addRecommended('PROMOTION_' + String(index + 1), 200 + index, 'Award', 'Promotion', 'Promotion', level));
  [[100, 'Green'], [200, 'Blue'], [500, 'Purple'], [750, 'Silver'], [1000, 'Emas']].forEach(([hours, colour], index) => addRecommended('SSS_' + hours, 300 + index, 'Award', 'Special Service Shield', 'Special Service Shield', 'SSS ' + hours + ' - ' + colour, 'lifetimeDutyHours', hours));
  ['1st Year - 1 Black-and-White Stripe', '2nd Year - 2 Black-and-White Stripes', '3rd Year - 1 Service Star', '4th Year - 1 Service Star + 1 Black-and-White Stripe', '5th Year - 2 Service Stars'].forEach((level, index) => addRecommended('SERVICE_YEAR_' + (index + 1), 400 + index, 'Award', 'Service Stripe & Star', 'Service Stripe & Star', level, 'efficientYears', index + 1));
  const copy = value => JSON.parse(JSON.stringify(value));
  const str = value => String(value == null ? '' : value).trim();
  const norm = value => str(value).toLowerCase();
  const icKey = value => str(value).replace(/[\s-]/g, '').toUpperCase();
  const fail = message => { throw new Error(message); };
  const boolean = value => value === true || norm(value) === 'true';
  const dateValid = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  const yearOf = value => Number(str(value).slice(0, 4));
  const tables = Object.keys(fields);
  function empty() {
    const state = { schema: 1, revision: 0, sequence: 0, updatedAt: '', publishedRevision: -1, audit: [], trash: [], notificationEvents: [], finAttachments: [], serviceApplications: [], serviceBatches: [], promoApplications: [], letterheads: [], annualFinance: [], divisionAssets: [], annualNotes: [], announcements: [] };
    tables.forEach(table => { state[table] = []; });
    ['EFA', 'BFA', 'Home Nursing', 'AFA'].forEach((name, index) => state.Catalog.push({ id: 'CAT-' + (index + 1), version: 1, code: '', sortOrder: index + 1, kind: 'Exam', category: '', name, level: '', eligibilityMetric: '', eligibilityThreshold: null, archived: false }));
    return state;
  }
  function upgradeState(input) {
    const state = copy(input);
    state.trash = Array.isArray(state.trash) ? state.trash : [];
    state.notificationEvents = Array.isArray(state.notificationEvents) ? state.notificationEvents : [];
    state.finAttachments = Array.isArray(state.finAttachments) ? state.finAttachments : [];
    state.serviceApplications = Array.isArray(state.serviceApplications) ? state.serviceApplications : [];
    state.serviceBatches = Array.isArray(state.serviceBatches) ? state.serviceBatches : [];
    state.promoApplications = Array.isArray(state.promoApplications) ? state.promoApplications : [];
    state.letterheads = Array.isArray(state.letterheads) ? state.letterheads : [];
    state.annualFinance = Array.isArray(state.annualFinance) ? state.annualFinance : [];
    state.divisionAssets = Array.isArray(state.divisionAssets) ? state.divisionAssets : [];
    state.annualNotes = Array.isArray(state.annualNotes) ? state.annualNotes : [];
    state.announcements = Array.isArray(state.announcements) ? state.announcements : [];
    state.serviceApplications = state.serviceApplications.map(row => Object.assign({ awardType: 'ServiceStripeStar', declaredTier: null, confirmedTier: null, confirmedDutyHours: null, dutyConfirmed: false }, row));
    state.serviceBatches = state.serviceBatches.map(row => Object.assign({ awardType: 'ServiceStripeStar', includeCoverLetter: true, coverLetter: {} }, row));
    tables.forEach(table => { if (!Array.isArray(state[table])) state[table] = []; });
    state.Catalog = (state.Catalog || []).map((row, index) => Object.assign({ code: '', sortOrder: index + 1, eligibilityMetric: '', eligibilityThreshold: null }, row));
    state.Awards = (state.Awards || []).map(row => {
      if (row.catalogId) return row;
      const catalog = state.Catalog.find(item => item.kind === 'Award' && item.category === row.category && item.name === row.name && item.level === row.level);
      return Object.assign({ catalogId: catalog ? catalog.id : '' }, row);
    });
    return state;
  }
  function normalize(table, input) {
    if (!fields[table]) fail('Unknown table.');
    const row = {};
    fields[table].forEach(field => { row[field] = str(input[field]); });
    row.version = Number(input.version || 0);
    if (!Number.isInteger(row.version) || row.version < 0) fail('Version must be a non-negative integer.');
    if (table === 'Activities') row.tags = Array.isArray(input.tags) ? [...new Set(input.tags.map(str))] : [...new Set(str(input.tags).split('|').map(str).filter(Boolean))];
    ['present', 'attended', 'archived', 'required', 'active'].forEach(field => {
      if (fields[table].includes(field)) {
        if (![true, false, 'true', 'false', 'TRUE', 'FALSE', '', undefined, null].includes(input[field])) fail(field + ' must be TRUE or FALSE.');
        row[field] = boolean(input[field]);
      }
    });
    if (fields[table].includes('year')) row.year = Number(input.year);
    if (table === 'Duty') row.hours = str(input.hours) === '' ? null : Number(input.hours);
    if (table === 'DutyRecords' || table === 'DutyPrevious') row.hours = str(input.hours) === '' ? null : Number(input.hours);
    if (table === 'DutyProofs') row.bytes = str(input.bytes) === '' ? 0 : Number(input.bytes);
    if (table === 'FinIncomes' || table === 'FinExpenses' || table === 'FinReimbursements') row.amount = money(input.amount);
    if (table === 'FinReimburseLines') {
      row.total = money(input.total);
      row.lineNo = str(input.lineNo) === '' ? 0 : Number(input.lineNo);
    }
    if (table === 'FinReimbursements') row.formSeq = str(input.formSeq) === '' ? 0 : Number(input.formSeq);
    if (table === 'FinBooks') row.status = str(input.status || '') || 'Draft';
    if (table === 'Catalog') {
      row.sortOrder = str(input.sortOrder) === '' ? 0 : Number(input.sortOrder);
      row.eligibilityThreshold = str(input.eligibilityThreshold) === '' ? null : Number(input.eligibilityThreshold);
    }
    if (table === 'DocItems') {
      row.sortOrder = str(input.sortOrder) === '' ? 0 : Number(input.sortOrder);
      row.dueOffsetDays = str(input.dueOffsetDays) === '' ? 0 : Number(input.dueOffsetDays);
      row.taskStatus = str(input.taskStatus || '') || 'Open';
    }
    return row;
  }
  function validateState(state) {
    if (state.schema !== 1) fail('Unsupported backup schema.');
    if (!Number.isInteger(state.revision) || state.revision < 0 || !Number.isInteger(state.sequence) || state.sequence < 0) fail('Invalid data revision or student sequence.');
    tables.forEach(table => { if (!Array.isArray(state[table])) fail('Missing table: ' + table); });
    if (state.notificationEvents != null && !Array.isArray(state.notificationEvents)) fail('notificationEvents must be an array.');
    if (state.finAttachments != null && !Array.isArray(state.finAttachments)) fail('finAttachments must be an array.');
    if (state.promoApplications != null && !Array.isArray(state.promoApplications)) fail('promoApplications must be an array.');
    if (state.letterheads != null && !Array.isArray(state.letterheads)) fail('letterheads must be an array.');
    if (state.annualFinance != null && !Array.isArray(state.annualFinance)) fail('annualFinance must be an array.');
    if (state.divisionAssets != null && !Array.isArray(state.divisionAssets)) fail('divisionAssets must be an array.');
    if (state.annualNotes != null && !Array.isArray(state.annualNotes)) fail('annualNotes must be an array.');
    if (state.announcements != null && !Array.isArray(state.announcements)) fail('announcements must be an array.');
    (state.announcements || []).forEach(row => {
      if (!row || typeof row !== 'object' || !str(row.id) || !str(row.title)) fail('Announcement requires an id and a title.');
    });
    (state.annualFinance || []).forEach(row => {
      if (!row || typeof row !== 'object' || !str(row.id)) fail('Annual finance line requires an id.');
      if (!['Income', 'Expense'].includes(row.kind)) fail('Annual finance line must be Income or Expense.');
      if (!Number.isFinite(row.amount) || row.amount <= 0) fail('Annual finance amount must be above 0.');
    });
    (state.divisionAssets || []).forEach(row => {
      if (!row || typeof row !== 'object' || !str(row.id)) fail('Division asset requires an id.');
    });
    (state.annualNotes || []).forEach(row => {
      if (!row || typeof row !== 'object' || !str(row.id)) fail('Annual finance note requires an id.');
      if (!Array.isArray(row.rows) || row.rows.some(item => !item || !['In', 'Out'].includes(item.kind) || !Number.isFinite(item.amount) || item.amount <= 0)) fail('Annual finance note has an invalid transaction.');
    });
    if (Array.isArray(state.finAttachments)) {
      state.finAttachments.forEach(row => {
        if (!row || typeof row !== 'object') fail('Invalid finance attachment record.');
        if (!row.id || !row.bookId) fail('Finance attachment requires id and bookId.');
        if (!Number.isInteger(row.version) || row.version < 1) fail('Invalid finance attachment version.');
        if (row.bytes != null && (!Number.isFinite(row.bytes) || row.bytes < 0)) fail('Invalid finance attachment size.');
      });
    }
    const members = new Set(state.Members.map(row => row.id));
    const activities = new Map(state.Activities.map(row => [row.id, row]));
    const unique = (rows, getKey, label) => {
      const found = new Set();
      rows.forEach(row => { const key = getKey(row); if (key && found.has(key)) fail('Duplicate ' + label + ': ' + key); if (key) found.add(key); });
    };
    tables.forEach(table => {
      if (!Array.isArray(state[table])) fail('Missing table: ' + table);
      unique(state[table], row => row.id, table + ' ID');
      state[table].forEach(row => {
        try {
        if (!/^[A-Za-z0-9_-]{1,80}$/.test(row.id)) fail(table + ': invalid internal ID.');
        if (!Number.isInteger(row.version) || row.version < 1) fail('Invalid record version.');
        fields[table].forEach(field => { if (typeof row[field] === 'string' && row[field].length > 2000) fail(table + ': ' + field + ' is too long.'); });
        if ('memberId' in row && !members.has(row.memberId)) fail(table + ': unknown student ' + row.memberId);
        if (row.activityId && !activities.has(row.activityId)) fail(table + ': unknown activity ' + row.activityId);
        if ('year' in row && (!Number.isInteger(row.year) || row.year < 1900 || row.year > 2200)) fail(table + ': invalid year.');
        if ('date' in row && !dateValid(row.date)) fail(table + ': use a valid YYYY-MM-DD date.');
        if (table === 'Members') {
          if (!row.name) fail('Student name is required.');
          if (!statuses.includes(row.status)) fail('Choose Active, Graduated or Withdrawn.');
          if (row.joined && !dateValid(row.joined)) fail('Joining date must be YYYY-MM-DD.');
        }
        if (table === 'Activities') {
          if (!row.name || !row.tags.length || row.tags.some(tag => !['DIM', 'Inspection', 'Exam', 'Other'].includes(tag))) fail('Activity needs a name and valid categories.');
          if (row.tags.includes('Exam') && !state.Catalog.some(item => item.kind === 'Exam' && item.name === row.examType)) fail('Choose an examination category for this activity.');
        }
        if (table === 'Exams') {
          if (!results.includes(row.result)) fail('Invalid exam result.');
          if (!state.Catalog.some(item => item.kind === 'Exam' && item.name === row.type)) fail('Unknown exam category: ' + row.type);
          if ((['Pass', 'Fail'].includes(row.result) && !row.attended) || (row.result === 'Absent' && row.attended)) fail('Exam result and participation disagree.');
          if (row.activityId && !row.archived) {
            const activity = activities.get(row.activityId);
            const attendance = state.Attendance.find(item => item.activityId === row.activityId && item.memberId === row.memberId);
            if (activity.archived || !activity.tags.includes('Exam') || row.date !== activity.date || row.type !== activity.examType || row.attended !== !!(attendance && attendance.present)) fail('Linked exam must match the activity and its attendance.');
          }
        }
        if (table === 'Duty' && row.hours !== null && (!Number.isFinite(row.hours) || row.hours < 0 || row.hours > 8784)) fail('Duty hours must be between 0 and 8784, or blank.');
        if (table === 'DutyRecords') {
          if (!Number.isFinite(row.hours) || row.hours <= 0 || row.hours > 24) fail('Duty record hours must be above 0 and at most 24 per date.');
          if (row.year !== yearOf(row.date)) fail('Duty record year must match its date.');
        }
        if (table === 'DutyPrevious' && (!Number.isFinite(row.hours) || row.hours < 0 || row.hours > 99999)) fail('Previous hours must be between 0 and 99999.');
        if (table === 'DutyProofs') {
          if (!row.activityId) fail('Duty proof needs an activity.');
          if (!row.fileName) fail('Duty proof needs a file name.');
          if (row.bytes != null && (!Number.isFinite(row.bytes) || row.bytes < 0)) fail('Invalid duty proof size.');
        }
        if (table === 'Awards') {
          const catalog = row.catalogId && state.Catalog.find(item => item.id === row.catalogId && item.kind === 'Award');
          if (!categories.includes(row.category) || (!catalog && !state.Catalog.some(item => item.kind === 'Award' && item.category === row.category && item.name === row.name && item.level === row.level))) fail('Choose an award and level from the catalogue.');
        }
        if (table === 'Enrolments' && !statuses.includes(row.status)) fail('Invalid annual member status.');
        if (table === 'Enrolments' && !['', ...EFF_OVERRIDES].includes(str(row.effOverride))) fail('Efficient override must be Efficient, Not efficient or blank.');
        if (table === 'Enrolments' && str(row.effOverride) && !str(row.effReason)) fail('Give a reason for the Efficient override.');
        if (table === 'FinBooks') {
          if (!row.activityName) fail('Activity name is required.');
          const status = str(row.status || 'Draft');
          if (!finStatuses.includes(status)) fail('Invalid finance approval status.');
          if (row.packageId && !state.DocPackages.some(item => item.id === row.packageId)) fail('Unknown document package for finance book.');
        }
        if (table === 'FinIncomes') {
          if (!row.bookId || !state.FinBooks.some(item => item.id === row.bookId)) fail('Unknown finance book.');
          if (!row.date) fail('Income date is required.');
          if (!row.description) fail('Income description is required.');
          if (row.amount === null || Number.isNaN(row.amount) || row.amount < 0) fail('Income amount must be between 0 and 100000000.');
        }
        if (table === 'FinExpenses') {
          if (!row.bookId || !state.FinBooks.some(item => item.id === row.bookId)) fail('Unknown finance book.');
          if (!row.date) fail('Expense date is required.');
          if (!row.description && !row.item) fail('Expense needs an item or description.');
          if (row.amount === null || Number.isNaN(row.amount) || row.amount < 0) fail('Expense amount must be between 0 and 100000000.');
        }
        if (table === 'FinReimbursements') {
          if (!row.bookId || !state.FinBooks.some(item => item.id === row.bookId)) fail('Unknown finance book.');
          if (!Number.isInteger(row.formSeq) || row.formSeq < 1) fail('Form number must be 1 or higher.');
          if (!row.treasurerName) fail('Treasurer name is required.');
          if (!row.formDate) fail('Form date is required.');
          if (row.amount !== null && (Number.isNaN(row.amount) || row.amount < 0)) fail('Invalid form total.');
        }
        if (table === 'FinReimburseLines') {
          const form = state.FinReimbursements.find(item => item.id === row.reimbursementId);
          if (!form) fail('Unknown reimbursement form.');
          if (!Number.isInteger(row.lineNo) || row.lineNo < 1 || row.lineNo > 11) fail('Each form allows line numbers 1 to 11.');
          if (!row.date) fail('Line date is required.');
          if (!row.particular) fail('Particular is required.');
          if (row.total === null || Number.isNaN(row.total) || row.total < 0) fail('Line total must be between 0 and 100000000.');
        }
        if (table === 'Catalog') {
          if (!['Exam', 'Award'].includes(row.kind) || !row.name || (row.kind === 'Award' && !categories.includes(row.category))) fail('Invalid catalogue entry.');
          if (row.code && !/^[A-Z0-9_]{1,80}$/.test(row.code)) fail('Invalid catalogue code.');
          const sortOrder = row.sortOrder == null || row.sortOrder === '' ? 0 : Number(row.sortOrder);
          const metric = row.eligibilityMetric || '';
          const threshold = row.eligibilityThreshold == null || row.eligibilityThreshold === '' ? null : Number(row.eligibilityThreshold);
          if (!Number.isInteger(sortOrder) || sortOrder < 0) fail('Catalogue order must be a non-negative integer.');
          if (!['', 'lifetimeDutyHours', 'efficientYears'].includes(metric)) fail('Invalid eligibility rule.');
          if (metric && (!Number.isFinite(threshold) || threshold <= 0)) fail('Eligibility threshold must be positive.');
        }
        if (table === 'DocPackages') {
          if (!docActivityTypes.includes(row.activityType)) fail('Unknown activity type.');
          if (!docPackageStatuses.includes(row.status)) fail('Invalid package status.');
          if (row.eventDate && !dateValid(row.eventDate)) fail('Event date must be YYYY-MM-DD.');
          ['ocEmail', 'osEmail', 'otEmail'].forEach(emailKey => {
            if (row[emailKey] && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row[emailKey])) fail('Organizing role email is invalid.');
          });
        }
        if (table === 'DocItems') {
          if (!state.DocPackages.some(item => item.id === row.packageId)) fail('Unknown document package.');
          if (!docItemStatuses.includes(row.status)) fail('Invalid document status.');
          if (!Number.isInteger(row.sortOrder) || row.sortOrder < 0) fail('Document order must be a non-negative integer.');
          if (!Number.isInteger(row.dueOffsetDays) || row.dueOffsetDays < -365 || row.dueOffsetDays > 365) fail('Due offset must be between -365 and 365 days.');
          if (!taskStatuses.includes(str(row.taskStatus) || 'Open')) fail('Invalid task status.');
          if (!row.title) fail('Document title is required.');
          if (row.templateId && !state.DocTemplates.some(item => item.id === row.templateId)) fail('Unknown document template.');
          if (['AwaitingOC', 'OCChecked', 'Submitted'].includes(row.status) && !row.fileId) fail('Submitted items need an uploaded file.');
        }
        if (table === 'DocTemplates') {
          if (!docActivityTypes.includes(row.activityType)) fail('Unknown activity type.');
          if (!row.title) fail('Template title is required.');
          if (row.fileId && !row.fileName) fail('Template file name is required.');
        }
        } catch (error) { error.table = table; error.recordId = row.id; throw error; }
      });
    });
    unique(state.Members, row => icKey(row.ic), 'IC');
    unique(state.Members, row => norm(row.sjamId), 'SJAM ID');
    unique(state.Attendance, row => row.activityId + ':' + row.memberId, 'attendance');
    unique(state.Duty, row => row.memberId + ':' + row.year, 'annual Duty');
    unique(state.DutyRecords, row => row.memberId + ':' + row.activityId + ':' + row.date, 'duty occurrence');
    unique(state.DutyProofs, row => row.activityId, 'duty proof per activity');
    unique(state.Enrolments, row => row.memberId + ':' + row.year, 'annual enrolment');
    unique(state.Exams.filter(row => row.activityId), row => row.activityId + ':' + row.memberId, 'linked exam');
    unique(state.Catalog, row => [row.kind, row.category, norm(row.name), norm(row.level)].join(':'), 'catalogue entry');
    unique(state.Catalog, row => row.code, 'catalogue code');
    unique(state.Awards.filter(row => row.catalogId), row => row.memberId + ':' + row.catalogId, 'member award');
    unique(state.FinReimbursements, row => row.bookId + ':' + row.formSeq, 'finance form number');
    unique(state.FinReimburseLines, row => row.reimbursementId + ':' + row.lineNo, 'finance line number');
    unique(state.DocPackages.filter(row => !row.archived), row => row.activityType + ':' + row.year, 'document package');
    unique(state.DocItems, row => row.packageId + ':' + row.sortOrder, 'document order');
    if (state.Members.some(row => /^STU-\d+$/.test(row.id) && Number(row.id.slice(4)) > state.sequence)) fail('Student sequence is behind existing IDs.');
    return state;
  }
  function upsert(state, table, input, uuid) {
    const row = normalize(table, input);
    let previous = row.id && state[table].find(item => item.id === row.id);
    if (row.id && !previous) fail('Unknown record ID. Leave ID blank for a new record.');
    if (!previous && table === 'Members') {
      const existing = state.Members.find(item => (row.ic && icKey(item.ic) === icKey(row.ic)) || (row.sjamId && norm(item.sjamId) === norm(row.sjamId)));
      if (existing) fail('Student already exists: ' + existing.id + '. Export current data and use that ID/version.');
    }
    if (previous && row.version !== previous.version) fail('Conflict: this record changed. Reload current data before saving.');
    if (!previous && row.version) fail('New records must have a blank or zero version.');
    if (table === 'Members') {
      if (row.form && !forms.includes(row.form) && (!previous || row.form !== previous.form)) fail('Choose a standard Tingkatan option.');
      if (row.race && !races.includes(row.race) && (!previous || row.race !== previous.race)) fail('Choose a standard Race option.');
    }
    if (table === 'Enrolments' && row.form && !forms.includes(row.form)) {
      const member = state.Members.find(item => item.id === row.memberId);
      if ((!previous || row.form !== previous.form) && (!member || row.form !== member.form)) fail('Choose a standard Tingkatan option.');
    }
    if (table === 'Awards' && row.catalogId) {
      const catalog = state.Catalog.find(item => item.id === row.catalogId && item.kind === 'Award');
      if (!catalog || (catalog.archived && (!previous || previous.catalogId !== catalog.id))) fail('Choose an available award from System Setup.');
      row.category = catalog.category; row.name = catalog.name; row.level = catalog.level;
    }
    row.id = previous ? previous.id : table === 'Members' ? 'STU-' + String(++state.sequence).padStart(6, '0') : table.slice(0, 3).toUpperCase() + '-' + uuid();
    row.version = previous ? previous.version + 1 : 1;
    if (previous) state[table][state[table].indexOf(previous)] = row; else state[table].push(row);
    return row;
  }
  function finish(state, actor, action, now) {
    validateState(state);
    state.revision++;
    state.updatedAt = now;
    state.audit = [...(state.audit || []), { at: now, actor, action, revision: state.revision }].slice(-500);
    return state;
  }
  function reconcileExams(state, activity, uuid) {
    state.Exams.filter(row => row.activityId === activity.id).forEach(row => {
      if (activity.archived || !activity.tags.includes('Exam')) { row.archived = true; row.version++; }
    });
    if (activity.archived || !activity.tags.includes('Exam')) return;
    state.Attendance.filter(row => row.activityId === activity.id).forEach(attendance => {
      const exam = state.Exams.find(row => row.activityId === activity.id && row.memberId === attendance.memberId);
      const preserved = exam && exam.attended === attendance.present;
      const input = Object.assign({}, exam || {}, { memberId: attendance.memberId, activityId: activity.id, type: activity.examType, date: activity.date, attended: attendance.present, result: attendance.present ? (preserved && exam.result !== 'Absent' ? exam.result : 'Pending') : 'Absent', archived: false });
      upsert(state, 'Exams', input, uuid);
    });
  }
  function mutate(original, request, context) {
    const state = copy(original);
    if (request.revision !== state.revision) fail('Conflict: newer data is available. Reload before saving.');
    const table = request.table;
    if (request.action === 'save') {
      if (table === 'Attendance') fail('Use activity attendance to record participation.');
      if (table && table.startsWith('Doc')) fail('Use document package actions for Files.');
      if (table === 'Enrolments') {
        // Owner 2026-12-21: only the Owner may set or change the Efficient override (with a reason).
        const before = state.Enrolments.find(item => item.id === str(request.row && request.row.id)) || {};
        const after = request.row || {};
        if ((str(after.effOverride) !== str(before.effOverride) || str(after.effReason) !== str(before.effReason)) && !context.isOwner) fail('Only the Owner can change the Efficient override.');
      }
      const row = upsert(state, table, request.row, context.uuid);
      if (table === 'Activities') reconcileExams(state, row, context.uuid);
      if (table === 'Members') {
        const year = Number(request.year);
        const existing = state.Enrolments.find(item => item.memberId === row.id && item.year === year);
        upsert(state, 'Enrolments', Object.assign({}, existing || {}, { memberId: row.id, year, form: row.form, status: row.status }), context.uuid);
      }
    } else if (request.action === 'attendance') {
      const activity = state.Activities.find(row => row.id === request.activityId && !row.archived);
      if (!activity) fail('Activity not found or archived.');
      const present = new Set(request.presentIds);
      const roster = new Set(request.rosterIds);
      present.forEach(id => { if (!roster.has(id)) fail('Present student is outside the roster.'); });
      roster.forEach(memberId => {
        const previous = state.Attendance.find(row => row.memberId === memberId && row.activityId === activity.id);
        upsert(state, 'Attendance', Object.assign({}, previous || {}, { memberId, activityId: activity.id, present: present.has(memberId) }), context.uuid);
      });
      reconcileExams(state, activity, context.uuid);
    } else if (request.action === 'saveFinanceBook') {
      saveFinanceBook(state, request, context);
    } else if (request.action === 'createDocPackage') {
      createDocPackage(state, request, context);
    } else if (request.action === 'saveDocPackageMeta') {
      saveDocPackageMeta(state, request, context);
    } else if (request.action === 'saveDocItemsMeta') {
      saveDocItemsMeta(state, request, context);
    } else if (request.action === 'docItemUpload') {
      docItemUpload(state, request, context);
    } else if (request.action === 'docItemSubmit') {
      docItemSubmit(state, request, context);
    } else if (request.action === 'docItemCheck') {
      docItemCheck(state, request, context);
    } else if (request.action === 'docItemForward') {
      docItemForward(state, request, context);
    } else if (request.action === 'docItemReview') {
      docItemReview(state, request, context);
    } else if (request.action === 'docItemReopen') {
      docItemReopen(state, request, context);
    } else if (request.action === 'docPackageArchive') {
      docPackageArchive(state, request, context);
    } else if (request.action === 'saveDocTemplate') {
      upsert(state, 'DocTemplates', request.row, context.uuid);
    } else if (request.action === 'submitFinBook') {
      submitFinBook(state, request, context);
    } else if (request.action === 'checkFinBook') {
      checkFinBook(state, request, context);
    } else if (request.action === 'forwardFinBook') {
      forwardFinBook(state, request, context);
    } else if (request.action === 'reviewFinBook') {
      reviewFinBook(state, request, context);
    } else if (request.action === 'reopenFinBook') {
      const book = state.FinBooks.find(row => row.id === request.bookId);
      if (!book) fail('Finance book not found.');
      if (book.status !== 'Approved' && book.status !== 'Rejected') fail('Only approved or rejected books can be reopened.');
      book.status = 'Draft';
      book.remarks = '';
      book.rejectStage = '';
      book.submittedBy = '';
      book.submittedAt = '';
      book.checkedBy = '';
      book.checkedAt = '';
      book.forwardedBy = '';
      book.forwardedAt = '';
      book.reviewedBy = '';
      book.reviewedAt = '';
      book.version++;
    } else if (request.action === 'uploadFinanceAttachment') {
      uploadFinanceAttachment(state, request, context);
    } else if (request.action === 'removeFinanceAttachment') {
      removeFinanceAttachment(state, request, context);
    } else if (request.action === 'setDocItemTaskStatus') {
      const item = findDocItem(state, request.itemId);
      const pkg = findDocPackage(state, item.packageId);
      openDocPackage(pkg);
      const taskStatus = str(request.taskStatus);
      if (!taskStatuses.includes(taskStatus)) fail('Use Open, Done or Cancelled.');
      item.taskStatus = taskStatus;
      item.version++;
      refreshDocPackageStatus(state, pkg.id, context.now);
    } else fail('Unsupported action.');
    return finish(state, context.actor, request.action + ':' + (table || request.activityType || request.itemId || request.packageId || request.action), context.now);
  }
  function defaultDocItems(activityType) {
    if (activityType !== 'AGM') return [];
    return [
      { sortOrder: 1, title: 'AGM Application Letter', role: 'Secretary', dueOffsetDays: -28, required: true, templateId: '' },
      { sortOrder: 2, title: 'Email to ASO', role: 'Secretary', dueOffsetDays: -28, required: true, templateId: '' },
      { sortOrder: 3, title: 'Venue Application Letter', role: 'Secretary', dueOffsetDays: -28, required: false, templateId: '' },
      { sortOrder: 4, title: 'Invitation - JDO', role: 'Secretary', dueOffsetDays: -21, required: true, templateId: '' },
      { sortOrder: 5, title: 'Invitation - Teacher Advisor / Speech', role: 'Secretary', dueOffsetDays: -21, required: true, templateId: '' },
      { sortOrder: 6, title: 'Invitation - Guest / Attendance', role: 'Secretary', dueOffsetDays: -21, required: false, templateId: '' },
      { sortOrder: 7, title: 'Agenda', role: 'Chairperson', dueOffsetDays: -7, required: true, templateId: '' },
      { sortOrder: 8, title: 'Action Plan', role: 'Chairperson', dueOffsetDays: -7, required: true, templateId: '' },
      { sortOrder: 9, title: 'Meeting Minutes', role: 'Secretary', dueOffsetDays: 5, required: true, templateId: '' },
      { sortOrder: 10, title: 'Committee Board', role: 'Secretary', dueOffsetDays: 7, required: true, templateId: '' },
      { sortOrder: 11, title: 'Photo Pack', role: 'Records', dueOffsetDays: 2, required: false, templateId: '' },
      { sortOrder: 12, title: 'Awards / NCO Promotion pack', role: 'Training', dueOffsetDays: -14, required: false, templateId: '' }
    ];
  }
  function findDocPackage(state, id) {
    const pkg = state.DocPackages.find(row => row.id === id);
    if (!pkg) fail('Document package not found.');
    return pkg;
  }
  function findDocItem(state, id) {
    const item = state.DocItems.find(row => row.id === id);
    if (!item) fail('Document item not found.');
    return item;
  }
  function openDocPackage(pkg) {
    if (pkg.archived || pkg.status === 'Archived') fail('This package is archived.');
  }
  function refreshDocPackageStatus(state, packageId, now) {
    const pkg = state.DocPackages.find(row => row.id === packageId);
    if (!pkg || pkg.archived || pkg.status === 'Archived') return;
    const required = state.DocItems.filter(row => row.packageId === packageId && !row.archived && row.required && row.status !== 'NotRequired');
    const complete = required.length > 0 && required.every(row => row.status === 'Approved');
    const next = complete ? 'Completed' : 'Open';
    if (pkg.status !== next) {
      pkg.status = next;
      pkg.version++;
      pkg.approvedAt = complete ? (pkg.approvedAt || now || '') : '';
    }
  }
  function createDocPackage(state, request, context) {
    const activityType = str(request.activityType);
    if (!docActivityTypes.includes(activityType)) fail('Unknown activity type.');
    const year = Number(request.year);
    if (!Number.isInteger(year) || year < 1900 || year > 2200) fail('Choose a valid package year.');
    if (state.DocPackages.some(row => !row.archived && row.activityType === activityType && row.year === year)) fail('A package already exists for this activity and year.');
    const eventDate = str(request.eventDate);
    if (eventDate && !dateValid(eventDate)) fail('Event date must be YYYY-MM-DD.');
    let source = null;
    if (request.basePackageId) {
      source = state.DocPackages.find(row => row.id === request.basePackageId);
      if (!source) fail('Base package not found.');
      if (source.activityType !== activityType) fail('Base package must match the activity type.');
    }
    const pkg = upsert(state, 'DocPackages', {
      activityType, year, eventDate, status: 'Open',
      basePackageId: source ? source.id : '',
      ocEmail: str(request.ocEmail).toLowerCase(),
      osEmail: str(request.osEmail).toLowerCase(),
      otEmail: str(request.otEmail).toLowerCase(),
      createdBy: context.actor, createdAt: context.now, approvedAt: '', archived: false
    }, context.uuid);
    const templates = state.DocTemplates.filter(row => row.activityType === activityType && !row.archived);
    const rows = source
      ? state.DocItems.filter(row => row.packageId === source.id && !row.archived).sort((a, b) => a.sortOrder - b.sortOrder).map(row => ({ sortOrder: row.sortOrder, title: row.title, role: row.role, dueOffsetDays: row.dueOffsetDays, required: row.required, templateId: row.templateId }))
      : defaultDocItems(activityType);
    rows.forEach(row => {
      const byId = row.templateId && templates.find(item => item.id === row.templateId);
      const byTitle = templates.find(item => item.title === row.title);
      const template = byId || byTitle;
      upsert(state, 'DocItems', Object.assign({}, row, {
        packageId: pkg.id,
        templateId: template ? template.id : '',
        status: 'Pending', fileName: '', fileId: '',
        uploadedBy: '', uploadedAt: '', submittedBy: '', submittedAt: '',
        reviewedBy: '', reviewedAt: '', remarks: '', archived: false
      }), context.uuid);
    });
    return pkg;
  }
  function saveDocPackageMeta(state, request, context) {
    const pkg = findDocPackage(state, request.packageId);
    openDocPackage(pkg);
    const eventDate = str(request.eventDate === undefined ? pkg.eventDate : request.eventDate);
    if (eventDate && !dateValid(eventDate)) fail('Event date must be YYYY-MM-DD.');
    const ocEmail = str(request.ocEmail === undefined ? pkg.ocEmail : request.ocEmail).toLowerCase();
    const osEmail = str(request.osEmail === undefined ? pkg.osEmail : request.osEmail).toLowerCase();
    const otEmail = str(request.otEmail === undefined ? pkg.otEmail : request.otEmail).toLowerCase();
    [['ocEmail', ocEmail], ['osEmail', osEmail], ['otEmail', otEmail]].forEach(([key, value]) => {
      if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) fail('Organizing role email is invalid.');
    });
    const updated = upsert(state, 'DocPackages', Object.assign({}, pkg, { eventDate, ocEmail, osEmail, otEmail }), context.uuid);
    refreshDocPackageStatus(state, updated.id, context.now);
    return updated;
  }
  function validateDocItemMeta(next) {
    if (!Number.isInteger(next.sortOrder) || next.sortOrder < 0) fail('Document order must be a non-negative integer.');
    if (!Number.isInteger(next.dueOffsetDays) || next.dueOffsetDays < -365 || next.dueOffsetDays > 365) fail('Due offset must be between -365 and 365 days.');
    if (!str(next.title)) fail('Document title is required.');
  }
  function saveDocItemsMeta(state, request, context) {
    const rows = Array.isArray(request.items) ? request.items : (request.item ? [request.item] : []);
    const addRows = Array.isArray(request.addItems) ? request.addItems : [];
    const removeIds = Array.isArray(request.removeItemIds) ? request.removeItemIds.map(str).filter(Boolean) : [];
    const canStructure = request.canEditStructure !== false;
    const canEditDue = request.canEditDue !== false;
    const packageId = request.packageId || (rows[0] && rows[0].packageId) || (addRows[0] && addRows[0].packageId) || '';
    const pkg = findDocPackage(state, packageId);
    openDocPackage(pkg);
    if (pkg.status === 'Completed') fail('Reopen required items before editing a completed package.');
    if (!rows.length && !addRows.length && !removeIds.length) fail('No document items provided.');
    if (!canStructure && (addRows.length || removeIds.length)) fail('Only Owner or Secretary can add or remove documents.');
    rows.forEach(input => {
      const item = findDocItem(state, input.id);
      if (item.packageId !== packageId) fail('Document item belongs to another package.');
      const next = Object.assign({}, item, {
        title: str(input.title === undefined ? item.title : input.title) || item.title,
        role: str(input.role === undefined ? item.role : input.role),
        assignee: str(input.assignee === undefined ? item.assignee : input.assignee),
        dueOffsetDays: input.dueOffsetDays === undefined ? item.dueOffsetDays : Number(input.dueOffsetDays),
        sortOrder: input.sortOrder === undefined ? item.sortOrder : Number(input.sortOrder),
        required: input.required === undefined ? item.required : input.required
      });
      if (!canStructure) {
        next.title = item.title;
        next.role = item.role;
        next.required = item.required;
      }
      if (!canEditDue) {
        next.dueOffsetDays = item.dueOffsetDays;
      }
      validateDocItemMeta(next);
      upsert(state, 'DocItems', next, context.uuid);
    });
    removeIds.forEach(id => {
      const item = findDocItem(state, id);
      if (item.packageId !== packageId) fail('Document item belongs to another package.');
      if (item.fileId) fail('Remove the uploaded file before deleting this document row.');
      if (workflowLockedStatuses.includes(item.status) || item.status === 'Approved') fail('Only pending or draft items can be removed.');
      state.DocItems = state.DocItems.filter(row => row.id !== id);
    });
    let order = state.DocItems.filter(row => row.packageId === packageId).map(row => Number(row.sortOrder) || 0);
    let nextOrder = (order.length ? Math.max.apply(null, order) : 0) + 1;
    addRows.forEach(input => {
      const next = {
        packageId,
        title: str(input.title),
        role: str(input.role),
        assignee: str(input.assignee),
        dueOffsetDays: str(input.dueOffsetDays) === '' ? 0 : Number(input.dueOffsetDays),
        sortOrder: str(input.sortOrder) === '' ? nextOrder++ : Number(input.sortOrder),
        required: input.required === undefined ? true : input.required,
        templateId: '',
        status: 'Pending',
        taskStatus: 'Open',
        fileName: '', fileId: '',
        uploadedBy: '', uploadedAt: '', submittedBy: '', submittedAt: '',
        reviewedBy: '', reviewedAt: '', remarks: '', archived: false
      };
      validateDocItemMeta(next);
      upsert(state, 'DocItems', next, context.uuid);
    });
    refreshDocPackageStatus(state, packageId, context.now);
  }
  function clearWorkflowFields(item) {
    item.submittedBy = '';
    item.submittedAt = '';
    item.checkedBy = '';
    item.checkedAt = '';
    item.forwardedBy = '';
    item.forwardedAt = '';
    item.reviewedBy = '';
    item.reviewedAt = '';
    item.remarks = '';
    item.rejectStage = '';
  }
  function docItemUpload(state, request, context) {
    const item = findDocItem(state, request.itemId);
    const pkg = findDocPackage(state, item.packageId);
    openDocPackage(pkg);
    if (item.status === 'Approved') fail('Reopen this item before uploading a new file.');
    if (workflowLockedStatuses.includes(item.status)) fail('This item is waiting in the approval flow.');
    const fileName = str(request.fileName);
    const fileId = str(request.fileId);
    if (!fileName) fail('File name is required.');
    if (!fileId) fail('File upload failed.');
    const extension = fileName.slice(fileName.lastIndexOf('.')).toLowerCase();
    if (!docUploadMimes.includes(extension)) fail('Allowed files: docx, xlsx, pdf, pptx, jpg, png, zip.');
    item.fileName = fileName;
    item.fileId = fileId;
    item.uploadedBy = context.actor;
    item.uploadedAt = context.now;
    clearWorkflowFields(item);
    item.status = 'Draft';
    item.version++;
    refreshDocPackageStatus(state, pkg.id, context.now);
  }
  function docItemSubmit(state, request, context) {
    const item = findDocItem(state, request.itemId);
    const pkg = findDocPackage(state, item.packageId);
    openDocPackage(pkg);
    if (!['Draft', 'Rejected'].includes(item.status)) fail('Upload a file before submitting to OC.');
    if (!item.fileId) fail('Upload a file before submitting to OC.');
    clearWorkflowFields(item);
    item.status = 'AwaitingOC';
    item.submittedBy = context.actor;
    item.submittedAt = context.now;
    item.version++;
    refreshDocPackageStatus(state, pkg.id, context.now);
  }
  function docItemCheck(state, request, context) {
    const item = findDocItem(state, request.itemId);
    const pkg = findDocPackage(state, item.packageId);
    openDocPackage(pkg);
    if (item.status !== 'AwaitingOC') fail('Only items waiting for OC can be checked.');
    const approve = !!request.approve;
    const remarks = str(request.remarks);
    if (!approve && !remarks) fail('A reason is required when returning a document.');
    if (approve) {
      item.status = 'OCChecked';
      item.checkedBy = context.actor;
      item.checkedAt = context.now;
      item.remarks = '';
      item.rejectStage = '';
    } else {
      item.status = 'Rejected';
      item.rejectStage = 'OC';
      item.remarks = remarks;
      item.checkedBy = '';
      item.checkedAt = '';
    }
    item.version++;
    refreshDocPackageStatus(state, pkg.id, context.now);
  }
  function docItemForward(state, request, context) {
    const item = findDocItem(state, request.itemId);
    const pkg = findDocPackage(state, item.packageId);
    openDocPackage(pkg);
    if (item.status !== 'OCChecked') fail('Only OC-checked items can be forwarded for approval.');
    item.status = 'Submitted';
    item.forwardedBy = context.actor;
    item.forwardedAt = context.now;
    item.version++;
    refreshDocPackageStatus(state, pkg.id, context.now);
  }
  function docItemReview(state, request, context) {
    const item = findDocItem(state, request.itemId);
    const pkg = findDocPackage(state, item.packageId);
    openDocPackage(pkg);
    if (item.status !== 'Submitted') fail('Only forwarded items can receive final approval.');
    const approve = !!request.approve;
    const remarks = str(request.remarks);
    if (!approve && !remarks) fail('A reason is required when rejecting.');
    item.status = approve ? 'Approved' : 'Rejected';
    item.reviewedBy = context.actor;
    item.reviewedAt = context.now;
    item.remarks = approve ? '' : remarks;
    item.rejectStage = approve ? '' : 'Final';
    item.version++;
    refreshDocPackageStatus(state, pkg.id, context.now);
  }
  function docItemReopen(state, request, context) {
    const item = findDocItem(state, request.itemId);
    const pkg = findDocPackage(state, item.packageId);
    openDocPackage(pkg);
    if (item.status !== 'Approved') fail('Only approved items can be reopened.');
    clearWorkflowFields(item);
    item.status = 'Pending';
    item.version++;
    refreshDocPackageStatus(state, pkg.id, context.now);
  }
  function docPackageArchive(state, request, context) {
    const pkg = findDocPackage(state, request.packageId);
    const archive = request.archived === undefined ? !pkg.archived : !!request.archived;
    pkg.archived = archive;
    pkg.status = archive ? 'Archived' : 'Open';
    pkg.version++;
    if (!archive) refreshDocPackageStatus(state, pkg.id, context.now);
    return pkg;
  }

  function submitFinBook(state, request, context) {
    const book = state.FinBooks.find(row => row.id === request.bookId);
    if (!book) fail('Finance book not found.');
    if (book.archived) fail('Finance book is archived.');
    if (workflowLockedStatuses.includes(book.status)) fail('This finance book is already in the approval flow.');
    book.status = 'AwaitingOC';
    book.remarks = str(request.remarks || '');
    book.rejectStage = '';
    book.submittedBy = context.actor;
    book.submittedAt = context.now;
    book.checkedBy = '';
    book.checkedAt = '';
    book.forwardedBy = '';
    book.forwardedAt = '';
    book.reviewedBy = '';
    book.reviewedAt = '';
    book.version++;
  }
  function checkFinBook(state, request, context) {
    const book = state.FinBooks.find(row => row.id === request.bookId);
    if (!book) fail('Finance book not found.');
    if (book.status !== 'AwaitingOC') fail('Only finance books waiting for OC can be checked.');
    const approve = !!request.approve;
    const remarks = str(request.remarks);
    if (!approve && !remarks) fail('A reason is required when returning a finance book.');
    if (approve) {
      book.status = 'OCChecked';
      book.checkedBy = context.actor;
      book.checkedAt = context.now;
      book.remarks = '';
      book.rejectStage = '';
    } else {
      book.status = 'Rejected';
      book.rejectStage = 'OC';
      book.remarks = remarks;
      book.checkedBy = '';
      book.checkedAt = '';
    }
    book.version++;
  }
  function forwardFinBook(state, request, context) {
    const book = state.FinBooks.find(row => row.id === request.bookId);
    if (!book) fail('Finance book not found.');
    if (book.status !== 'OCChecked') fail('Only OC-checked finance books can be forwarded for approval.');
    book.status = 'Submitted';
    book.forwardedBy = context.actor;
    book.forwardedAt = context.now;
    book.version++;
  }
  function reviewFinBook(state, request, context) {
    const book = state.FinBooks.find(row => row.id === request.bookId);
    if (!book) fail('Finance book not found.');
    if (book.status !== 'Submitted') fail('Only forwarded finance books can receive final approval.');
    const approve = !!request.approve;
    const remarks = str(request.remarks);
    if (!approve && !remarks) fail('A reason is required when rejecting.');
    book.status = approve ? 'Approved' : 'Rejected';
    book.remarks = approve ? '' : remarks;
    book.rejectStage = approve ? '' : 'Final';
    book.reviewedBy = context.actor;
    book.reviewedAt = context.now;
    book.version++;
  }
  const finWorkflowFields = ['status', 'remarks', 'rejectStage', 'submittedBy', 'submittedAt', 'checkedBy', 'checkedAt', 'forwardedBy', 'forwardedAt', 'reviewedBy', 'reviewedAt'];
  function assertChildOwned(state, table, input, key, expectedId, label) {
    const id = str(input && input.id);
    if (!id) return;
    const current = state[table].find(row => row.id === id);
    if (!current) fail('Unknown ' + label + ' record. Leave ID blank for a new row.');
    if (str(current[key]) !== str(expectedId)) fail(label + ' belongs to another record.');
  }
  function saveFinanceBook(state, request, context) {
    const payload = request.book;
    if (!payload || typeof payload !== 'object') fail('Finance book payload is required.');
    const existing = payload.id ? state.FinBooks.find(row => row.id === payload.id) : null;
    if (existing && workflowLockedStatuses.includes(existing.status)) fail('Unlock or reopen this finance book before editing.');
    const safe = Object.assign({}, payload);
    finWorkflowFields.forEach(key => { delete safe[key]; });
    if (existing) {
      safe.id = existing.id;
      safe.version = existing.version;
      // packageId is ownership — never retarget via generic save.
      safe.packageId = existing.packageId;
      safe.status = existing.status === 'Rejected' ? 'Draft' : existing.status;
    } else {
      safe.status = 'Draft';
      safe.packageId = str(payload.packageId || request.packageId || '');
    }
    safe.remarks = existing && existing.status === 'Rejected' ? existing.remarks : '';
    safe.rejectStage = existing && existing.status === 'Rejected' ? existing.rejectStage : '';
    safe.submittedBy = existing ? existing.submittedBy : '';
    safe.submittedAt = existing ? existing.submittedAt : '';
    safe.checkedBy = existing ? existing.checkedBy : '';
    safe.checkedAt = existing ? existing.checkedAt : '';
    safe.forwardedBy = existing ? existing.forwardedBy : '';
    safe.forwardedAt = existing ? existing.forwardedAt : '';
    safe.reviewedBy = existing ? existing.reviewedBy : '';
    safe.reviewedAt = existing ? existing.reviewedAt : '';
    const book = upsert(state, 'FinBooks', safe, context.uuid);
    const incomes = payload.incomes || [];
    const expenses = payload.expenses || [];
    const forms = payload.reimbursements || [];
    // Existing child ids must already belong to this book — never steal from another book/form.
    incomes.forEach(input => assertChildOwned(state, 'FinIncomes', input, 'bookId', book.id, 'Income'));
    expenses.forEach(input => assertChildOwned(state, 'FinExpenses', input, 'bookId', book.id, 'Expense'));
    forms.forEach(formInput => {
      assertChildOwned(state, 'FinReimbursements', formInput, 'bookId', book.id, 'Reimbursement form');
      const formId = str(formInput.id);
      (formInput.lines || []).forEach(lineInput => {
        const lineId = str(lineInput.id);
        if (!lineId) return;
        const currentLine = state.FinReimburseLines.find(row => row.id === lineId);
        if (!currentLine) fail('Unknown reimbursement line. Leave ID blank for a new row.');
        // Existing lines cannot move between forms, even inside one request.
        if (!formId || str(currentLine.reimbursementId) !== formId) fail('Reimbursement line belongs to another form.');
        const currentForm = state.FinReimbursements.find(row => row.id === currentLine.reimbursementId);
        if (!currentForm || str(currentForm.bookId) !== str(book.id)) fail('Reimbursement line belongs to another book.');
      });
    });
    const syncChildren = (table, rows, key) => {
      const keep = new Set();
      rows.forEach(input => {
        const row = upsert(state, table, Object.assign({}, input, { [key]: book.id }), context.uuid);
        keep.add(row.id);
      });
      state[table] = state[table].filter(row => !(row[key] === book.id && !keep.has(row.id)));
    };
    syncChildren('FinIncomes', incomes, 'bookId');
    syncChildren('FinExpenses', expenses, 'bookId');
    const keepForms = new Set();
    const keepLines = new Set();
    forms.forEach(formInput => {
      const form = upsert(state, 'FinReimbursements', Object.assign({}, formInput, { bookId: book.id }), context.uuid);
      keepForms.add(form.id);
      (formInput.lines || []).forEach(lineInput => {
        const line = upsert(state, 'FinReimburseLines', Object.assign({}, lineInput, { reimbursementId: form.id }), context.uuid);
        keepLines.add(line.id);
      });
    });
    state.FinReimbursements = state.FinReimbursements.filter(row => !(row.bookId === book.id && !keepForms.has(row.id)));
    const formBooks = new Map(state.FinReimbursements.map(row => [row.id, row.bookId]));
    state.FinReimburseLines = state.FinReimburseLines.filter(row => {
      const formBook = formBooks.get(row.reimbursementId);
      if (!formBook) return false;
      if (formBook !== book.id) return true;
      return keepLines.has(row.id);
    });
    return book;
  }
  const finAttachmentAllowed = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.pdf': 'application/pdf' };
  const finAttachmentMaxBytes = 5 * 1024 * 1024;
  const finAttachmentMaxCount = 30;
  const finAttachmentMaxTotalBytes = 50 * 1024 * 1024;
  function attachmentBookStatusEditable_(status) {
    return status === 'Draft' || status === 'Rejected';
  }
  function uploadFinanceAttachment(state, request, context) {
    const book = state.FinBooks.find(row => row.id === request.bookId);
    if (!book) fail('Finance book not found.');
    if (!attachmentBookStatusEditable_(book.status)) fail('Only draft or returned finance books can change attachments.');
    const fileName = str(request.fileName);
    const mime = str(request.mime);
    const fileId = str(request.fileId);
    const bytes = Number(request.bytes);
    if (!fileName) fail('File name is required.');
    if (!fileId) fail('Attachment storage failed.');
    if (!Number.isFinite(bytes) || bytes <= 0) fail('Attachment content is empty.');
    if (bytes > finAttachmentMaxBytes) fail('Attachment exceeds the 5 MiB limit.');
    const dot = fileName.lastIndexOf('.');
    const extension = dot >= 0 ? fileName.slice(dot).toLowerCase() : '';
    const expectedMime = finAttachmentAllowed[extension];
    if (!expectedMime) fail('Allowed attachments: JPG, PNG, PDF.');
    if (mime && mime !== expectedMime) fail('Declared type does not match the file extension.');
    if (!mime) request.mime = expectedMime;
    const active = (state.finAttachments || []).filter(row => row.bookId === book.id && row.active);
    if (active.length >= finAttachmentMaxCount) fail('A finance book allows at most 30 active attachments.');
    const total = active.reduce((sum, row) => sum + (Number(row.bytes) || 0), 0);
    if (total + bytes > finAttachmentMaxTotalBytes) fail('A finance book allows at most 50 MiB of attachments.');
    state.finAttachments = Array.isArray(state.finAttachments) ? state.finAttachments : [];
    const attachment = {
      id: 'FAT-' + context.uuid(),
      version: 1,
      bookId: book.id,
      fileName,
      fileId,
      mime: mime || expectedMime,
      bytes,
      uploadedBy: str(context.actor),
      uploadedAt: context.now,
      active: true
    };
    state.finAttachments.push(attachment);
    book.version++;
    return attachment;
  }
  function removeFinanceAttachment(state, request, context) {
    const attachmentId = str(request.attachmentId);
    const attachment = (state.finAttachments || []).find(row => row.id === attachmentId);
    if (!attachment) fail('Finance attachment not found.');
    if (!attachment.active) fail('Finance attachment is already removed.');
    const book = state.FinBooks.find(row => row.id === attachment.bookId);
    if (!book) fail('Finance book not found.');
    if (!attachmentBookStatusEditable_(book.status)) fail('Only draft or returned finance books can change attachments.');
    attachment.active = false;
    attachment.version++;
    book.version++;
    return attachment;
  }
  function dutyRecordYearHours(state, memberId, year) {
    const rows = (state.DutyRecords || []).filter(row => row.memberId === memberId && Number(row.year) === Number(year) && row.hours !== null && Number.isFinite(Number(row.hours)));
    if (!rows.length) return null;
    return Math.round(rows.reduce((total, row) => total + Number(row.hours), 0) * 100) / 100;
  }
  // Owner 2026-12-21: only a PASSED BFA / EFA exam (New, Renew, Recert) counts for efficiency; Fail does not,
  // a Pending result keeps the year Pending. AFA, Home Nursing and other exams do not count.
  const isEfficiencyExam = type => /^(BFA|EFA)\b/i.test(str(type));
  function summary(state, memberId, year) {
    const activities = new Map(state.Activities.filter(row => !row.archived && yearOf(row.date) === Number(year)).map(row => [row.id, row]));
    const attended = new Set(state.Attendance.filter(row => row.memberId === memberId && row.present && activities.has(row.activityId)).map(row => row.activityId));
    const dim = [...attended].filter(id => activities.get(id).tags.includes('DIM')).length;
    const inspection = [...attended].some(id => activities.get(id).tags.includes('Inspection'));
    const exam = state.Exams.some(row => !row.archived && row.memberId === memberId && yearOf(row.date) === Number(year) && isEfficiencyExam(row.type) && row.attended && row.result === 'Pass');
    const duty = state.Duty.find(row => row.memberId === memberId && row.year === Number(year));
    const annualHours = duty ? duty.hours : null;
    // F12: a year with Duty Record entries uses their total; older years keep Annual Duty.
    // If both exist for the same year, the larger total is used so a half-entered year never drops hours.
    const recordHours = dutyRecordYearHours(state, memberId, year);
    const hours = recordHours === null ? annualHours : annualHours === null ? recordHours : Math.max(recordHours, annualHours);
    const participantRecords = state.Attendance.filter(row => row.memberId === memberId && activities.has(row.activityId));
    const dimKnown = dim >= 12 || participantRecords.some(row => activities.get(row.activityId).tags.includes('DIM'));
    const inspectionKnown = inspection || participantRecords.some(row => activities.get(row.activityId).tags.includes('Inspection'));
    const examKnown = exam || state.Exams.some(row => !row.archived && row.memberId === memberId && yearOf(row.date) === Number(year) && isEfficiencyExam(row.type) && ['Fail', 'Absent'].includes(row.result));
    const rule = hours === null || !dimKnown || !inspectionKnown || !examKnown ? 'Pending' : hours >= 60 && dim >= 12 && inspection && exam ? 'Efficient' : 'Not efficient';
    // Owner override for special cases (always with a reason); the rule result is kept for display.
    const enrolment = (state.Enrolments || []).find(row => row.memberId === memberId && Number(row.year) === Number(year));
    const override = enrolment && EFF_OVERRIDES.includes(enrolment.effOverride) ? enrolment.effOverride : '';
    const efficient = override || rule;
    return { memberId, year: Number(year), hours, dim, inspection, exam, efficient, ruleEfficient: rule, override, overrideReason: override ? str(enrolment.effReason) : '' };
  }
  function setupPreview(state) {
    const missing = recommendedCatalog.filter(recommended => !state.Catalog.some(row => row.code === recommended.code || (row.kind === recommended.kind && row.category === recommended.category && row.name === recommended.name && row.level === recommended.level)));
    const legacyExams = state.Catalog.filter(row => row.kind === 'Exam' && !row.archived && ['EFA', 'BFA'].includes(row.name));
    return { missing: copy(missing), legacyExams: legacyExams.map(row => ({ id: row.id, name: row.name })), ready: missing.length === 0 && legacyExams.length === 0 };
  }
  function applyRecommendedSetup(original, context) {
    const state = upgradeState(original);
    if (context.revision !== state.revision) fail('Conflict: newer data is available. Reload before applying setup.');
    const legacySilver = state.Catalog.find(row => row.code === 'SSS_700');
    if (legacySilver) {
      const referenced = state.Awards.some(award => award.catalogId === legacySilver.id);
      if (referenced) {
        legacySilver.archived = true;
        legacySilver.version++;
      } else {
        Object.assign(legacySilver, { code: 'SSS_750', level: 'SSS 750 - Silver', eligibilityThreshold: 750, archived: false, version: legacySilver.version + 1 });
      }
    }
    recommendedCatalog.forEach(recommended => {
      let row = state.Catalog.find(item => item.code === recommended.code);
      if (!row) row = state.Catalog.find(item => item.kind === recommended.kind && item.category === recommended.category && item.name === recommended.name && item.level === recommended.level);
      if (row) {
        const changed = !row.code || row.sortOrder !== recommended.sortOrder || row.eligibilityMetric !== recommended.eligibilityMetric || row.eligibilityThreshold !== recommended.eligibilityThreshold;
        if (changed) Object.assign(row, recommended, { id: row.id, version: row.version + 1, archived: false });
      } else state.Catalog.push(Object.assign({ id: 'CAT-' + context.uuid(), version: 1 }, recommended));
    });
    state.Catalog.filter(row => row.kind === 'Exam' && ['EFA', 'BFA'].includes(row.name) && !row.code && !row.archived).forEach(row => { row.archived = true; row.version++; });
    state.Awards.forEach(row => {
      if (row.catalogId) return;
      const catalog = state.Catalog.find(item => item.kind === 'Award' && item.category === row.category && item.name === row.name && item.level === row.level);
      if (catalog) { row.catalogId = catalog.id; row.version++; }
    });
    return finish(state, context.actor, 'Apply recommended system setup', context.now);
  }
  // Same total the SSS recommendation uses: once a member has any Duty Record /
  // Previous row, the latest ledger year's cumulative (Previous balance + that
  // year's records); otherwise the legacy annual Duty hours sum.
  function memberLifetimeDutyHours(state, memberId) {
    const ledgerYears = [...state.DutyPrevious, ...state.DutyRecords].filter(row => row.memberId === memberId).map(row => Number(row.year)).filter(Number.isFinite);
    const reportYear = ledgerYears.length ? Math.max(...ledgerYears) : null;
    return reportYear == null
      ? state.Duty.filter(row => row.memberId === memberId && row.hours !== null).reduce((total, row) => total + row.hours, 0)
      : dutyReportBundle(state, { memberId, year: reportYear }).cumulative;
  }
  function awardEligibility(state) {
    const years = new Set();
    state.Duty.forEach(row => years.add(row.year));
    state.Enrolments.forEach(row => years.add(row.year));
    state.Activities.forEach(row => years.add(yearOf(row.date)));
    state.Exams.forEach(row => years.add(yearOf(row.date)));
    const eligible = [];
    const members = state.Members.map(member => {
      const lifetimeDutyHours = memberLifetimeDutyHours(state, member.id);
      const efficientYears = [...years].filter(year => year && summary(state, member.id, year).efficient === 'Efficient').length;
      const issued = new Set(state.Awards.filter(row => row.memberId === member.id).map(row => row.catalogId).filter(Boolean));
      state.Catalog.filter(row => row.kind === 'Award' && !row.archived && row.eligibilityMetric && !issued.has(row.id)).sort((first, second) => first.sortOrder - second.sortOrder).forEach(catalog => {
        const value = catalog.eligibilityMetric === 'lifetimeDutyHours' ? lifetimeDutyHours : efficientYears;
        if (value >= catalog.eligibilityThreshold) eligible.push({ memberId: member.id, catalogId: catalog.id, category: catalog.category, name: catalog.name, level: catalog.level, metric: catalog.eligibilityMetric, value, threshold: catalog.eligibilityThreshold });
      });
      return { memberId: member.id, lifetimeDutyHours, efficientYears };
    });
    return { eligible, members };
  }
  // Homepage order: pinned first, then newest date, then newest entry. No author, no email.
  function publicAnnouncements(state) {
    return (state.announcements || []).slice()
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || str(b.date).localeCompare(str(a.date)) || str(b.createdAt).localeCompare(str(a.createdAt)))
      .map(row => ({ id: str(row.id), title: str(row.title), body: str(row.body), date: str(row.date), tag: str(row.tag), pinned: row.pinned === true, link: str(row.link) }));
  }
  function projectPublic(state) {
    return { schema: 1, revision: state.revision, updatedAt: state.updatedAt, members: state.Members.map(member => ({ name: member.name, sjamId: member.sjamId, status: member.status, awards: state.Awards.filter(award => award.memberId === member.id && !award.archived).map(award => ({ name: award.name, date: award.date, category: award.category, level: award.level })), dutyHours: Math.round(memberLifetimeDutyHours(state, member.id) * 100) / 100 })), announcements: publicAnnouncements(state) };
  }
  function publicSearch(payload, query, mode) {
    const value = norm(query);
    if (!value) return [];
    if (!['name', 'sjamId'].includes(mode)) fail('Only name and SJAM ID searches are supported.');
    return payload.members.filter(member => mode === 'sjamId' ? norm(member.sjamId) === value : norm(member.name).includes(value));
  }
  function importRows(original, workbook, context) {
    const state = copy(original);
    const errors = [];
    const changes = [];
    const order = ['Catalog', 'Members', 'Activities', 'Attendance', 'Exams', 'Duty', 'Awards', 'Enrolments'];
    const seen = new Set();
    order.forEach(table => (workbook[table] || []).forEach((input, index) => {
      try {
        if (table === 'Catalog') {
          const templateRow = empty().Catalog.find(row => row.id === str(input.id));
          if (templateRow && JSON.stringify(normalize(table, input)) === JSON.stringify(normalize(table, templateRow))) return;
        }
        if (input.id && seen.has(table + ':' + input.id)) fail('Repeated record ID in file.');
        if (input.id) seen.add(table + ':' + input.id);
        const prepared = table === 'Members' && !str(input.id) && !str(input.status) ? Object.assign({}, input, { status: 'Active' }) : input;
        const previous = state[table].find(row => row.id === str(prepared.id));
        const normalized = normalize(table, prepared);
        if (previous && normalized.version !== previous.version) fail('Conflict: export current data first.');
        if (previous && JSON.stringify(normalized) === JSON.stringify(normalize(table, previous))) return;
        const row = upsert(state, table, prepared, context.uuid);
        changes.push({ sheet: table, row: input.__excelRow || index + 2, id: row.id, change: previous ? 'Update' : 'Add' });
      } catch (error) { errors.push({ sheet: table, row: input.__excelRow || index + 2, message: error.message }); }
    }));
    if (!errors.length) {
      try { validateState(state); } catch (error) {
        const change = changes.find(row => row.sheet === error.table && row.id === error.recordId);
        errors.push({ sheet: error.table || 'Relationships', row: change ? change.row : null, message: error.message });
      }
    }
    if (!errors.length && changes.length) finish(state, context.actor, 'Excel import: ' + changes.length + ' changes', context.now);
    return { state: errors.length ? null : state, changes, errors, revision: original.revision };
  }
  function recycleBundle(state, table, id) {
    if (!fields[table]) fail('Unknown record type.');
    const root = state[table].find(row => row.id === id);
    if (!root) fail('Record not found. Reload current data.');
    const selected = Object.fromEntries(tables.map(name => [name, new Set()]));
    selected[table].add(id);
    let changed = true;
    const add = (name, rows) => rows.forEach(row => { if (!selected[name].has(row.id)) { selected[name].add(row.id); changed = true; } });
    while (changed) {
      changed = false;
      const memberIds = selected.Members;
      if (memberIds.size) ['Attendance', 'Exams', 'Duty', 'Awards', 'Enrolments', 'DutyRecords', 'DutyPrevious'].forEach(name => add(name, state[name].filter(row => memberIds.has(row.memberId))));
      const activityIds = selected.Activities;
      if (activityIds.size) {
        add('Attendance', state.Attendance.filter(row => activityIds.has(row.activityId)));
        add('Exams', state.Exams.filter(row => activityIds.has(row.activityId)));
        add('DutyRecords', state.DutyRecords.filter(row => activityIds.has(row.activityId)));
        add('DutyProofs', state.DutyProofs.filter(row => activityIds.has(row.activityId)));
      }
      if (selected.Attendance.size) add('Exams', state.Exams.filter(exam => exam.activityId && state.Attendance.some(attendance => selected.Attendance.has(attendance.id) && attendance.activityId === exam.activityId && attendance.memberId === exam.memberId)));
      const bookIds = selected.FinBooks;
      if (bookIds.size) {
        add('FinIncomes', state.FinIncomes.filter(row => bookIds.has(row.bookId)));
        add('FinExpenses', state.FinExpenses.filter(row => bookIds.has(row.bookId)));
        add('FinReimbursements', state.FinReimbursements.filter(row => bookIds.has(row.bookId)));
      }
      if (selected.FinReimbursements.size) add('FinReimburseLines', state.FinReimburseLines.filter(row => selected.FinReimbursements.has(row.reimbursementId)));
      selected.Catalog.forEach(catalogId => {
        const catalog = state.Catalog.find(row => row.id === catalogId);
        if (!catalog) return;
        if (catalog.kind === 'Exam') {
          add('Activities', state.Activities.filter(row => row.tags.includes('Exam') && row.examType === catalog.name));
          add('Exams', state.Exams.filter(row => row.type === catalog.name));
        } else add('Awards', state.Awards.filter(row => row.category === catalog.category && row.name === catalog.name && row.level === catalog.level));
      });
    }
    const records = {};
    tables.forEach(name => { const rows = state[name].filter(row => selected[name].has(row.id)); if (rows.length) records[name] = copy(rows); });
    const counts = Object.fromEntries(Object.entries(records).map(([name, rows]) => [name, rows.length]));
    const label = table === 'Members' ? root.name : table === 'Activities' ? root.name : table === 'Catalog' ? root.name : table === 'FinBooks' ? root.activityName : root.id;
    return { rootTable: table, rootId: id, label, records, counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) };
  }
  function recycleDelete(original, table, id, context) {
    const state = copy(original);
    if (context.revision !== state.revision) fail('Conflict: newer data is available. Reload before deleting.');
    const bundle = recycleBundle(state, table, id);
    Object.entries(bundle.records).forEach(([name, rows]) => { const ids = new Set(rows.map(row => row.id)); state[name] = state[name].filter(row => !ids.has(row.id)); });
    state.trash = Array.isArray(state.trash) ? state.trash : [];
    state.trash.unshift({ id: 'TRASH-' + context.uuid(), deletedAt: context.now, actor: context.actor, rootTable: bundle.rootTable, rootId: bundle.rootId, label: bundle.label, records: bundle.records, counts: bundle.counts });
    return finish(state, context.actor, 'Delete to Recycle Bin: ' + table + ':' + id, context.now);
  }
  function allMembersBundle(state) {
    if (!state.Members.length) fail('There are no students to delete.');
    const memberIds = new Set(state.Members.map(row => row.id));
    const records = { Members: copy(state.Members) };
    ['Attendance', 'Exams', 'Duty', 'Awards', 'Enrolments', 'DutyRecords', 'DutyPrevious'].forEach(name => {
      const rows = state[name].filter(row => memberIds.has(row.memberId));
      if (rows.length) records[name] = copy(rows);
    });
    const counts = Object.fromEntries(Object.entries(records).map(([name, rows]) => [name, rows.length]));
    return { rootTable: 'Members', rootId: '*', label: 'All students', records, counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) };
  }
  function recycleDeleteAllMembers(original, context) {
    const state = copy(original);
    if (context.revision !== state.revision) fail('Conflict: newer data is available. Reload before deleting.');
    const bundle = allMembersBundle(state);
    Object.entries(bundle.records).forEach(([name, rows]) => { const ids = new Set(rows.map(row => row.id)); state[name] = state[name].filter(row => !ids.has(row.id)); });
    state.trash = Array.isArray(state.trash) ? state.trash : [];
    state.trash.unshift({ id: 'TRASH-' + context.uuid(), deletedAt: context.now, actor: context.actor, rootTable: bundle.rootTable, rootId: bundle.rootId, label: bundle.label, records: bundle.records, counts: bundle.counts });
    return finish(state, context.actor, 'Delete all students to Recycle Bin: ' + bundle.counts.Members, context.now);
  }
  function restoreTrash(original, trashId, context) {
    const state = copy(original);
    if (context.revision !== state.revision) fail('Conflict: newer data is available. Reload before restoring.');
    state.trash = Array.isArray(state.trash) ? state.trash : [];
    const item = state.trash.find(row => row.id === trashId);
    if (!item) fail('Recycle Bin item not found.');
    Object.entries(item.records).forEach(([name, rows]) => rows.forEach(saved => {
      if (state[name].some(row => row.id === saved.id)) fail('Cannot restore because record ID already exists: ' + saved.id);
      const row = copy(saved); row.version = Number(row.version) + 1; state[name].push(row);
    }));
    state.trash = state.trash.filter(row => row.id !== trashId);
    return finish(state, context.actor, 'Restore from Recycle Bin: ' + item.rootTable + ':' + item.rootId, context.now);
  }
  // Response-only projection. Never persist this view or use it as the mutation source.
  function projectForActor(state, actor) {
    actor = actor || {};
    if (actor.owner) return copy(state);
    const email = str(actor.email).trim().toLowerCase();
    const assigned = (pkg, role) => !!email && str(pkg[role + 'Email']).trim().toLowerCase() === email;
    const packages = state.DocPackages || [];
    const docPackages = new Set(packages.filter(pkg => actor.admin || assigned(pkg, 'os') || assigned(pkg, 'oc')).map(pkg => pkg.id));
    const financePackages = new Set(packages.filter(pkg => assigned(pkg, 'ot') || assigned(pkg, 'oc')).map(pkg => pkg.id));
    const ownPackages = new Set(packages.filter(pkg => assigned(pkg, 'os') || assigned(pkg, 'ot') || assigned(pkg, 'oc')).map(pkg => pkg.id));
    const view = { schema: state.schema, revision: state.revision, sequence: actor.admin ? state.sequence : 0, updatedAt: state.updatedAt, publishedRevision: state.publishedRevision, audit: [], trash: [] };
    tables.forEach(table => { view[table] = []; });
    const rows = (table, predicate) => (state[table] || []).filter(predicate).map(row => {
      const safe = {};
      fields[table].forEach(key => { if (Object.prototype.hasOwnProperty.call(row, key) && row[key] !== undefined) safe[key] = copy(row[key]); });
      return safe;
    });
    if (actor.admin) {
      ['Members', 'Activities', 'Attendance', 'Exams', 'Duty', 'Awards', 'Enrolments', 'Catalog'].forEach(table => { view[table] = rows(table, () => true); });
      // Admins are Duty In Charge too; Efficient (F12) needs the Duty Record totals.
      view.DutyRecords = rows('DutyRecords', () => true);
      // Letter Head (committee names + contacts) is an Admin tool.
      view.letterheads = copy(state.letterheads || []);
      view.announcements = copy(state.announcements || []);
    }
    // Annual Finance (Treasurer's yearly Income & Expense account + division assets).
    if (actor.treasurer) {
      view.annualFinance = copy(state.annualFinance || []);
      view.divisionAssets = copy(state.divisionAssets || []);
      view.annualNotes = copy(state.annualNotes || []);
    }
    view.DocItems = rows('DocItems', row => docPackages.has(row.packageId));
    const types = new Set(packages.filter(pkg => docPackages.has(pkg.id)).map(pkg => pkg.activityType));
    const templateIds = new Set(view.DocItems.map(row => row.templateId).filter(Boolean));
    view.DocTemplates = rows('DocTemplates', row => types.has(row.activityType) || templateIds.has(row.id));
    view.FinBooks = rows('FinBooks', row => actor.treasurer || financePackages.has(row.packageId));
    const bookIds = new Set(view.FinBooks.map(row => row.id));
    ['FinIncomes', 'FinExpenses', 'FinReimbursements'].forEach(table => { view[table] = rows(table, row => bookIds.has(row.bookId)); });
    const formIds = new Set(view.FinReimbursements.map(row => row.id));
    view.FinReimburseLines = rows('FinReimburseLines', row => formIds.has(row.reimbursementId));
    const visiblePackages = new Set([...docPackages, ...ownPackages, ...view.FinBooks.map(row => row.packageId).filter(Boolean)]);
    view.DocPackages = rows('DocPackages', pkg => visiblePackages.has(pkg.id)).map(pkg => {
      if (actor.admin || ownPackages.has(pkg.id)) return pkg;
      // A finance reviewer needs activity context, not other officers' identities.
      const safe = {};
      ['id', 'version', 'activityType', 'year', 'eventDate', 'status', 'archived'].forEach(key => { if (Object.prototype.hasOwnProperty.call(pkg, key)) safe[key] = pkg[key]; });
      return safe;
    });
    view.finAttachments = (state.finAttachments || [])
      .filter(row => row && row.active && bookIds.has(row.bookId))
      .map(row => copy(row));
    return view;
  }
  function purgeTrash(original, trashId, context) {
    const state = copy(original);
    if (context.revision !== state.revision) fail('Conflict: newer data is available. Reload before permanently deleting.');
    state.trash = Array.isArray(state.trash) ? state.trash : [];
    const item = state.trash.find(row => row.id === trashId);
    if (!item) fail('Recycle Bin item not found.');
    state.trash = state.trash.filter(row => row.id !== trashId);
    return finish(state, context.actor, 'Permanently delete: ' + item.rootTable + ':' + item.rootId, context.now);
  }
  // --- Hub notifications (pure helpers) ---
  const hubKinds = ['DraftSaved', 'SubmittedToOC', 'OCChecked', 'ReturnedByOC', 'ForwardedForApproval', 'Approved', 'ReturnedByFinal'];
  function hubEmail_(value) { return str(value).toLowerCase(); }
  function hubAccessList_(value) {
    if (value == null) return [];
    return (Array.isArray(value) ? value : [value]).map(hubEmail_).filter(Boolean);
  }
  function hubPackageOf_(state, entityType, entityId) {
    if (entityType === 'document') {
      const item = (state.DocItems || []).find(row => row.id === entityId);
      return item ? (state.DocPackages || []).find(row => row.id === item.packageId) || null : null;
    }
    if (entityType === 'finance') {
      const book = (state.FinBooks || []).find(row => row.id === entityId);
      return book && book.packageId ? (state.DocPackages || []).find(row => row.id === book.packageId) || null : null;
    }
    return null;
  }
  function hubEntity_(state, entityType, entityId) {
    if (entityType === 'document') return (state.DocItems || []).find(row => row.id === entityId) || null;
    if (entityType === 'finance') return (state.FinBooks || []).find(row => row.id === entityId) || null;
    return null;
  }
  function hubEntityTitle_(entityType, entity) {
    if (!entity) return '';
    return entityType === 'document' ? str(entity.title) : str(entity.activityName);
  }
  function hubEntityVersion_(entityType, entity) {
    if (!entity) return 0;
    return Number(entity.version) || 0;
  }
  function hubRoleForEmail_(pkg, email, entityType, preferRole) {
    if (preferRole === 'owner' || preferRole === 'admin' || preferRole === 'treasurer') return preferRole;
    if (!pkg) return preferRole || '';
    const target = hubEmail_(email);
    if (hubEmail_(pkg.ocEmail) === target) return 'oc';
    if (entityType === 'document' && hubEmail_(pkg.osEmail) === target) return 'os';
    if (entityType === 'finance' && hubEmail_(pkg.otEmail) === target) return 'ot';
    if (hubEmail_(pkg.osEmail) === target) return 'os';
    if (hubEmail_(pkg.otEmail) === target) return 'ot';
    return preferRole || '';
  }
  function hubFinContentSignature_(state, bookId) {
    const book = (state.FinBooks || []).find(row => row.id === bookId);
    if (!book) return '';
    const pick = (rows, keys) => rows.map(row => keys.map(key => str(row[key]))).sort();
    const incomes = pick((state.FinIncomes || []).filter(row => row.bookId === bookId), ['date', 'description', 'amount']);
    const expenses = pick((state.FinExpenses || []).filter(row => row.bookId === bookId), ['date', 'item', 'description', 'quantity', 'unitCost', 'amount']);
    const forms = (state.FinReimbursements || []).filter(row => row.bookId === bookId).map(form => {
      const lines = pick((state.FinReimburseLines || []).filter(row => row.reimbursementId === form.id), ['lineNo', 'date', 'invoiceNo', 'particular', 'total']);
      return [String(str(form.formSeq)), str(form.treasurerName), str(form.formDate), str(form.purpose), str(form.chequeNo), str(form.amount), JSON.stringify(lines)];
    }).sort();
    return JSON.stringify({ name: str(book.activityName), remarks: str(book.remarks), incomes, expenses, forms });
  }
  function hubPushEvent_(events, draft, context) {
    const recipient = hubEmail_(draft.recipientEmail);
    if (!recipient) return;
    const existing = events.find(row =>
      hubEmail_(row.recipientEmail) === recipient &&
      row.kind === draft.kind &&
      row.entityId === draft.entityId &&
      row.destination === draft.destination
    );
    if (existing) {
      existing.entityVersion = draft.entityVersion;
      existing.createdAt = draft.createdAt;
      existing.entityTitle = draft.entityTitle;
      existing.actorEmail = draft.actorEmail;
      existing.packageId = draft.packageId;
      existing.entityType = draft.entityType;
      existing.role = draft.role;
      return;
    }
    events.push(Object.assign({ id: 'EVT-' + context.uuid() }, draft, { recipientEmail: recipient }));
  }
  function hubPruneEvents_(events, now) {
    const baseTime = Date.parse(now) || Date.now();
    const cutoff = baseTime - 90 * 24 * 60 * 60 * 1000;
    return events
      .filter(row => {
        const time = Date.parse(row.createdAt);
        return !Number.isFinite(time) || time >= cutoff;
      })
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 2000);
  }
  function hubResolveSubmitter_(state, entityType, entity, pkg, actorEmail) {
    const submittedBy = hubEmail_(entity && entity.submittedBy);
    const assigned = pkg ? [pkg.osEmail, pkg.otEmail, pkg.ocEmail].map(hubEmail_).filter(Boolean) : [];
    if (submittedBy && (!pkg || assigned.includes(submittedBy))) return submittedBy;
    // Revoked or missing submitter: fall back to current OS/OT only, never a revoked email.
    if (!pkg) return hubEmail_(actorEmail);
    const fallbackKey = entityType === 'finance' ? 'otEmail' : 'osEmail';
    return hubEmail_(pkg[fallbackKey]) || hubEmail_(actorEmail) || '';
  }
  function appendHubEvents(before, after, request, actor, access, context) {
    if (!after || typeof after !== 'object') return after;
    if (!Array.isArray(after.notificationEvents)) after.notificationEvents = [];
    const action = str(request && request.action);
    const now = (context && context.now) || new Date().toISOString();
    const actorEmail = hubEmail_(typeof actor === 'string' ? actor : actor && actor.email);
    const accessMap = access || {};
    const ownerList = hubAccessList_(accessMap.owner);
    const adminList = hubAccessList_(accessMap.admins);
    const treasurerList = hubAccessList_(accessMap.treasurers);
    const plan = [];
    const detect = (actionName, entityType, idFromRequest) => {
      if (action !== actionName) return null;
      const entityId = str(idFromRequest);
      const entityAfter = hubEntity_(after, entityType, entityId);
      if (!entityAfter) return null;
      return { entityType, entityId, entityAfter, entityBefore: hubEntity_(before, entityType, entityId) };
    };
    let info = detect('docItemUpload', 'document', request.itemId);
    if (info) plan.push({ kind: 'DraftSaved', info });
    info = detect('uploadFinanceAttachment', 'finance', request.bookId);
    if (info) plan.push({ kind: 'DraftSaved', info });
    if (action === 'removeFinanceAttachment') {
      const attachment = (before.finAttachments || []).find(row => row.id === str(request.attachmentId));
      info = detect('removeFinanceAttachment', 'finance', request.bookId || (attachment && attachment.bookId));
      if (info) plan.push({ kind: 'DraftSaved', info });
    }
    if (action === 'saveFinanceBook') {
      const requestedId = str(request.book && request.book.id) || str(request.bookId);
      let bookId = requestedId;
      let entityAfter = bookId ? hubEntity_(after, 'finance', bookId) : null;
      if (!entityAfter) {
        const beforeIds = new Set((before.FinBooks || []).map(row => row.id));
        const created = (after.FinBooks || []).filter(row => !beforeIds.has(row.id));
        if (created.length) {
          entityAfter = created[created.length - 1];
          bookId = entityAfter.id;
        }
      }
      if (entityAfter && hubFinContentSignature_(before, bookId) !== hubFinContentSignature_(after, bookId)) {
        plan.push({ kind: 'DraftSaved', info: { entityType: 'finance', entityId: bookId, entityAfter, entityBefore: hubEntity_(before, 'finance', bookId) } });
      }
    }
    info = detect('docItemSubmit', 'document', request.itemId);
    if (info) plan.push({ kind: 'SubmittedToOC', info });
    info = detect('submitFinBook', 'finance', request.bookId);
    if (info) plan.push({ kind: 'SubmittedToOC', info });
    if (action === 'docItemCheck') {
      info = detect('docItemCheck', 'document', request.itemId);
      if (info) plan.push({ kind: request.approve ? 'OCChecked' : 'ReturnedByOC', info });
    }
    if (action === 'checkFinBook') {
      info = detect('checkFinBook', 'finance', request.bookId);
      if (info) plan.push({ kind: request.approve ? 'OCChecked' : 'ReturnedByOC', info });
    }
    info = detect('docItemForward', 'document', request.itemId);
    if (info) plan.push({ kind: 'ForwardedForApproval', info });
    info = detect('forwardFinBook', 'finance', request.bookId);
    if (info) plan.push({ kind: 'ForwardedForApproval', info });
    if (action === 'docItemReview') {
      info = detect('docItemReview', 'document', request.itemId);
      if (info) plan.push({ kind: request.approve ? 'Approved' : 'ReturnedByFinal', info });
    }
    if (action === 'reviewFinBook') {
      info = detect('reviewFinBook', 'finance', request.bookId);
      if (info) plan.push({ kind: request.approve ? 'Approved' : 'ReturnedByFinal', info });
    }
    plan.forEach(entry => {
      const kind = entry.kind;
      const detail = entry.info;
      const entityType = detail.entityType;
      const entityId = detail.entityId;
      const entityAfter = detail.entityAfter;
      const pkg = hubPackageOf_(after, entityType, entityId);
      const base = {
        kind,
        packageId: pkg ? pkg.id : str(entityAfter.packageId || ''),
        entityType,
        entityId,
        entityVersion: hubEntityVersion_(entityType, entityAfter),
        entityTitle: hubEntityTitle_(entityType, entityAfter),
        actorEmail,
        createdAt: now
      };
      const push = (email, destination, role) => {
        const recipientEmail = hubEmail_(email);
        if (!recipientEmail) return;
        hubPushEvent_(after.notificationEvents, Object.assign({}, base, {
          recipientEmail,
          destination,
          role: role || hubRoleForEmail_(pkg, recipientEmail, entityType, role)
        }), context);
      };
      const ocEmail = pkg ? hubEmail_(pkg.ocEmail) : '';
      const submitter = hubResolveSubmitter_(after, entityType, entityAfter, pkg, actorEmail);
      if (kind === 'DraftSaved') {
        if (actorEmail) push(actorEmail, 'hall', hubRoleForEmail_(pkg, actorEmail, entityType, entityType === 'finance' ? 'ot' : 'os'));
        if (ocEmail) push(ocEmail, 'studio', 'oc');
      } else if (kind === 'SubmittedToOC') {
        if (ocEmail) push(ocEmail, 'studio', 'oc');
      } else if (kind === 'OCChecked') {
        if (submitter) push(submitter, 'hall', hubRoleForEmail_(pkg, submitter, entityType, entityType === 'finance' ? 'ot' : 'os'));
        const ocSelf = actorEmail || ocEmail;
        if (ocSelf) push(ocSelf, 'hall', 'oc');
      } else if (kind === 'ReturnedByOC') {
        if (submitter) push(submitter, 'studio', hubRoleForEmail_(pkg, submitter, entityType, entityType === 'finance' ? 'ot' : 'os'));
      } else if (kind === 'ForwardedForApproval') {
        ownerList.forEach(email => push(email, 'hall', 'owner'));
        const extra = entityType === 'finance' ? treasurerList : adminList;
        extra.forEach(email => push(email, 'hall', entityType === 'finance' ? 'treasurer' : 'admin'));
      } else if (kind === 'Approved' || kind === 'ReturnedByFinal') {
        if (submitter) push(submitter, 'hall', hubRoleForEmail_(pkg, submitter, entityType, entityType === 'finance' ? 'ot' : 'os'));
        if (ocEmail) push(ocEmail, 'hall', 'oc');
      }
    });
    after.notificationEvents = hubPruneEvents_(after.notificationEvents, now);
    return after;
  }
  function hubRoleHeld_(state, actor, email, entityType, entityId, targetRole) {
    if (actor.owner) return true;
    if (!targetRole) return true;
    if (targetRole === 'owner') return !!actor.owner;
    if (targetRole === 'admin') return !!actor.admin;
    if (targetRole === 'treasurer') return !!actor.treasurer;
    const pkg = hubPackageOf_(state, entityType, entityId);
    if (!pkg) return false;
    const target = hubEmail_(email);
    if (targetRole === 'oc') return hubEmail_(pkg.ocEmail) === target;
    if (targetRole === 'os') return hubEmail_(pkg.osEmail) === target;
    if (targetRole === 'ot') return hubEmail_(pkg.otEmail) === target;
    return false;
  }
  function hubNotificationFeed(state, actor, readMap, now) {
    actor = actor || {};
    const email = hubEmail_(typeof actor === 'string' ? actor : actor.email);
    const map = readMap && typeof readMap === 'object' ? readMap : {};
    const events = Array.isArray(state.notificationEvents) ? state.notificationEvents : [];
    const isOwner = !!actor.owner;
    const isAdmin = !!actor.admin;
    const isTreasurer = !!actor.treasurer;
    const visible = events.filter(row => {
      if (hubEmail_(row.recipientEmail) !== email) return false;
      const pkg = hubPackageOf_(state, row.entityType, row.entityId);
      const entity = hubEntity_(state, row.entityType, row.entityId);
      if (!entity) return false;
      // Entity read scope must match projectForActor.
      if (row.entityType === 'document') {
        if (!pkg) return false;
        const inScope = isOwner || isAdmin || hubEmail_(pkg.osEmail) === email || hubEmail_(pkg.ocEmail) === email;
        if (!inScope) return false;
      } else if (row.entityType === 'finance') {
        const inScope = isOwner || isTreasurer || (!!pkg && (hubEmail_(pkg.otEmail) === email || hubEmail_(pkg.ocEmail) === email));
        if (!inScope) return false;
      } else {
        return false;
      }
      // Event target role must still be held; former OC turned OT loses OC-only notices.
      return hubRoleHeld_(state, actor, email, row.entityType, row.entityId, row.role);
    });
    const refTime = Date.parse(now || state.updatedAt) || 0;
    const cutoff = refTime ? refTime - 90 * 24 * 60 * 60 * 1000 : 0;
    const items = visible
      .filter(row => !cutoff || (Date.parse(row.createdAt) || 0) >= cutoff)
      .map(row => {
        const claimed = Number(map[row.id]);
        const entityVersion = Number(row.entityVersion) || 0;
        // Do not trust read marks that claim a version beyond the event.
        const seenVersion = Number.isFinite(claimed) && claimed >= 0 && claimed <= entityVersion ? claimed : -1;
        return {
          id: row.id,
          kind: row.kind,
          packageId: row.packageId,
          entityType: row.entityType,
          entityId: row.entityId,
          entityVersion,
          entityTitle: row.entityTitle,
          actorEmail: row.actorEmail,
          createdAt: row.createdAt,
          unread: entityVersion > seenVersion,
          destination: row.destination,
          role: row.role
        };
      })
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || String(b.id).localeCompare(String(a.id)));
    const recent = items.slice(0, 100);
    // Counts only cover the returned list so hidden events cannot leave unfixable red dots.
    const unreadItems = recent.filter(item => item.unread);
    const activityUnread = {};
    const studioUnread = {};
    unreadItems.forEach(item => {
      if (item.destination === 'hall') {
        const key = item.packageId || '';
        activityUnread[key] = (activityUnread[key] || 0) + 1;
      } else if (item.destination === 'studio') {
        const key = item.role || '';
        studioUnread[key] = (studioUnread[key] || 0) + 1;
      }
    });
    return Object.freeze({
      notifications: Object.freeze(recent.map(item => Object.freeze(item))),
      unreadCount: unreadItems.length,
      activityUnread: Object.freeze(activityUnread),
      studioUnread: Object.freeze(studioUnread)
    });
  }
  // --- Service Stripe & Star applications (pure helpers) ---
  const SERVICE_STATUSES = ['PendingSecretary', 'Preparing', 'AwaitingSignature', 'AwaitingOwner', 'Ready', 'Submitted', 'NeedsInfo', 'Approved', 'Recorded'];
  const SERVICE_TRANSITIONS = {
    PendingSecretary: ['Preparing', 'NeedsInfo'],
    Preparing: ['AwaitingSignature', 'AwaitingOwner', 'Ready', 'NeedsInfo', 'PendingSecretary'],
    AwaitingSignature: ['Preparing', 'AwaitingOwner', 'Ready', 'NeedsInfo'],
    AwaitingOwner: ['Preparing', 'Ready', 'NeedsInfo'],
    Ready: ['Ready', 'Submitted', 'Preparing', 'NeedsInfo'],
    Submitted: ['Approved', 'NeedsInfo'],
    NeedsInfo: ['PendingSecretary', 'Preparing'],
    Approved: ['Recorded'],
    Recorded: []
  };
  const SERVICE_AWARD_TYPES = ['ServiceStripeStar', 'SpecialServiceShield'];
  const SSS_TIERS = [100, 200, 500, 750, 1000];
  function serviceAwardType(value) {
    const type = str(value) || 'ServiceStripeStar';
    if (!SERVICE_AWARD_TYPES.includes(type)) fail('Invalid service award type.');
    return type;
  }
  function sssTier(value, label) {
    const tier = value == null || value === '' ? null : Number(value);
    if (tier != null && !SSS_TIERS.includes(tier)) fail((label || 'SSS tier') + ' must be 100, 200, 500, 750, 1000 or blank.');
    return tier;
  }
  // Current SSS already held, as ticked on SSS-02: 0 = none, otherwise 100-750.
  // null = not answered. 1000 Emas is the top tier, so it cannot be "current".
  const CURRENT_SSS_TIERS = [0, 100, 200, 500, 750];
  function currentSssValue(value) {
    if (value == null || value === '') return null;
    const tier = Number(value);
    if (!CURRENT_SSS_TIERS.includes(tier)) fail('Current SSS Achieved must be None, 100, 200, 500, 750 or blank.');
    return tier;
  }
  function highestSssTier(hours) {
    const value = Number(hours);
    return SSS_TIERS.filter(tier => value >= tier).at(-1) || null;
  }
  function serviceValidateApplicant(applicant) {
    if (!applicant || typeof applicant !== 'object') fail('Applicant data is required.');
    const name = str(applicant.name);
    const ic = str(applicant.ic);
    if (!name) fail('Applicant name is required.');
    if (!ic) fail('Applicant IC is required.');
    if (name.length > 200) fail('Applicant name is too long.');
    if (ic.length > 50) fail('Applicant IC is too long.');
    return {
      name, ic,
      gender: str(applicant.gender).slice(0, 20),
      rank: str(applicant.rank).slice(0, 50),
      joined: str(applicant.joined).slice(0, 10),
      phone: str(applicant.phone).slice(0, 30),
      email: str(applicant.email).slice(0, 100),
      occupation: str(applicant.occupation).slice(0, 100)
    };
  }
  function serviceSubmit(state, request, context) {
    const applicant = serviceValidateApplicant(request.applicant);
    const awardType = serviceAwardType(request.awardType);
    let declaredYear = request.declaredYear == null ? null : Number(request.declaredYear);
    if (awardType === 'ServiceStripeStar' && declaredYear != null && ![1, 2, 3, 4, 5].includes(declaredYear)) fail('Declared year must be 1-5 or blank.');
    if (awardType === 'SpecialServiceShield') declaredYear = null;
    const declaredTier = awardType === 'SpecialServiceShield' ? sssTier(request.declaredTier, 'Declared SSS tier') : null;
    const declaredCurrentSss = awardType === 'SpecialServiceShield' ? currentSssValue(request.declaredCurrentSss) : null;
    const clientRequestId = str(request.clientRequestId).slice(0, 100);
    if (!clientRequestId) fail('Request ID is required.');
    state.serviceApplications = Array.isArray(state.serviceApplications) ? state.serviceApplications : [];
    const existing = state.serviceApplications.find(row => row.clientRequestId === clientRequestId);
    if (existing) return { reference: existing.id, deduplicated: true };
    const app = {
      id: 'SVC-' + context.uuid(),
      version: 1,
      createdAt: context.now,
      clientRequestId,
      applicant,
      awardType,
      declaredYear,
      declaredTier,
      declaredCurrentSss,
      confirmedYear: null,
      confirmedTier: null,
      confirmedDutyHours: null,
      dutyConfirmed: false,
      memberId: '',
      year: new Date(Date.parse(context.now) + 8 * 60 * 60 * 1000).getUTCFullYear(),
      status: 'PendingSecretary',
      remarks: '',
      attachments: [],
      ownerApproved: false
    };
    state.serviceApplications.push(app);
    return { reference: app.id, deduplicated: false };
  }
  function serviceListProjection(state) {
    return { applications: copy(state.serviceApplications || []), batches: copy(state.serviceBatches || []) };
  }
  function serviceSave(state, request, context) {
    const input = request.application;
    if (!input || typeof input !== 'object') fail('Application data is required.');
    const id = str(input.id);
    const app = (state.serviceApplications || []).find(row => row.id === id);
    if (!app) fail('Application not found.');
    if (input.version == null) fail('Version is required for editing.');
    if (Number(input.version) !== app.version) fail('Conflict: application changed. Reload first.');
    if (['Approved', 'Recorded'].includes(app.status)) {
      fail('Application is ' + app.status + '. Use reopen (NeedsInfo) before editing.');
    }
    // Phase 1: validate ALL changes on a temp copy before mutating
    const draft = copy(app);
    draft.awardType = serviceAwardType(draft.awardType);
    let contentChanged = false;
    if (input.applicant && typeof input.applicant === 'object') {
      const corrected = serviceValidateApplicant(input.applicant);
      if (JSON.stringify(corrected) !== JSON.stringify(app.applicant)) contentChanged = true;
      draft.applicant = corrected;
    }
    if (input.memberId !== undefined) {
      const mid = str(input.memberId).slice(0, 50);
      if (mid) {
        const member = (state.Members || []).find(row => row.id === mid);
        if (!member) fail('Member ID「' + mid + '」does not exist in the system.');
        if (member.ic && draft.applicant.ic && icKey(member.ic) !== icKey(draft.applicant.ic) && !input.confirmIcMismatch) {
          fail('Member IC does not match applicant IC. Set confirmIcMismatch after manual verification.');
        }
      }
      if (mid !== app.memberId) contentChanged = true;
      draft.memberId = mid;
    }
    if (input.confirmedYear !== undefined) {
      const cy = input.confirmedYear == null ? null : Number(input.confirmedYear);
      if (cy != null && ![1, 2, 3, 4, 5].includes(cy)) fail('Confirmed year must be 1-5 or blank.');
      if (cy !== app.confirmedYear) contentChanged = true;
      draft.confirmedYear = cy;
    }
    if (input.declaredTier !== undefined) {
      const tier = draft.awardType === 'SpecialServiceShield' ? sssTier(input.declaredTier, 'Declared SSS tier') : null;
      if (tier !== app.declaredTier) contentChanged = true;
      draft.declaredTier = tier;
    }
    if (input.currentSssTier !== undefined) {
      const current = draft.awardType === 'SpecialServiceShield' ? currentSssValue(input.currentSssTier) : null;
      if (current !== (app.currentSssTier ?? null)) contentChanged = true;
      draft.currentSssTier = current;
    }
    if (input.year !== undefined) {
      const y = Number(input.year);
      if (!Number.isInteger(y) || y < 2000 || y > 2100) fail('Year must be 2000-2100.');
      if (str(app.reference) && y !== Number(app.year)) fail('Application year cannot change after the Reference is assigned.');
      if (y !== app.year) contentChanged = true;
      draft.year = y;
    }
    if (input.declaredYear !== undefined) {
      const dy = input.declaredYear == null ? null : Number(input.declaredYear);
      if (dy != null && ![1, 2, 3, 4, 5].includes(dy)) fail('Declared year must be 1-5 or blank.');
      if (dy !== app.declaredYear) contentChanged = true;
      draft.declaredYear = dy;
    }
    if (input.remarks !== undefined) {
      const r = str(input.remarks).slice(0, 2000);
      draft.remarks = r;
    }
    if (draft.awardType === 'SpecialServiceShield' && draft.memberId) {
      const report = dutyReportBundle(state, { memberId: draft.memberId, year: draft.year });
      const tier = highestSssTier(report.cumulative);
      const prior = (state.Awards || []).map(award => ({ award, catalog: state.Catalog.find(row => row.id === award.catalogId) }))
        .filter(item => item.award.memberId === draft.memberId && item.catalog && item.catalog.category === 'Special Service Shield')
        .map(item => ({ tier: Number(item.catalog.eligibilityThreshold), certificate: item.award.certificate || '' }))
        .sort((a, b) => b.tier - a.tier)[0] || null;
      if (draft.confirmedTier !== tier || draft.confirmedDutyHours !== report.cumulative || draft.dutyConfirmed !== report.confirmed) contentChanged = true;
      draft.confirmedYear = null;
      draft.confirmedTier = tier;
      draft.confirmedDutyHours = report.cumulative;
      draft.dutyConfirmed = report.confirmed;
      draft.recordedSSS = prior;
    }
    if (draft.awardType === 'SpecialServiceShield') {
      // Which "Current SSS Achieved" box SSS-02 ticks. The Secretary's choice wins,
      // then an SSS award already recorded in the system, then what the student declared.
      const recorded = draft.memberId ? draft.recordedSSS || null : null;
      const beforeTier = app.currentSSS ? Number(app.currentSSS.tier) : null;
      if (draft.currentSssTier != null) draft.currentSSS = { tier: draft.currentSssTier, certificate: recorded && recorded.tier === draft.currentSssTier ? recorded.certificate : '', source: 'secretary' };
      else if (recorded) draft.currentSSS = Object.assign({}, recorded, { source: 'record' });
      else if (draft.declaredCurrentSss != null) draft.currentSSS = { tier: draft.declaredCurrentSss, certificate: '', source: 'student' };
      else draft.currentSSS = null;
      if ((draft.currentSSS ? draft.currentSSS.tier : null) !== beforeTier) contentChanged = true;
    }
    // Content change (not remarks) invalidates owner approval and demotes status
    if (contentChanged && ['Ready', 'Submitted'].includes(app.status)) {
      draft.ownerApproved = false;
      draft.status = 'Preparing';
    }
    // Content change on AwaitingOwner also demotes to Preparing (needs re-check)
    if (contentChanged && app.status === 'AwaitingOwner') {
      draft.ownerApproved = false;
      draft.status = 'Preparing';
    }
    // Expire generated attachments when form data changes (before documentStatus validation)
    // Manual/historical attachments remain active; remarks do NOT cause expiry
    if (contentChanged) {
      draft.attachments = (draft.attachments || []).map(a => {
        if (a.generated && a.active) return Object.assign({}, a, { active: false });
        return a;
      });
    }
    if (input.documentStatus !== undefined) {
      if (!['PendingSecretary', 'Preparing', 'AwaitingSignature', 'AwaitingOwner', 'NeedsInfo'].includes(app.status)) {
        fail('Return the application to preparation before changing its document status.');
      }
      if (!['Preparing', 'AwaitingOwner'].includes(input.documentStatus)) fail('Invalid document status.');
      if (input.documentStatus === 'AwaitingOwner') {
        if (!draft.memberId) fail('Bind a member first.');
        if (draft.awardType === 'SpecialServiceShield' && (!draft.dutyConfirmed || draft.confirmedTier == null)) fail('Confirm the Duty Record previous balance and reach an SSS tier first.');
        if (draft.awardType === 'SpecialServiceShield' && !draft.currentSSS) fail('Choose Current SSS Achieved (None, 100, 200, 500 or 750) first.');
        if (draft.awardType === 'ServiceStripeStar' && draft.confirmedYear == null) fail('Confirm the Efficient year first.');
        if (!(draft.attachments || []).some(a => a.active && a.kind === 'duty')) fail('Upload Duty Records first.');
        serviceValidateSigned(draft, true);
      }
      draft.status = input.documentStatus;
      draft.ownerApproved = false;
    }
    // Auto-generate reference AFTER all validation, using FINAL draft.year
    // First save does not require confirmedYear or memberId — generates on any save if empty
    if (!str(draft.reference)) {
      const finalYear = Number(draft.year) || new Date(Date.parse(context.now) + 8 * 60 * 60 * 1000).getUTCFullYear();
      draft.year = finalYear;
      draft.reference = serviceGenerateReference(state, finalYear);
    }
    draft.version = app.version + 1;
    // Phase 2: commit all changes at once
    Object.assign(app, draft);
    (state.serviceBatches || []).forEach(b => {
      if ((b.applicationIds || []).includes(app.id)) b.ownerApproved = false;
    });
    return app.id;
  }
  function serviceSaveBatch(state, request, context) {
    const input = request.batch;
    if (!input || typeof input !== 'object') fail('Batch data is required.');
    state.serviceBatches = Array.isArray(state.serviceBatches) ? state.serviceBatches : [];
    state.serviceApplications = Array.isArray(state.serviceApplications) ? state.serviceApplications : [];
    const id = str(input.id);
    let batch = id ? state.serviceBatches.find(row => row.id === id) : null;
    if (id && !batch) fail('Batch not found.');
    if (batch) {
      if (input.version == null) fail('Version is required for editing.');
      if (Number(input.version) !== batch.version) fail('Conflict: batch changed. Reload first.');
    }
    const year = Number(input.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) fail('Batch year must be 2000-2100.');
    const title = str(input.title);
    if (!title) fail('Batch title is required.');
    const applicationIds = Array.isArray(input.applicationIds) ? input.applicationIds.map(str).filter(Boolean).slice(0, 500) : [];
    const awardType = serviceAwardType(input.awardType || (batch && batch.awardType));
    // Empty applicationIds allowed for Preparing draft; formal nodes enforce non-empty in serviceTransition
    // Validate all application IDs exist and share the same year (if any provided)
    for (const aid of applicationIds) {
      const app = state.serviceApplications.find(row => row.id === aid);
      if (!app) fail('Application ' + aid + ' not found.');
      if (Number(app.year) !== year) fail('Application ' + aid + ' has year ' + app.year + ', batch expects ' + year + '.');
      if (serviceAwardType(app.awardType) !== awardType) fail('A batch cannot mix Service Stripe & Star and Special Service Shield applications.');
    }
    // Same app cannot join multiple unfinished batches
    const finishedStatuses = ['Approved', 'Recorded', 'NeedsInfo'];
    for (const aid of applicationIds) {
      const otherBatch = state.serviceBatches.find(b =>
        b.id !== id && (b.applicationIds || []).includes(aid) && !finishedStatuses.includes(b.status)
      );
      if (otherBatch) fail('Application ' + aid + ' is already in unfinished batch「' + otherBatch.title + '」. Finish or remove it first.');
    }
    if (!batch) {
      batch = { id: 'SVCB-' + context.uuid(), version: 1, year, title, awardType, applicationIds, status: 'Preparing', remarks: '', attachments: [], ownerApproved: false, includeCoverLetter: input.includeCoverLetter !== false, coverLetter: copy(input.coverLetter || {}) };
      state.serviceBatches.push(batch);
    } else {
      if (batch.year !== year || batch.title !== title || JSON.stringify(batch.applicationIds) !== JSON.stringify(applicationIds)) batch.ownerApproved = false;
      batch.year = year;
      batch.title = title;
      batch.awardType = awardType;
      batch.applicationIds = applicationIds;
      if (input.includeCoverLetter !== undefined) batch.includeCoverLetter = input.includeCoverLetter !== false;
      if (input.coverLetter !== undefined) batch.coverLetter = copy(input.coverLetter || {});
      if (input.remarks !== undefined) batch.remarks = str(input.remarks).slice(0, 2000);
      // Save batch.checks (8 whitelist items, Y/N/blank)
      if (input.checks !== undefined) {
        const validKeys = ['covering', 'support', 'applicationForms', 'dutyBook', 'dutyDetails', 'typeHours', 'approvedSigned', 'totalHours'];
        const validVals = ['', 'Y', 'N'];
        const checks = {};
        for (const k of validKeys) {
          const v = str(input.checks && input.checks[k]).toUpperCase();
          checks[k] = validVals.includes(v) ? v : '';
        }
        if (JSON.stringify(checks) !== JSON.stringify(batch.checks || {})) {
          batch.ownerApproved = false; // content change invalidates approval
          batch.checks = checks;
        }
      }
      batch.version++;
    }
    // New batch: also accept checks
    if (!batch.checks && input.checks !== undefined) {
      const validKeys = ['covering', 'support', 'applicationForms', 'dutyBook', 'dutyDetails', 'typeHours', 'approvedSigned', 'totalHours'];
      const validVals = ['', 'Y', 'N'];
      const checks = {};
      for (const k of validKeys) {
        const v = str(input.checks && input.checks[k]).toUpperCase();
        checks[k] = validVals.includes(v) ? v : '';
      }
      batch.checks = checks;
    }
    return batch.id;
  }
  function serviceRequiredSignedKinds(year, awardType) {
    if (serviceAwardType(awardType) === 'SpecialServiceShield') return ['signedSSS'];
    const y = Number(year);
    if (y === 1 || y === 2) return ['signedStripe'];
    if (y === 3 || y === 5) return ['signedStar'];
    if (y === 4) return ['signedStripe', 'signedStar'];
    return [];
  }
  function serviceValidateSigned(app, forReady) {
    const kinds = (app.attachments || []).filter(a => a.active).map(a => a.kind);
    const needed = serviceRequiredSignedKinds(app.confirmedYear, app.awardType);
    for (const k of needed) {
      if (!kinds.includes(k)) fail('Year ' + app.confirmedYear + ' requires ' + k + ' attachment' + (forReady ? ' before approval' : ' before owner review') + '.');
    }
  }
  function serviceTransition(state, request, context) {
    const status = str(request.status);
    if (!SERVICE_STATUSES.includes(status)) fail('Invalid status: ' + status);
    const remarks = str(request.remarks || '').slice(0, 2000);
    // submittedAt server-side date validation
    if (request.submittedAt) {
      const d = str(request.submittedAt);
      if (!/^\d{4}-\d{2}-\d{2}/.test(d)) fail('submittedAt must be YYYY-MM-DD format.');
    }
    if (request.applicationId) {
      const app = (state.serviceApplications || []).find(row => row.id === str(request.applicationId));
      if (!app) fail('Application not found.');
      if (request.version == null) fail('Version is required.');
      if (Number(request.version) !== app.version) fail('Conflict: application changed. Reload first.');
      // Approved/Recorded locked from casual transitions (except explicit reopen path)
      if (['Approved', 'Recorded'].includes(app.status) && !['NeedsInfo'].includes(status)) {
        fail('Application is ' + app.status + '. Use reopen (NeedsInfo) before further changes.');
      }
      const allowed = SERVICE_TRANSITIONS[app.status] || [];
      if (!allowed.includes(status)) fail('Cannot change status from ' + app.status + ' to ' + status + '.');
      // Direct transition to Recorded is forbidden (must go through serviceAward)
      if (status === 'Recorded') fail('Use serviceAward to record the award; direct Recorded transition is not allowed.');
      // Signed forms required by year before AwaitingOwner
      if (status === 'AwaitingOwner') {
        serviceValidateSigned(app, false);
      }
      // Ready requires: memberId, confirmedYear, duty, signed forms, ownerApproved
      if (status === 'Ready') {
        if (!app.memberId) fail('Bind a member before marking ready.');
        if (serviceAwardType(app.awardType) === 'SpecialServiceShield') {
          if (!app.dutyConfirmed) fail('Confirm the Duty Record previous balance before marking ready.');
          if (app.confirmedTier == null) fail('The accumulated Duty hours do not reach an SSS tier.');
        } else if (app.confirmedYear == null) fail('Confirm the efficient year before marking ready.');
        const kinds = (app.attachments || []).filter(a => a.active).map(a => a.kind);
        if (!kinds.includes('duty')) fail('Duty records must be uploaded before marking ready.');
        serviceValidateSigned(app, true);
        app.ownerApproved = true;
      }
      // Submitted requires ownerApproved still true
      if (status === 'Submitted' && !app.ownerApproved) {
        fail('Documents changed. Mark ready again before submitting.');
      }
      app.status = status;
      if (remarks) app.remarks = remarks;
      if (request.submittedAt) app.submittedAt = str(request.submittedAt).slice(0, 30);
      app.version++;
      // Any app change invalidates parent batch approval
      (state.serviceBatches || []).forEach(b => {
        if ((b.applicationIds || []).includes(app.id)) b.ownerApproved = false;
      });
      return { type: 'application', id: app.id };
    }
    if (request.batchId) {
      const batch = (state.serviceBatches || []).find(row => row.id === str(request.batchId));
      if (!batch) fail('Batch not found.');
      if (request.version == null) fail('Version is required.');
      if (Number(request.version) !== batch.version) fail('Conflict: batch changed. Reload first.');
      if (['Approved', 'Recorded'].includes(batch.status) && !['NeedsInfo'].includes(status)) {
        fail('Batch is ' + batch.status + '. Use reopen (NeedsInfo) before further changes.');
      }
      const allowed = SERVICE_TRANSITIONS[batch.status] || [];
      if (!allowed.includes(status)) fail('Cannot change status from ' + batch.status + ' to ' + status + '.');
      if (status === 'Recorded') fail('Batch cannot go directly to Recorded.');
      // Collect child apps
      const childApps = (state.serviceApplications || []).filter(a => (batch.applicationIds || []).includes(a.id));
      // Batch-level attachment kinds (combinedDuty/signedStripe/signedStar)
      const batchKinds = (batch.attachments || []).filter(a => a.active).map(a => a.kind);
      if (status === 'Ready') {
        if (!childApps.length) fail('Batch must contain at least one application.');
        // Validate ALL children before setting any
        for (const a of childApps) {
          if (!a.memberId) fail('Application ' + a.id + ' has no member bound.');
          if (serviceAwardType(a.awardType) === 'SpecialServiceShield') {
            if (!a.dutyConfirmed) fail('Application ' + a.id + ' has no confirmed Duty previous balance.');
            if (a.confirmedTier == null) fail('Application ' + a.id + ' does not reach an SSS tier.');
          } else if (a.confirmedYear == null) fail('Application ' + a.id + ' has no confirmed year.');
          // Duty: app-level or batch-level combinedDuty
          const appKinds = (a.attachments || []).filter(x => x.active).map(x => x.kind);
          const hasDuty = appKinds.includes('duty') || batchKinds.includes('combinedDuty');
          if (!hasDuty) fail('Application ' + a.id + ' missing duty records (upload per-app or batch combinedDuty).');
          // Signed: app-level or batch-level combined signed forms
          const needed = serviceRequiredSignedKinds(a.confirmedYear, a.awardType);
          for (const k of needed) {
            const batchK = k === 'signedStripe' ? 'combinedSignedStripe' : k === 'signedStar' ? 'combinedSignedStar' : k === 'signedSSS' ? 'combinedSignedSSS' : '';
            const hasSigned = appKinds.includes(k) || (batchK && batchKinds.includes(batchK));
            if (!hasSigned) fail('Application ' + a.id + ' missing ' + k + ' (upload per-app or batch combined form).');
          }
        }
        // All valid: set batch AND all children to Ready + ownerApproved atomically
        batch.ownerApproved = true;
        batch.status = 'Ready';
        childApps.forEach(a => {
          a.ownerApproved = true;
          a.status = 'Ready';
          a.version++;
        });
      } else if (status === 'Submitted') {
        if (!batch.ownerApproved) fail('Batch documents changed. Mark ready again before submitting.');
        // Verify all children still valid and approved
        for (const a of childApps) {
          if (!a.ownerApproved) fail('Application ' + a.id + ' documents changed. Mark ready again before submitting.');
          if (!['Ready', 'Preparing'].includes(a.status) && a.status !== 'Submitted') {
            // Child must be Ready (from batch approval) to submit
          }
        }
        batch.status = 'Submitted';
        childApps.forEach(a => {
          if (['Ready', 'Preparing'].includes(a.status)) {
            a.status = 'Submitted';
            if (request.submittedAt) a.submittedAt = str(request.submittedAt).slice(0, 30);
            a.version++;
          }
        });
      } else if (status === 'Approved') {
        batch.status = 'Approved';
        childApps.forEach(a => {
          if (['Submitted', 'Ready'].includes(a.status)) {
            a.status = 'Approved';
            a.version++;
          }
        });
      } else if (status === 'NeedsInfo') {
        batch.ownerApproved = false;
        batch.status = 'NeedsInfo';
        childApps.forEach(a => {
          if (!['Recorded', 'Approved'].includes(a.status)) {
            a.ownerApproved = false;
            a.status = 'NeedsInfo';
            a.version++;
          }
        });
      } else {
        batch.status = status;
      }
      if (remarks) batch.remarks = remarks;
      if (request.submittedAt) batch.submittedAt = str(request.submittedAt).slice(0, 30);
      batch.version++;
      return { type: 'batch', id: batch.id, childCount: childApps.length };
    }
    fail('Application or batch ID is required.');
  }
  function serviceUploadMeta(state, request, context) {
    const kind = str(request.kind);
    const validKinds = ['duty', 'signedStripe', 'signedStar', 'signedSSS', 'covering', 'support', 'reply', 'combinedDuty', 'combinedSignedStripe', 'combinedSignedStar', 'combinedSignedSSS'];
    if (!validKinds.includes(kind)) fail('Invalid attachment kind: ' + kind);
    // Combined kinds only allowed on batch
    if (kind.startsWith('combined') && !request.batchId) fail('Combined forms can only be uploaded to a batch.');
    if (!kind.startsWith('combined') && request.batchId && !['covering', 'support', 'reply'].includes(kind)) {
      fail('Per-application forms (duty/signed) must be uploaded to individual applications, not batch. Use a combined batch attachment instead.');
    }
    const fileName = str(request.fileName).slice(0, 200);
    const mime = str(request.mime).slice(0, 100);
    if (!fileName) fail('File name is required.');
    const attachment = { id: 'SVCA-' + context.uuid(), kind, fileName, mime, bytes: Number(request.bytes) || 0, uploadedBy: str(context.actor), uploadedAt: context.now, active: true };
    if (request.applicationId) {
      const app = (state.serviceApplications || []).find(row => row.id === str(request.applicationId));
      if (!app) fail('Application not found.');
      if (['Approved', 'Recorded'].includes(app.status)) fail('Application is ' + app.status + '. Reopen before adding attachments.');
      app.attachments = Array.isArray(app.attachments) ? app.attachments : [];
      app.attachments.push(attachment);
      // 'reply' is not a content change to original documents — do NOT demote Submitted
      if (kind !== 'reply' && ['Ready', 'Submitted'].includes(app.status)) {
        app.ownerApproved = false;
        app.status = 'Preparing';
      }
      app.version++;
      // App change invalidates parent batch approval
      (state.serviceBatches || []).forEach(b => {
        if ((b.applicationIds || []).includes(app.id)) b.ownerApproved = false;
      });
      return { type: 'application', id: app.id, attachment };
    }
    if (request.batchId) {
      const batch = (state.serviceBatches || []).find(row => row.id === str(request.batchId));
      if (!batch) fail('Batch not found.');
      if (['Approved', 'Recorded'].includes(batch.status)) fail('Batch is ' + batch.status + '. Reopen before adding attachments.');
      batch.attachments = Array.isArray(batch.attachments) ? batch.attachments : [];
      batch.attachments.push(attachment);
      if (kind !== 'reply' && ['Ready', 'Submitted'].includes(batch.status)) {
        batch.ownerApproved = false;
        batch.status = 'Preparing';
      }
      batch.version++;
      return { type: 'batch', id: batch.id, attachment };
    }
    fail('Application or batch ID is required.');
  }
  function serviceRemoveAttachment(state, request) {
    const app = (state.serviceApplications || []).find(row => row.id === request.applicationId);
    if (!app) fail('Application not found.');
    if (Number(request.version) !== app.version) fail('Conflict: application changed. Reload first.');
    const locked = ['Submitted', 'Approved', 'Recorded'];
    const batches = (state.serviceBatches || []).filter(batch => (batch.applicationIds || []).includes(app.id));
    if (locked.includes(app.status) || batches.some(batch => locked.includes(batch.status))) fail('Submitted application attachments are locked.');
    const index = (app.attachments || []).findIndex(att => att.id === request.attachmentId);
    if (index < 0) fail('Attachment not found.');
    const [removed] = app.attachments.splice(index, 1);
    if (removed.active !== false) {
      if (app.status === 'Ready') app.status = 'Preparing';
      app.ownerApproved = false;
      batches.forEach(batch => {
        if (batch.status === 'Ready') batch.status = 'Preparing';
        batch.ownerApproved = false;
        batch.version++;
      });
    }
    app.version++;
  }
  function serviceAward(state, request, context) {
    const app = (state.serviceApplications || []).find(row => row.id === str(request.applicationId));
    if (!app) fail('Application not found.');
    if (request.version == null) fail('Version is required.');
    if (Number(request.version) !== app.version) fail('Conflict: application changed. Reload first.');
    if (app.status !== 'Approved') fail('Application must be Approved before recording the award.');
    if (!app.ownerApproved) fail('Preparation confirmation missing. Mark ready before recording.');
    if (!app.memberId) fail('Bind a member before recording the award.');
    const member = (state.Members || []).find(row => row.id === app.memberId);
    if (!member) fail('Linked member not found.');
    const date = str(request.date);
    const certificate = str(request.certificate).slice(0, 100);
    if (!date) fail('Award date is required.');
    if (app.awardDate) fail('Award already recorded for this application.');
    const isSSS = serviceAwardType(app.awardType) === 'SpecialServiceShield';
    const cy = Number(app.confirmedYear);
    const tier = Number(app.confirmedTier);
    if (isSSS && !SSS_TIERS.includes(tier)) fail('Confirmed SSS tier is required before recording.');
    if (!isSSS && ![1, 2, 3, 4, 5].includes(cy)) fail('Confirmed year must be 1-5 before recording.');
    const catalogCode = isSSS ? 'SSS_' + tier : 'SERVICE_YEAR_' + cy;
    const catalogEntry = (state.Catalog || []).find(row => row.kind === 'Award' && !row.archived && row.code === catalogCode);
    if (!catalogEntry) fail('Catalog entry ' + catalogCode + ' not found. Run System Setup first.');
    const existing = (state.Awards || []).find(row => row.memberId === app.memberId && row.catalogId === catalogEntry.id);
    if (existing) fail('This member already has the same service award' + (existing.archived ? ' (archived records still count as issued).' : '.'));
    const award = {
      id: 'AWD-' + context.uuid(),
      version: 1,
      memberId: app.memberId,
      catalogId: catalogEntry.id,
      category: catalogEntry.category,
      name: catalogEntry.name,
      level: catalogEntry.level,
      date,
      certificate,
      notes: 'Service application ' + app.id,
      archived: false
    };
    state.Awards = state.Awards || [];
    state.Awards.push(award);
    app.awardDate = date;
    app.awardCertificate = certificate;
    app.awardId = award.id;
    app.status = 'Recorded';
    app.version++;
    return { applicationId: app.id, awardId: award.id };
  }
  function serviceSummary(state) {
    const apps = state.serviceApplications || [];
    const batches = state.serviceBatches || [];
    const unreadCount = apps.filter(a => ['PendingSecretary', 'NeedsInfo'].includes(a.status)).length;
    const ownerReviewCount = apps.filter(a => a.status === 'Ready' && a.ownerApproved).length + batches.filter(b => b.status === 'Ready' && b.ownerApproved).length;
    const lastMod = apps.reduce((m, a) => Math.max(m, Date.parse(a.createdAt) || 0), 0) + apps.length * 1000 + batches.length * 100;
    return { unreadCount, ownerReviewCount, changeKey: String(lastMod) };
  }
  function serviceReferenceHighWater(state) {
    const counters = {};
    for (const [year, sequence] of Object.entries(state.serviceReferenceCounters || {})) {
      if (/^\d{4}$/.test(year) && Number.isSafeInteger(sequence) && sequence > 0) counters[year] = sequence;
    }
    for (const app of state.serviceApplications || []) {
      const match = /^(\d{4})-G(\d+)$/i.exec(str(app.reference));
      if (match && Number.isSafeInteger(Number(match[2]))) counters[match[1]] = Math.max(counters[match[1]] || 0, Number(match[2]));
    }
    return counters;
  }
  function servicePreserveReferenceCounters(restored, current) {
    const counters = serviceReferenceHighWater(restored);
    for (const [year, sequence] of Object.entries(serviceReferenceHighWater(current))) {
      counters[year] = Math.max(counters[year] || 0, sequence);
    }
    restored.serviceReferenceCounters = counters;
  }
  function serviceGenerateReference(state, year) {
    const y = Number(year);
    if (!Number.isInteger(y) || y < 2000 || y > 2100) fail('Year must be 2000-2100.');
    const counters = serviceReferenceHighWater(state);
    const sequence = (counters[y] || 0) + 1;
    if (!Number.isSafeInteger(sequence)) fail('Reference sequence exceeds the supported range.');
    counters[y] = sequence;
    state.serviceReferenceCounters = counters;
    return y + '-G' + String(sequence).padStart(3, '0');
  }
  // --- Generated document attachment (atomic dual upload) ---
  function serviceAttachGenerated(state, request, context) {
    const app = (state.serviceApplications || []).find(row => row.id === str(request.applicationId));
    if (!app) fail('Application not found.');
    if (request.version == null) fail('Version is required.');
    // Idempotency: requestKey = applicationId + input version + signingDate
    // Check BEFORE version conflict — same input already processed is a success no-op
    const signingDate = str(request.signingDate);
    const requestKey = str(request.applicationId) + ':' + str(request.version) + ':' + signingDate;
    const existingGenerated = (app.attachments || []).filter(a => a.generated && a.active && a.requestKey === requestKey);
    if (existingGenerated.length) return app.id; // idempotent: already done
    if (Number(request.version) !== app.version) fail('Conflict: application changed. Reload first.');
    // Status gate: pre-submit states + Ready (for replacement) can generate; Submitted/Approved/Recorded rejected
    if (!['PendingSecretary', 'Preparing', 'NeedsInfo', 'AwaitingSignature', 'AwaitingOwner', 'Ready'].includes(app.status)) {
      fail('Cannot attach generated documents to application in status ' + app.status + '. Only pre-submit and Ready states allowed.');
    }
    if (serviceAwardType(app.awardType) === 'SpecialServiceShield') {
      if (!app.dutyConfirmed || app.confirmedTier == null) fail('Confirm the Duty Record and SSS tier before attaching generated documents.');
    } else if (app.confirmedYear == null) fail('Confirm the efficient year before attaching generated documents.');
    const files = request.files;
    if (!Array.isArray(files) || !files.length) fail('Files array is required.');
    const validKinds = ['signedStripe', 'signedStar', 'signedSSS'];
    const provided = [];
    for (const f of files) {
      const kind = str(f.kind);
      if (!validKinds.includes(kind)) fail('Invalid generated file kind: ' + f.kind + '.');
      if (provided.includes(kind)) fail('Duplicate generated file kind: ' + kind + '. Each kind at most once.');
      provided.push(kind);
      if (!str(f.fileName)) fail('File name is required for generated documents.');
    }
    // Must have exactly the needed kinds (no extra, no duplicate)
    const needed = serviceRequiredSignedKinds(app.confirmedYear, app.awardType);
    for (const k of needed) {
      if (!provided.includes(k)) fail('Generated documents must include ' + k + '.');
    }
    for (const k of provided) {
      if (!needed.includes(k)) fail('Unexpected generated file kind: ' + k + '. Required: ' + needed.join(', ') + '.');
    }
    // Real calendar date validation (signingDate already extracted above)
    if (!signingDate) fail('Signing date is required.');
    const dateMatch = signingDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!dateMatch) fail('Signing date must be YYYY-MM-DD format.');
    const yearNum = parseInt(dateMatch[1], 10);
    const monthNum = parseInt(dateMatch[2], 10);
    const dayNum = parseInt(dateMatch[3], 10);
    const testDate = new Date(yearNum, monthNum - 1, dayNum);
    if (testDate.getFullYear() !== yearNum || testDate.getMonth() !== monthNum - 1 || testDate.getDate() !== dayNum) {
      fail('Signing date ' + signingDate + ' is not a valid calendar date.');
    }
    // Deactivate old generated files (manual uploads remain active)
    app.attachments = (app.attachments || []).map(a => {
      if (a.generated && a.active) return Object.assign({}, a, { active: false });
      return a;
    });
    // Add new generated files
    for (const f of files) {
      app.attachments.push({
        id: 'SVCA-' + context.uuid(),
        kind: str(f.kind),
        fileName: str(f.fileName).slice(0, 200),
        mime: 'application/pdf',
        bytes: Number(f.bytes) || 0,
        uploadedBy: str(context.actor),
        uploadedAt: context.now,
        signingDate: signingDate,
        requestKey: requestKey,
        generated: true,
        active: true
      });
    }
    app.version++;
    // Replacement invalidates Ready/Submitted and parent batch approval
    if (['Ready', 'Submitted'].includes(app.status)) {
      app.ownerApproved = false;
      app.status = 'Preparing';
    }
    (state.serviceBatches || []).forEach(b => {
      if ((b.applicationIds || []).includes(app.id)) b.ownerApproved = false;
    });
    return app.id;
  }
  // --- Duty In Charge / Duty Record ledger (per-occurrence duty + Previous balance) ---
  const dutyYear = value => {
    const year = Number(value);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) fail('Report year must be between 2000 and 2100.');
    return year;
  };
  function dutyWorkspaceProjection(state) {
    return {
      revision: state.revision,
      members: state.Members.map(row => ({ id: row.id, name: row.name, sjamId: row.sjamId })),
      activities: state.Activities.map(row => ({ id: row.id, name: row.name, date: row.date })),
      records: copy(state.DutyRecords),
      previous: copy(state.DutyPrevious),
      // Annual Duty hours typed by the Secretary (old system). Read-only hint so the
      // Duty In Charge can carry them into Previous instead of entering 0 by mistake.
      legacy: state.Duty.filter(row => row.hours !== null && Number.isFinite(row.hours)).map(row => ({ memberId: row.memberId, year: row.year, hours: row.hours })),
      proofs: state.DutyProofs.map(row => ({ id: row.id, version: row.version, activityId: row.activityId, fileName: row.fileName, mime: row.mime, bytes: row.bytes, uploadedBy: row.uploadedBy, uploadedAt: row.uploadedAt }))
    };
  }
  function dutyReportBundle(state, request) {
    const year = dutyYear(request.year);
    const member = state.Members.find(row => row.id === str(request.memberId));
    if (!member) fail('Unknown member. Reload current data.');
    const previousEntries = state.DutyPrevious.filter(row => row.memberId === member.id && row.year === year)
      .map(row => ({ id: row.id, version: row.version, hours: row.hours, note: row.note }));
    const previousTotal = previousEntries.reduce((sum, row) => sum + (Number.isFinite(row.hours) ? row.hours : 0), 0);
    const lines = state.DutyRecords.filter(row => row.memberId === member.id && row.year === year)
      .slice().sort((first, second) => first.date < second.date ? -1 : first.date > second.date ? 1 : 0)
      .map(row => {
        const activity = state.Activities.find(item => item.id === row.activityId);
        return { id: row.id, version: row.version, date: row.date, activityId: row.activityId, activityName: activity ? activity.name : '', hours: row.hours, note: row.note };
      });
    const subtotal = lines.reduce((sum, row) => sum + (Number.isFinite(row.hours) ? row.hours : 0), 0);
    return { member: { id: member.id, name: member.name, sjamId: member.sjamId }, year, previousEntries, previousTotal, confirmed: previousEntries.length > 0, lines, subtotal, cumulative: previousTotal + subtotal };
  }
  // One commit must stay well under the Firestore store's 450-write atomic limit:
  // each row can add a DutyRecord plus a new Activity, plus the manifest write.
  const DUTY_IMPORT_BATCH_ROWS = 150;
  function dutyImportRows(original, request, context) {
    const state = copy(original);
    const errors = [];
    const changes = [];
    const skipped = [];
    const skipExisting = request.skipExisting === true;
    const mode = str(request.mode);
    if (mode !== 'records' && mode !== 'previous') fail('Import mode must be records or previous.');
    const rows = Array.isArray(request.rows) ? request.rows : [];
    const seen = new Set();
    rows.forEach((input, index) => {
      const rowNo = input.__excelRow || index + 2;
      try {
        const memberId = str(input.memberId);
        if (!memberId || !state.Members.some(row => row.id === memberId)) fail('Unknown member "' + memberId + '". Resolve the student before importing.');
        if (mode === 'records') {
          const date = str(input.date);
          if (!dateValid(date)) fail('Invalid date "' + date + '". Use a valid YYYY-MM-DD date.');
          let activityId = str(input.activityId);
          const activityName = str(input.activityName);
          if (!activityId && activityName) {
            if (activityName.length > 200) fail('Activity name must be at most 200 characters.');
            const matches = state.Activities.filter(row => !row.archived && row.date === date && row.name.toLowerCase() === activityName.toLowerCase());
            if (matches.length > 1) fail('Multiple activities have this name and date.');
            activityId = (matches[0] || upsert(state, 'Activities', { name: activityName, date, tags: ['Other'] }, context.uuid)).id;
          }
          if (!activityId || !state.Activities.some(row => row.id === activityId)) fail('Enter a valid activity name.');
          const hours = str(input.hours) === '' ? NaN : Number(input.hours);
          if (!Number.isFinite(hours) || hours <= 0 || hours > 24) fail('Duty record hours must be above 0 and at most 24 per date.');
          const note = str(input.note);
          if (note.length > 200) fail('Note must be at most 200 characters.');
          const key = memberId + ':' + activityId + ':' + date;
          if (seen.has(key)) fail('重复 Duplicate row: this member, activity and date already appear earlier in this file (' + key + ').');
          const saved = state.DutyRecords.find(row => row.memberId === memberId && row.activityId === activityId && row.date === date);
          if (saved && skipExisting && saved.hours === hours && str(saved.note) === note) {
            // Resume after a partial batch import: an identical saved row is skipped, never re-added.
            seen.add(key);
            skipped.push({ row: rowNo, id: saved.id });
            return;
          }
          if (saved) fail('重复 Duplicate: this member already has a saved duty record for the same activity and date (' + key + ').');
          seen.add(key);
          const row = upsert(state, 'DutyRecords', { memberId, activityId, date, year: yearOf(date), hours, note }, context.uuid);
          changes.push({ row: rowNo, id: row.id, change: 'Add' });
        } else {
          const year = Number(input.year);
          if (!Number.isInteger(year) || year < 2000 || year > 2100) fail('Invalid year "' + str(input.year) + '". Report year must be between 2000 and 2100.');
          const hours = str(input.hours) === '' ? NaN : Number(input.hours);
          if (!Number.isFinite(hours)) fail('Blank or non-numeric hours. Use 0 for a confirmed zero balance.');
          if (hours < 0 || hours > 99999) fail('Previous hours must be between 0 and 99999.');
          const note = str(input.note);
          const key = memberId + ':' + year + ':' + hours + ':' + note;
          if (seen.has(key)) fail('重复 Duplicate row: the same previous-balance entry already appears earlier in this file.');
          const saved = state.DutyPrevious.find(row => row.memberId === memberId && row.year === year && row.hours === hours && row.note === note);
          if (saved && skipExisting) {
            seen.add(key);
            skipped.push({ row: rowNo, id: saved.id });
            return;
          }
          if (saved) fail('重复 Duplicate: this member already has a saved previous-balance entry with the same year, hours and note.');
          seen.add(key);
          const row = upsert(state, 'DutyPrevious', { memberId, year, hours, note }, context.uuid);
          changes.push({ row: rowNo, id: row.id, change: 'Add' });
        }
      } catch (error) { errors.push({ row: rowNo, message: error.message }); }
    });
    if (!errors.length) {
      try { validateState(state); } catch (error) {
        const change = changes.find(row => row.id === error.recordId);
        errors.push({ row: change ? change.row : null, message: error.message });
      }
    }
    if (!errors.length && changes.length) finish(state, context.actor, 'Duty import: ' + changes.length + ' changes', context.now);
    return { state: errors.length ? null : state, changes, errors, skipped, revision: original.revision };
  }
  function dutyRecordSave(original, request, context) {
    const state = copy(original);
    const id = str(request.id);
    const memberId = str(request.memberId);
    const activityId = str(request.activityId);
    const date = str(request.date);
    if (!dateValid(date)) fail('Use a valid YYYY-MM-DD date.');
    const note = str(request.note);
    if (note.length > 200) fail('Note must be at most 200 characters.');
    const clash = state.DutyRecords.find(row => row.id !== id && row.memberId === memberId && row.activityId === activityId && row.date === date);
    if (clash) fail('重复 Duplicate duty occurrence: this member already has a record for the same activity and date (' + clash.id + ').');
    const row = upsert(state, 'DutyRecords', { id, version: request.version, memberId, activityId, date, year: yearOf(date), hours: request.hours, note }, context.uuid);
    finish(state, context.actor, 'Save duty record: ' + row.id, context.now);
    return { state, row };
  }
  function dutyRecordRemove(original, request, context) {
    const state = copy(original);
    const id = str(request.id);
    const index = state.DutyRecords.findIndex(row => row.id === id);
    if (index < 0) fail('Record not found. Reload current data.');
    if (Number(request.version) !== state.DutyRecords[index].version) fail('Conflict: this record changed. Reload current data before saving.');
    state.DutyRecords.splice(index, 1);
    finish(state, context.actor, 'Remove duty record: ' + id, context.now);
    return { state, id };
  }
  function dutyPreviousSave(original, request, context) {
    const state = copy(original);
    const id = str(request.id);
    const memberId = str(request.memberId);
    const year = dutyYear(request.year);
    const hours = str(request.hours) === '' ? null : Number(request.hours);
    const note = str(request.note);
    const clash = state.DutyPrevious.find(row => row.id !== id && row.memberId === memberId && row.year === year && row.hours === hours && row.note === note);
    if (clash) fail('重复 Duplicate previous entry: this member already has the same year, hours and note (' + clash.id + ').');
    const row = upsert(state, 'DutyPrevious', { id, version: request.version, memberId, year, hours, note }, context.uuid);
    finish(state, context.actor, 'Save previous balance: ' + row.id, context.now);
    return { state, row };
  }
  function dutyPreviousRemove(original, request, context) {
    const state = copy(original);
    const id = str(request.id);
    const index = state.DutyPrevious.findIndex(row => row.id === id);
    if (index < 0) fail('Record not found. Reload current data.');
    if (Number(request.version) !== state.DutyPrevious[index].version) fail('Conflict: this record changed. Reload current data before saving.');
    state.DutyPrevious.splice(index, 1);
    finish(state, context.actor, 'Remove previous balance: ' + id, context.now);
    return { state, id };
  }
  function dutyProofSave(original, request, context) {
    const state = copy(original);
    const activityId = str(request.activityId);
    if (!activityId || !state.Activities.some(row => row.id === activityId)) fail('Unknown activity "' + activityId + '". Duty proof needs an activity.');
    const fileName = str(request.fileName);
    if (!fileName) fail('Duty proof needs a file name.');
    const existing = state.DutyProofs.find(row => row.activityId === activityId);
    const proof = upsert(state, 'DutyProofs', {
      id: existing ? existing.id : '',
      version: existing ? existing.version : 0,
      activityId,
      fileName,
      mime: str(request.mime),
      bytes: request.bytes,
      uploadedBy: str(context.actor),
      uploadedAt: context.now
    }, context.uuid);
    finish(state, context.actor, 'Save duty proof: ' + proof.id, context.now);
    return { state, proof };
  }

  // ---------- Cadet NCO Promotion Applications (Owner tool, Owner-only data) ----------
  // Saved form data of the Cadet Leader Application tool. The PDFs are rebuilt
  // from this data in the browser, so no files are stored.
  const PROMO_APP_RANKS = ['Cadet Leader', 'Cadet Sergeant'];
  function promoText(value, max) { return str(value).replace(/\r\n?/g, '\n').slice(0, max || 200); }
  function promoAppClean(input) {
    if (!input || typeof input !== 'object') fail('Application data is required.');
    const date = str(input.date);
    if (!dateValid(date)) fail('Application date must be YYYY-MM-DD.');
    const list = Array.isArray(input.applicants) ? input.applicants : [];
    if (!list.length || list.length > 2) fail('An application holds 1 or 2 applicants.');
    const ranks = new Set();
    const applicants = list.map(a => {
      a = a || {};
      const recommendFor = str(a.recommendFor);
      if (!PROMO_APP_RANKS.includes(recommendFor)) fail('Recommend For must be Cadet Leader or Cadet Sergeant.');
      if (ranks.has(recommendFor)) fail('Only 1 applicant can be recommended for ' + recommendFor + '.');
      ranks.add(recommendFor);
      const row = { recommendFor };
      ['memberId', 'name', 'ic', 'sjamId', 'gender', 'currentRank', 'position', 'joinDate', 'phone', 'email', 'dutyHours', 'sss', 'certNo'].forEach(key => { row[key] = promoText(a[key], 120); });
      row.certTouched = a.certTouched === true;
      row.contributions = promoText(a.contributions, 3000);
      if (!row.name.trim()) fail('Each applicant needs a name.');
      return row;
    });
    const item = (row, withLabel) => {
      row = row || {};
      const out = { answer: ['YES', 'NO'].includes(str(row.answer)) ? str(row.answer) : '', comment: promoText(row.comment, 120) };
      if (withLabel) out.label = promoText(row.label, 120);
      return out;
    };
    return {
      date,
      applicants,
      checklist: (Array.isArray(input.checklist) ? input.checklist : []).slice(0, 5).map(row => item(row, false)),
      extraItems: (Array.isArray(input.extraItems) ? input.extraItems : []).slice(0, 2).map(row => item(row, true))
    };
  }
  function promoAppSave(state, request, context) {
    const input = request && request.application;
    const clean = promoAppClean(input);
    state.promoApplications = Array.isArray(state.promoApplications) ? state.promoApplications : [];
    const id = str(input.id);
    let row;
    if (id) {
      row = state.promoApplications.find(item => item.id === id);
      if (!row || row.archived) fail('Application not found. Reload first.');
      if (Number(input.version) !== row.version) fail('Conflict: this application changed. Reload first.');
      Object.assign(row, clean, { version: row.version + 1, updatedBy: str(context.actor), updatedAt: context.now });
    } else {
      row = Object.assign({ id: 'PROMO-' + context.uuid(), version: 1 }, clean, { archived: false, createdBy: str(context.actor), createdAt: context.now, updatedBy: str(context.actor), updatedAt: context.now });
      state.promoApplications.push(row);
    }
    finish(state, context.actor, 'Save promotion application: ' + row.id, context.now);
    return row;
  }
  // Delete = hide (archived). The record stays in backups.
  function promoAppRemove(state, request, context) {
    const row = (state.promoApplications || []).find(item => item.id === str(request && request.id));
    if (!row || row.archived) fail('Application not found. Reload first.');
    if (Number(request.version) !== row.version) fail('Conflict: this application changed. Reload first.');
    Object.assign(row, { archived: true, version: row.version + 1, updatedBy: str(context.actor), updatedAt: context.now });
    finish(state, context.actor, 'Delete promotion application: ' + row.id, context.now);
    return row;
  }

  // ---------- Letter Head (Admin tool, one record per year) ----------
  // President + Divisional Officer in the header, committee posts in the left column.
  // Contacts are private: never published. Submit freezes a copy as the year's official version.
  const LETTERHEAD_MAX_POSITIONS = 40;
  const LETTERHEAD_MAX_PEOPLE = 6;
  function letterheadContent(input) {
    if (!input || typeof input !== 'object') fail('Letter Head data is required.');
    const text = (value, max) => str(value).replace(/\s+/g, ' ').trim().slice(0, max);
    const head = row => ({ title: text(row && row.title, 80), name: text(row && row.name, 80) });
    const positions = (Array.isArray(input.positions) ? input.positions : []).map(pos => {
      pos = pos || {};
      const people = (Array.isArray(pos.people) ? pos.people : []).map(p => ({ name: text(p && p.name, 80), email: text(p && p.email, 120), phone: text(p && p.phone, 60) }))
        .filter(p => p.name || p.email || p.phone);
      if (people.length > LETTERHEAD_MAX_PEOPLE) fail('A committee post can hold up to ' + LETTERHEAD_MAX_PEOPLE + ' people.');
      return { title: text(pos.title, 120), people };
    }).filter(pos => pos.title || pos.people.length);
    if (positions.length > LETTERHEAD_MAX_POSITIONS) fail('The Letter Head can hold up to ' + LETTERHEAD_MAX_POSITIONS + ' committee posts.');
    positions.forEach(pos => { if (!pos.title) fail('Each committee post needs a title.'); });
    return { president: head(input.president), officer: head(input.officer), positions };
  }
  function letterheadSave(state, request, context) {
    const input = request && request.letterhead;
    const year = Number(input && input.year);
    if (!Number.isInteger(year) || year < 2020 || year > 2100) fail('Letter Head year must be between 2020 and 2100.');
    const content = letterheadContent(input);
    const submit = request.submit === true;
    if (submit && !content.positions.length) fail('Add at least one committee post before submitting.');
    state.letterheads = Array.isArray(state.letterheads) ? state.letterheads : [];
    let row = state.letterheads.find(item => item.year === year);
    if (row) {
      if (Number(input.version) !== row.version) fail('Conflict: this Letter Head changed. Reload first.');
      Object.assign(row, content, { version: row.version + 1, updatedBy: str(context.actor), updatedAt: context.now });
    } else {
      if (input.version != null && input.version !== '' && Number(input.version) !== 0) fail('Conflict: this Letter Head changed. Reload first.');
      row = Object.assign({ id: 'LH-' + year, year, version: 1 }, content, { submitted: null, createdBy: str(context.actor), createdAt: context.now, updatedBy: str(context.actor), updatedAt: context.now });
      state.letterheads.push(row);
    }
    if (submit) row.submitted = Object.assign(copy(content), { at: context.now, by: str(context.actor) });
    finish(state, context.actor, (submit ? 'Submit' : 'Save') + ' Letter Head ' + year, context.now);
    return row;
  }
  // Same content as the submitted copy? (false = there are changes not submitted yet)
  function letterheadInSync(row) {
    if (!row || !row.submitted) return false;
    const pick = item => JSON.stringify({ president: item.president, officer: item.officer, positions: item.positions });
    return pick(row) === pick(row.submitted);
  }
  // Official Letter Head for letters: the newest submitted year, never later than `year` when given.
  function latestLetterhead(state, year) {
    const rows = (state.letterheads || []).filter(row => row && row.submitted && (!year || row.year <= year)).sort((a, b) => b.year - a.year);
    return rows.length ? Object.assign({ year: rows[0].year }, copy(rows[0].submitted)) : null;
  }
  // Home reminder: the year's Letter Head has never been submitted.
  function letterheadDue(state, year) {
    const row = (state.letterheads || []).find(item => item && item.year === year);
    return !(row && row.submitted);
  }

  // ---------- Annual Finance (Treasurer, Owner 2026-12-20) ----------
  // The year's Income & Expense account = every Approved activity finance book of that
  // year (added automatically) + lines the Treasurer adds herself (free text; may be
  // tagged to an activity, then it joins that activity's line) + the division asset list.
  const ANNUAL_KINDS = ['Income', 'Expense'];
  const cents = value => Math.round((Number(value) || 0) * 100);
  function finBookYear(state, book) {
    const pkg = book.packageId ? (state.DocPackages || []).find(row => row.id === book.packageId) : null;
    const fromPkg = pkg ? Number(pkg.year) : NaN;
    if (Number.isInteger(fromPkg) && fromPkg > 0) return fromPkg;
    const dates = [...(state.FinIncomes || []), ...(state.FinExpenses || [])].filter(row => row.bookId === book.id && dateValid(str(row.date))).map(row => row.date).sort();
    if (dates.length) return yearOf(dates[0]);
    const stamp = yearOf(book.reviewedAt || book.forwardedAt || book.submittedAt);
    return Number.isInteger(stamp) && stamp > 0 ? stamp : NaN;
  }
  function finBookTotals(state, bookId) {
    const sum = rows => rows.filter(row => row.bookId === bookId).reduce((total, row) => total + cents(row.amount), 0) / 100;
    return { income: sum(state.FinIncomes || []), expense: sum(state.FinExpenses || []) };
  }
  // Notes (Owner 2026-12-28): a list of money movements behind a statement line, e.g. a
  // competition fund received, claimed and returned. Shown under the account for the
  // record only: never added to Income / Expenditure, or the money counts twice.
  function annualNotesOf(state, year) {
    return (state.annualNotes || []).filter(note => Number(note.year) === year)
      .slice().sort((a, b) => str(a.createdAt).localeCompare(str(b.createdAt)))
      .map((note, index) => {
        let balance = 0, totalIn = 0, totalOut = 0;
        const rows = (note.rows || []).map(row => {
          const amount = cents(row.amount);
          if (row.kind === 'In') { balance += amount; totalIn += amount; } else { balance -= amount; totalOut += amount; }
          return Object.assign({}, row, { balance: balance / 100 });
        });
        return Object.assign({}, note, { no: index + 1, refs: (note.refs || []).slice(), rows, totalIn: totalIn / 100, totalOut: totalOut / 100, balance: balance / 100 });
      });
  }
  function annualFinanceStatement(state, year) {
    year = Number(year);
    const books = (state.FinBooks || []).filter(book => !book.archived);
    const approved = books.filter(book => book.status === 'Approved' && finBookYear(state, book) === year).map(book => Object.assign({ bookId: book.id, activityName: str(book.activityName) || 'Activity', reviewedAt: book.reviewedAt || '' }, finBookTotals(state, book.id)));
    const waiting = books.filter(book => book.status === 'Submitted').map(book => Object.assign({ bookId: book.id, activityName: str(book.activityName) || 'Activity', year: finBookYear(state, book) }, finBookTotals(state, book.id)));
    const entries = (state.annualFinance || []).filter(row => Number(row.year) === year).slice().sort((a, b) => str(a.date || a.createdAt).localeCompare(str(b.date || b.createdAt)));
    const bookName = id => { const book = (state.FinBooks || []).find(row => row.id === id); return book ? (str(book.activityName) || 'Activity') : ''; };
    const lines = { Income: [], Expense: [] };
    const byBook = { Income: new Map(), Expense: new Map() };
    approved.forEach(book => ANNUAL_KINDS.forEach(kind => {
      const amount = kind === 'Income' ? book.income : book.expense;
      if (!(amount > 0)) return;
      const line = { label: book.activityName, amount: cents(amount), bookId: book.bookId, fromBook: true, entryIds: [] };
      lines[kind].push(line); byBook[kind].set(book.bookId, line);
    }));
    entries.forEach(entry => {
      const kind = entry.kind;
      if (!lines[kind]) return;
      if (entry.bookId && byBook[kind].has(entry.bookId)) {
        const line = byBook[kind].get(entry.bookId);
        line.amount += cents(entry.amount); line.entryIds.push(entry.id);
        return;
      }
      const label = entry.bookId && bookName(entry.bookId) ? bookName(entry.bookId) : str(entry.description);
      const line = { label, amount: cents(entry.amount), bookId: entry.bookId || '', fromBook: false, entryIds: [entry.id] };
      lines[kind].push(line);
      if (entry.bookId) byBook[kind].set(entry.bookId, line);
    });
    const notes = annualNotesOf(state, year);
    // `name` = the line itself; `label` = what is printed, e.g. "State Competition (Note 1)".
    const finishLines = (list, kind) => list.map(line => {
      const ids = [line.bookId, ...line.entryIds].filter(Boolean).map(id => kind + ':' + id);
      const numbers = notes.filter(note => note.refs.some(ref => ids.includes(ref))).map(note => note.no);
      return Object.assign({}, line, { amount: line.amount / 100, name: line.label, ref: ids[0], label: line.label + (numbers.length ? ' (Note ' + numbers.join(', ') + ')' : '') });
    });
    const total = list => list.reduce((sum, line) => sum + line.amount, 0);
    const income = total(lines.Income), expense = total(lines.Expense);
    const assets = (state.divisionAssets || []).filter(row => !row.yearAcquired || Number(row.yearAcquired) <= year).slice().sort((a, b) => (Number(a.yearAcquired) || 0) - (Number(b.yearAcquired) || 0) || str(a.item).localeCompare(str(b.item)));
    return {
      year, approved, waiting, entries: copy(entries), assets: copy(assets), notes: copy(notes),
      incomeLines: finishLines(lines.Income, 'Income'), expenseLines: finishLines(lines.Expense, 'Expense'),
      totalIncome: income / 100, totalExpense: expense / 100, surplus: (income - expense) / 100
    };
  }
  function annualFinSave(state, request, context) {
    const input = request && request.entry;
    if (!input || typeof input !== 'object') fail('Annual finance line is required.');
    const kind = str(input.kind);
    if (!ANNUAL_KINDS.includes(kind)) fail('Choose money in (Income) or money out (Expense).');
    const description = str(input.description).replace(/\s+/g, ' ').slice(0, 160);
    if (!description) fail('Write what this money is for.');
    const amount = money(input.amount);
    if (amount === null || !Number.isFinite(amount) || amount <= 0) fail('Amount must be more than RM 0.');
    const date = str(input.date);
    if (date && !dateValid(date)) fail('Date must be a real date (YYYY-MM-DD).');
    const year = date ? yearOf(date) : Number(input.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) fail('Year must be between 2000 and 2100.');
    const bookId = str(input.bookId);
    if (bookId && !(state.FinBooks || []).some(row => row.id === bookId)) fail('That activity finance book no longer exists.');
    state.annualFinance = Array.isArray(state.annualFinance) ? state.annualFinance : [];
    const content = { year, kind, description, amount, date, bookId };
    let row = input.id ? state.annualFinance.find(item => item.id === str(input.id)) : null;
    if (input.id && !row) fail('This line was removed. Reload first.');
    if (row) {
      if (Number(input.version) !== row.version) fail('Conflict: this line changed. Reload first.');
      Object.assign(row, content, { version: row.version + 1, updatedBy: str(context.actor), updatedAt: context.now });
    } else {
      row = Object.assign({ id: 'AFL-' + context.uuid(), version: 1 }, content, { createdBy: str(context.actor), createdAt: context.now, updatedBy: str(context.actor), updatedAt: context.now });
      state.annualFinance.push(row);
    }
    finish(state, context.actor, 'Save annual ' + kind.toLowerCase() + ' ' + year + ': ' + description, context.now);
    return row;
  }
  function annualFinRemove(state, request, context) {
    const id = str(request && request.id);
    const list = Array.isArray(state.annualFinance) ? state.annualFinance : [];
    const row = list.find(item => item.id === id);
    if (!row) fail('This line was already removed.');
    if (request.version != null && Number(request.version) !== row.version) fail('Conflict: this line changed. Reload first.');
    state.annualFinance = list.filter(item => item.id !== id);
    finish(state, context.actor, 'Remove annual ' + row.kind.toLowerCase() + ' ' + row.year + ': ' + row.description, context.now);
    return row;
  }
  function assetSave(state, request, context) {
    const input = request && request.asset;
    if (!input || typeof input !== 'object') fail('Asset is required.');
    const item = str(input.item).replace(/\s+/g, ' ').slice(0, 160);
    if (!item) fail('Write the item name.');
    const quantity = Number(str(input.quantity) || 1);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100000) fail('Quantity must be a whole number from 1.');
    const yearText = str(input.yearAcquired);
    const yearAcquired = yearText ? Number(yearText) : null;
    if (yearAcquired !== null && (!Number.isInteger(yearAcquired) || yearAcquired < 1950 || yearAcquired > 2100)) fail('Year acquired must be between 1950 and 2100.');
    state.divisionAssets = Array.isArray(state.divisionAssets) ? state.divisionAssets : [];
    const content = { item, quantity, yearAcquired };
    let row = input.id ? state.divisionAssets.find(asset => asset.id === str(input.id)) : null;
    if (input.id && !row) fail('This asset was removed. Reload first.');
    if (row) {
      if (Number(input.version) !== row.version) fail('Conflict: this asset changed. Reload first.');
      Object.assign(row, content, { version: row.version + 1, updatedBy: str(context.actor), updatedAt: context.now });
    } else {
      row = Object.assign({ id: 'AST-' + context.uuid(), version: 1 }, content, { createdBy: str(context.actor), createdAt: context.now, updatedBy: str(context.actor), updatedAt: context.now });
      state.divisionAssets.push(row);
    }
    finish(state, context.actor, 'Save division asset: ' + item, context.now);
    return row;
  }
  function assetRemove(state, request, context) {
    const id = str(request && request.id);
    const list = Array.isArray(state.divisionAssets) ? state.divisionAssets : [];
    const row = list.find(item => item.id === id);
    if (!row) fail('This asset was already removed.');
    if (request.version != null && Number(request.version) !== row.version) fail('Conflict: this asset changed. Reload first.');
    state.divisionAssets = list.filter(item => item.id !== id);
    finish(state, context.actor, 'Remove division asset: ' + row.item, context.now);
    return row;
  }
  // Saves a whole note: title, the statement lines that point to it, and its transactions.
  function annualNoteSave(state, request, context) {
    const input = request && request.note;
    if (!input || typeof input !== 'object') fail('Note is required.');
    const title = str(input.title).replace(/\s+/g, ' ').slice(0, 160);
    if (!title) fail('Write the note title.');
    const year = Number(input.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) fail('Year must be between 2000 and 2100.');
    const refs = [...new Set((Array.isArray(input.refs) ? input.refs : []).map(str).filter(ref => /^(Income|Expense):.{1,120}$/.test(ref)))].slice(0, 100);
    const list = Array.isArray(input.rows) ? input.rows : [];
    if (list.length > 200) fail('A note can hold at most 200 transactions.');
    const rows = list.map(item => {
      const kind = str(item && item.kind);
      if (!['In', 'Out'].includes(kind)) fail('Choose money in or money out.');
      const description = str(item.description).replace(/\s+/g, ' ').slice(0, 160);
      if (!description) fail('Write what this money is for.');
      const amount = money(item.amount);
      if (amount === null || !Number.isFinite(amount) || amount <= 0) fail('Amount must be more than RM 0.');
      const date = str(item.date);
      if (date && !dateValid(date)) fail('Date must be a real date (YYYY-MM-DD).');
      return { id: str(item.id) || 'ANR-' + context.uuid(), date, description, ref: str(item.ref).replace(/\s+/g, ' ').slice(0, 60), kind, amount };
    });
    // By date, so the balance runs in order; same day keeps the entered order, undated last.
    rows.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
    state.annualNotes = Array.isArray(state.annualNotes) ? state.annualNotes : [];
    const content = { year, title, refs, rows };
    let row = input.id ? state.annualNotes.find(note => note.id === str(input.id)) : null;
    if (input.id && !row) fail('This note was removed. Reload first.');
    if (row) {
      if (Number(input.version) !== row.version) fail('Conflict: this note changed. Reload first.');
      Object.assign(row, content, { version: row.version + 1, updatedBy: str(context.actor), updatedAt: context.now });
    } else {
      row = Object.assign({ id: 'ANT-' + context.uuid(), version: 1 }, content, { createdBy: str(context.actor), createdAt: context.now, updatedBy: str(context.actor), updatedAt: context.now });
      state.annualNotes.push(row);
    }
    finish(state, context.actor, 'Save annual finance note ' + year + ': ' + title, context.now);
    return row;
  }
  function annualNoteRemove(state, request, context) {
    const id = str(request && request.id);
    const list = Array.isArray(state.annualNotes) ? state.annualNotes : [];
    const row = list.find(item => item.id === id);
    if (!row) fail('This note was already removed.');
    if (request.version != null && Number(request.version) !== row.version) fail('Conflict: this note changed. Reload first.');
    state.annualNotes = list.filter(item => item.id !== id);
    finish(state, context.actor, 'Remove annual finance note ' + row.year + ': ' + row.title, context.now);
    return row;
  }
  // One entry point for the Annual Finance writes (Worker, Apps Script and preview).
  const ANNUAL_FIN_ACTIONS = ['annualFinSave', 'annualFinRemove', 'assetSave', 'assetRemove', 'annualNoteSave', 'annualNoteRemove'];
  function annualFinApply(state, request, context) {
    const handlers = { annualFinSave, annualFinRemove, assetSave, assetRemove, annualNoteSave, annualNoteRemove };
    if (!handlers[request.action]) fail('Unknown Annual Finance action.');
    const row = handlers[request.action](state, request, context);
    // Live data saved before this feature may miss any of these lists.
    return { row: copy(row), annualFinance: copy(state.annualFinance || []), divisionAssets: copy(state.divisionAssets || []), annualNotes: copy(state.annualNotes || []), revision: state.revision };
  }
  // --- Announcements on the public homepage (Admin / Owner). Everything here is public. ---
  const ANNOUNCEMENT_TAGS = ['Notice', 'Activity', 'Award'];
  const ANNOUNCEMENT_LIMIT = 50, ANNOUNCEMENT_BODY_MAX = 2000;
  function announcementSave(state, request, context) {
    const input = request && request.announcement;
    if (!input || typeof input !== 'object') fail('Announcement is required.');
    const title = str(input.title).replace(/\s+/g, ' ');
    if (!title) fail('Write the title.');
    if (title.length > 120) fail('The title can have at most 120 characters.');
    const body = str(input.body).replace(/\r\n?/g, '\n');
    if (body.length > ANNOUNCEMENT_BODY_MAX) fail('The text can have at most ' + ANNOUNCEMENT_BODY_MAX + ' characters.');
    const date = str(input.date);
    if (!dateValid(date)) fail('Date must be a real date (YYYY-MM-DD).');
    const tag = str(input.tag) || 'Notice';
    if (!ANNOUNCEMENT_TAGS.includes(tag)) fail('Choose Notice, Activity or Award.');
    const link = str(input.link);
    if (link && (link.length > 500 || !/^https:\/\/[^\s"'<>]+$/.test(link))) fail('The link must start with https:// and have no spaces.');
    // The homepage is open to everyone: an IC number must never get there.
    if (/\b\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[- ]?\d{2}[- ]?\d{4}\b/.test(title + '\n' + body)) fail('This looks like an IC number. Everyone can read announcements, so take it out first.');
    state.announcements = Array.isArray(state.announcements) ? state.announcements : [];
    const content = { title, body, date, tag, link, pinned: input.pinned === true };
    let row = input.id ? state.announcements.find(item => item.id === str(input.id)) : null;
    if (input.id && !row) fail('This announcement was removed. Reload first.');
    if (row) {
      if (Number(input.version) !== row.version) fail('Conflict: this announcement changed. Reload first.');
      Object.assign(row, content, { version: row.version + 1, updatedBy: str(context.actor), updatedAt: context.now });
    } else {
      if (state.announcements.length >= ANNOUNCEMENT_LIMIT) fail('There are already ' + ANNOUNCEMENT_LIMIT + ' announcements. Delete an old one first.');
      row = Object.assign({ id: 'ANN-' + context.uuid(), version: 1 }, content, { createdBy: str(context.actor), createdAt: context.now, updatedBy: str(context.actor), updatedAt: context.now });
      state.announcements.push(row);
    }
    finish(state, context.actor, 'Publish announcement: ' + title, context.now);
    return row;
  }
  function announcementRemove(state, request, context) {
    const id = str(request && request.id);
    const list = Array.isArray(state.announcements) ? state.announcements : [];
    const row = list.find(item => item.id === id);
    if (!row) fail('This announcement was already removed.');
    if (request.version != null && Number(request.version) !== row.version) fail('Conflict: this announcement changed. Reload first.');
    state.announcements = list.filter(item => item.id !== id);
    finish(state, context.actor, 'Remove announcement: ' + row.title, context.now);
    return row;
  }
  // One entry point for the Worker, Apps Script and preview.
  const ANNOUNCEMENT_ACTIONS = ['announcementSave', 'announcementRemove'];
  function announcementApply(state, request, context) {
    const handlers = { announcementSave, announcementRemove };
    if (!ANNOUNCEMENT_ACTIONS.includes(request.action)) fail('Unknown announcement action.');
    const row = handlers[request.action](state, request, context);
    return { row: copy(row), announcements: copy(state.announcements), revision: state.revision };
  }
  const api = { isEfficiencyExam, EFF_OVERRIDES, fields, tables, categories, statuses, results, forms, races, recommendedCatalog, docActivityTypes, docItemStatuses, docPackageStatuses, defaultDocItems, empty, upgradeState, normalize, validateState, mutate, summary, setupPreview, applyRecommendedSetup, awardEligibility, memberLifetimeDutyHours, projectPublic, projectForActor, publicSearch, importRows, recycleBundle, recycleDelete, allMembersBundle, recycleDeleteAllMembers, restoreTrash, purgeTrash, copy, finish, norm, icKey, saveFinanceBook, money, appendHubEvents, hubNotificationFeed, hubKinds, uploadFinanceAttachment, removeFinanceAttachment, dutyWorkspaceProjection, dutyReportBundle, dutyImportRows, DUTY_IMPORT_BATCH_ROWS, dutyRecordSave, dutyRecordRemove, dutyPreviousSave, dutyPreviousRemove, dutyProofSave, SERVICE_STATUSES, SERVICE_TRANSITIONS, SERVICE_AWARD_TYPES, SSS_TIERS, CURRENT_SSS_TIERS, highestSssTier, serviceSubmit, serviceListProjection, serviceSave, serviceSaveBatch, serviceTransition, serviceUploadMeta, serviceRemoveAttachment, serviceAward, serviceRequiredSignedKinds, serviceSummary, servicePreserveReferenceCounters, serviceGenerateReference, serviceAttachGenerated, promoAppClean, promoAppSave, promoAppRemove, letterheadContent, letterheadSave, letterheadInSync, latestLetterhead, letterheadDue, annualFinanceStatement, finBookYear, annualFinSave, annualFinRemove, assetSave, assetRemove, annualNoteSave, annualNoteRemove, annualFinApply, ANNUAL_FIN_ACTIONS, publicAnnouncements, announcementSave, announcementRemove, announcementApply, ANNOUNCEMENT_ACTIONS, ANNOUNCEMENT_TAGS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KPT = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
