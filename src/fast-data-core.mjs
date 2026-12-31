const ordinaryTables = new Set(['Members', 'Activities', 'Exams', 'Duty', 'Awards', 'Enrolments', 'Catalog']);
// Record-only actions (no Drive file is read or written) run here instead of the
// slower Apps Script round trip. Each one calls the same domain function as the
// Apps Script action and returns the same response shape.
const serviceSaves = new Set(['serviceSave', 'serviceSaveBatch']);
const serviceWrites = new Set([...serviceSaves, 'serviceTransition', 'serviceRemoveAttachment', 'serviceAward']);
// Apps Script opens every selected Drive file before Ready (Owner OK), so Ready stays there.
// After Ready any attachment change sends the application back to Preparing, so
// Submitted and Approved (Owner 2026-12-18: too slow) run here on the checked files.
const driveCheckedStatuses = new Set(['Ready']);
// Duty Record: reads and single-row edits. Excel import commits stay on Apps Script,
// which takes a Drive backup first; proof uploads/downloads need Drive.
const dutyActions = new Set(['dutyBootstrap', 'dutyReportBundle', 'dutyImportPreview', 'dutyRecordSave', 'dutyRecordRemove', 'dutyPreviousSave', 'dutyPreviousRemove']);
const dutyWrites = new Set(['dutyRecordSave', 'dutyRecordRemove', 'dutyPreviousSave', 'dutyPreviousRemove']);
const promoActions = new Set(['promoAppSave', 'promoAppRemove']);
const letterheadActions = new Set(['letterheadSave']);
// Annual Finance (Treasurer's yearly account + division assets): records only.
const annualFinActions = new Set(['annualFinSave', 'annualFinRemove', 'assetSave', 'assetRemove', 'annualNoteSave', 'annualNoteRemove']);
// Homepage announcements (Admin / Owner): published in the same commit.
const announcementActions = new Set(['announcementSave', 'announcementRemove']);
// Annual Activity (document packages) and Finance actions that change records only.
// Owner 2026-12-18: move off Apps Script for speed. Same permission checks as Code.gs.
// Stay on Apps Script: uploads/downloads (Drive), createDocPackage/saveDocPackageMeta
// (they register OC/OS/OT emails for sign-in), saveDocTemplate, notifications.
const docActions = new Set(['saveDocItemsMeta', 'docItemSubmit', 'docItemCheck', 'docItemForward', 'docItemReview', 'docItemReopen', 'docPackageArchive', 'setDocItemTaskStatus']);
const finActions = new Set(['saveFinanceBook', 'submitFinBook', 'checkFinBook', 'forwardFinBook', 'reviewFinBook', 'reopenFinBook', 'removeFinanceAttachment']);
function roleEmailsOf(pkg, email) {
  const mail = String(email || '').trim().toLowerCase();
  const roles = [];
  if (!pkg || !mail) return roles;
  if (String(pkg.ocEmail || '').trim().toLowerCase() === mail) roles.push('oc');
  if (String(pkg.osEmail || '').trim().toLowerCase() === mail) roles.push('os');
  if (String(pkg.otEmail || '').trim().toLowerCase() === mail) roles.push('ot');
  return roles;
}
function resolveDocPackage(state, packageId, itemId) {
  if (itemId) {
    const item = state.DocItems.find(row => row.id === itemId);
    if (!item) throw new Error('Document item not found.');
    if (packageId && String(packageId) !== String(item.packageId || '')) throw new Error('Package does not match the document item.');
    const pkg = state.DocPackages.find(row => row.id === item.packageId);
    if (!pkg) throw new Error('Document package not found.');
    return pkg;
  }
  const pkg = packageId ? state.DocPackages.find(row => row.id === packageId) : null;
  if (!pkg) throw new Error('Document package not found.');
  return pkg;
}
function checkDocAccess(state, actor, request) {
  const action = request.action;
  if (action !== 'setDocItemTaskStatus' && !(actor.owner || actor.admin || actor.oc)) throw new Error('Access denied. Documents access is required.');
  if (action === 'docItemReview' && !(actor.owner || actor.admin)) throw new Error('Access denied. Only Owner or Secretary can approve documents.');
  const pkg = resolveDocPackage(state, request.packageId, request.itemId);
  if (actor.owner || actor.admin) return;
  const roles = roleEmailsOf(pkg, actor.email);
  if (!roles.length) throw new Error('Access denied. You are not assigned to this activity package.');
  if (['docItemCheck', 'docItemForward'].includes(action) && !roles.includes('oc')) throw new Error('Access denied. Your package role cannot perform this action.');
  if (action === 'docItemSubmit' && !roles.some(role => role === 'os' || role === 'oc')) throw new Error('Access denied. Your package role cannot perform this action.');
  if (action === 'saveDocItemsMeta') {
    request.canEditStructure = false;
    const itemId = (request.items && request.items[0] && request.items[0].id) || '';
    const item = itemId ? state.DocItems.find(row => row.id === itemId) : null;
    const target = item ? state.DocPackages.find(row => row.id === item.packageId) : (request.packageId ? state.DocPackages.find(row => row.id === request.packageId) : null);
    request.canEditDue = roleEmailsOf(target || {}, actor.email)[0] === 'oc';
  }
}
function resolveFinBook(state, request) {
  let bookId = request.bookId || (request.book && request.book.id) || '';
  if (request.attachmentId) {
    const attachment = (state.finAttachments || []).find(row => row.id === request.attachmentId);
    if (attachment) {
      const derived = String(attachment.bookId || '');
      if (bookId && derived && bookId !== derived) throw new Error('Finance attachment belongs to another book.');
      bookId = derived || bookId;
    }
  }
  const claimed = request.packageId || (request.book && request.book.packageId) || '';
  const book = bookId ? state.FinBooks.find(row => row.id === bookId) : null;
  if (bookId && !book) throw new Error('Finance book not found.');
  if (book) {
    if (claimed && String(claimed) !== String(book.packageId || '')) throw new Error('Finance book belongs to another activity package.');
    return book;
  }
  return { id: '', packageId: String(claimed || '') };
}
function checkFinAccess(state, actor, request) {
  const action = request.action;
  const book = resolveFinBook(state, request);
  if (action === 'reviewFinBook' && !(actor.owner || actor.treasurer)) throw new Error('Access denied. Only Owner or Divisional Treasurer can approve finance.');
  if (action === 'reopenFinBook' && !(actor.owner || actor.admin)) throw new Error('Access denied. Owner or Secretary can reopen.');
  if (action === 'removeFinanceAttachment') {
    const attachment = (state.finAttachments || []).find(row => row.id === request.attachmentId);
    if (!attachment) throw new Error('Finance attachment not found.');
    const ownerBook = state.FinBooks.find(row => row.id === attachment.bookId);
    if (!(ownerBook && (ownerBook.status === 'Draft' || ownerBook.status === 'Rejected'))) throw new Error('Only draft or returned finance books can change attachments.');
  }
  if (actor.owner) return;
  const packageId = String(book.packageId || '');
  if (!packageId) {
    if (actor.treasurer && action !== 'checkFinBook' && action !== 'forwardFinBook') return;
    throw new Error('Access denied. Treasurer access is required.');
  }
  const pkg = state.DocPackages.find(row => row.id === packageId);
  if (!pkg) throw new Error('Document package not found.');
  const roles = roleEmailsOf(pkg, actor.email);
  if (action === 'checkFinBook' || action === 'forwardFinBook') {
    if (roles.includes('oc')) return;
    throw new Error('Access denied. Only the assigned OC can check or forward this finance book.');
  }
  if (['saveFinanceBook', 'submitFinBook', 'removeFinanceAttachment'].includes(action)) {
    if (roles.includes('ot') || actor.treasurer) return;
    throw new Error('Access denied. Only the assigned OT can work on this activity finance book.');
  }
  if (action === 'reviewFinBook') { if (actor.treasurer) return; throw new Error('Access denied. Only Owner or Divisional Treasurer can approve finance.'); }
  if (action === 'reopenFinBook') { if (actor.admin || actor.treasurer) return; throw new Error('Access denied. Owner or Secretary can reopen.'); }
  throw new Error('Access denied. Treasurer access is required.');
}
export function isFastDataAction(request) {
  if (request.action === 'serviceTransition' && driveCheckedStatuses.has(String(request.status))) return false;
  return ['bootstrap', 'portalLogin', 'liveProbe', 'liveSnapshot', 'attendance', 'serviceList', 'serviceSummary', ...serviceWrites, ...dutyActions, ...promoActions, ...letterheadActions, ...annualFinActions, ...announcementActions, ...docActions, ...finActions].includes(request.action)
    || (request.action === 'save' && ordinaryTables.has(request.table));
}
export function createFastDataCore({ domain, store, verify, hash, now, uuid }) {
  async function execute(request, token) {
    if (!request || !isFastDataAction(request)) throw new Error('Unsupported fast data action. Use the original file/workflow service.');
    const identity = await verify(token);
    const access = await store.access();
    const config = access.config;
    if (config.owner !== 'sttjjj1234@gmail.com') throw new Error('Invalid Owner configuration.');
    for (const key of ['admins', 'treasurers', 'ocs', 'dutyInCharges']) if (!Array.isArray(config[key])) throw new Error('Invalid access configuration.');
    const email = identity.email.toLowerCase();
    const owner = email === config.owner;
    const actor = {
      email, owner,
      admin: owner || config.admins.includes(email),
      treasurer: owner || config.treasurers.includes(email),
      oc: owner || config.ocs.includes(email),
      dutyInCharge: owner || config.admins.includes(email) || config.dutyInCharges.includes(email)
    };
    let baseline;
    if (!Object.values(actor).some(value => value === true)) {
      // Apps Script publishes every OC/OS/OT email of open packages in fastAccess, so an
      // unknown Google account is refused without loading every record (R5).
      if (Array.isArray(config.packageEmails) && !config.packageEmails.includes(email)) throw new Error('Access denied. Ask the Owner for access.');
      baseline = await store.load();
      const assigned = baseline.state.DocPackages.some(pkg => !pkg.archived && pkg.status !== 'Archived' && ['ocEmail', 'osEmail', 'otEmail'].some(key => String(pkg[key] || '').toLowerCase() === email));
      if (!assigned) throw new Error('Access denied. Ask the Owner for access.');
      actor.oc = true;
    }
    const user = { ...actor, roles: ['owner', 'admin', 'treasurer', 'oc', 'dutyInCharge'].filter(role => actor[role]) };
    const changeKey = async revision => 'fast.' + await hash(JSON.stringify([email, revision, config]));
    if (request.action === 'portalLogin') return { user };
    if (request.action === 'liveProbe') return { changeKey: await changeKey(await store.revision()), serverTime: now() };
    if (['serviceList', 'serviceSummary', ...serviceWrites].includes(request.action) && !actor.admin) throw new Error('Access denied. Administrator access is required.');
    if (dutyActions.has(request.action) && !actor.dutyInCharge) throw new Error('Access denied. Duty In Charge access is required.');
    if (promoActions.has(request.action) && !actor.owner) throw new Error('Only the owner can perform this action.');
    if (letterheadActions.has(request.action) && !actor.admin) throw new Error('Access denied. Administrator access is required.');
    if (announcementActions.has(request.action) && !actor.admin) throw new Error('Access denied. Administrator access is required.');
    if (annualFinActions.has(request.action) && !actor.treasurer) throw new Error('Access denied. Treasurer access is required.');
    baseline = baseline || await store.load();
    const state = baseline.state;
    const serviceResponse = next => {
      const services = domain.serviceListProjection(next);
      return { ...services, unreadCount: services.applications.filter(app => ['PendingSecretary', 'NeedsInfo'].includes(app.status)).length };
    };
    if (request.action === 'serviceList') return { ...serviceResponse(state), summary: domain.serviceSummary(state) };
    if (serviceWrites.has(request.action)) {
      // Like Apps Script: service records do not change the revision; the result is the refreshed list.
      const next = domain.copy(state);
      const context = { actor: email, now: now(), uuid };
      if (request.action === 'serviceSave') domain.serviceSave(next, request, context);
      else if (request.action === 'serviceSaveBatch') domain.serviceSaveBatch(next, request, context);
      else if (request.action === 'serviceTransition') {
        if (['Ready', 'Approved'].includes(String(request.status)) && !owner) throw new Error('Only the Owner can approve service documents.');
        domain.serviceTransition(next, request, { ...context, isOwner: owner });
      }
      else if (request.action === 'serviceRemoveAttachment') domain.serviceRemoveAttachment(next, request);
      else domain.serviceAward(next, request, context);
      await store.save(baseline, next, domain.projectPublic(next), access);
      return serviceResponse(next);
    }
    if (dutyActions.has(request.action)) {
      const context = { actor: email, now: now(), uuid };
      if (request.action === 'dutyBootstrap') return domain.dutyWorkspaceProjection(state);
      // Only the report is used by the browser; proof files stay in Drive (Apps Script).
      if (request.action === 'dutyReportBundle') return { report: domain.dutyReportBundle(state, request), proofs: [] };
      if (request.action === 'dutyImportPreview') {
        const preview = domain.dutyImportRows(domain.copy(state), request, context);
        return { changes: preview.changes, errors: preview.errors, skipped: preview.skipped || [], revision: preview.revision, batchRows: domain.DUTY_IMPORT_BATCH_ROWS };
      }
      const result = domain[request.action](state, request, context);
      await store.save(baseline, result.state, domain.projectPublic(result.state), access);
      return domain.dutyWorkspaceProjection(result.state);
    }
    if (promoActions.has(request.action)) {
      const next = domain.copy(state);
      const context = { actor: email, now: now(), uuid };
      const application = request.action === 'promoAppSave' ? domain.promoAppSave(next, request, context) : domain.promoAppRemove(next, request, context);
      await store.save(baseline, next, domain.projectPublic(next), access);
      return { application, applications: next.promoApplications.filter(row => !row.archived), revision: next.revision };
    }
    if (letterheadActions.has(request.action)) {
      const next = domain.copy(state);
      const letterhead = domain.letterheadSave(next, request, { actor: email, now: now(), uuid });
      await store.save(baseline, next, domain.projectPublic(next), access);
      return { letterhead, letterheads: next.letterheads, revision: next.revision };
    }
    if (annualFinActions.has(request.action)) {
      const next = domain.copy(state);
      const result = domain.annualFinApply(next, request, { actor: email, now: now(), uuid });
      await store.save(baseline, next, domain.projectPublic(next), access);
      return result;
    }
    if (announcementActions.has(request.action)) {
      const next = domain.copy(state);
      const result = domain.announcementApply(next, request, { actor: email, now: now(), uuid });
      await store.save(baseline, next, domain.projectPublic(next), access);
      return { ...result, sync: { ok: true, revision: next.revision } };
    }
    if (request.action === 'serviceSummary') return { ...domain.serviceSummary(state), changeKey: 'fast-services.' + state.revision };
    const projection = domain.projectForActor(state, actor);
    if (request.action === 'bootstrap' || request.action === 'liveSnapshot') {
      const publishedRevision = await store.publicRevision();
      return {
      state: projection, user, memberDataBackend: 'firestore', changeKey: await changeKey(state.revision),
      sync: { ok: publishedRevision >= state.revision, revision: publishedRevision },
      admins: owner ? config.admins : [], treasurers: owner ? config.treasurers : [],
      ocs: owner ? config.ocs : [], dutyInCharges: owner ? config.dutyInCharges : [],
      currentPhase: config.currentPhase || 1,
      docFolders: owner ? config.docFolders || {} : { templates: '', submissions: '' }
      };
    }
    if (docActions.has(request.action) || finActions.has(request.action)) {
      const checked = { ...request };
      if (docActions.has(request.action)) checkDocAccess(state, actor, checked);
      else checkFinAccess(state, actor, checked);
      const context = { actor: email, now: now(), uuid };
      const next = domain.mutate(state, checked, context);
      domain.appendHubEvents(state, next, checked, email, { owner: config.owner, admins: config.admins, treasurers: config.treasurers }, context);
      await store.save(baseline, next, domain.projectPublic(next), access);
      return { state: domain.projectForActor(next, actor), changeKey: await changeKey(next.revision), sync: { ok: true, revision: next.revision } };
    }
    if (!actor.admin) throw new Error('Access denied. Administrator access is required.');
    const context = { actor: email, now: now(), uuid, isOwner: !!actor.owner };
    const next = domain.mutate(state, request, context);
    domain.appendHubEvents(state, next, request, email, { owner: config.owner, admins: config.admins, treasurers: config.treasurers }, context);
    await store.save(baseline, next, domain.projectPublic(next), access);
    return { state: domain.projectForActor(next, actor), changeKey: await changeKey(next.revision), sync: { ok: true, revision: next.revision } };
  }
  return { execute };
}
