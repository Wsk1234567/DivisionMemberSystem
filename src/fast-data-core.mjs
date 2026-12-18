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
export function isFastDataAction(request) {
  if (request.action === 'serviceTransition' && driveCheckedStatuses.has(String(request.status))) return false;
  return ['bootstrap', 'portalLogin', 'liveProbe', 'liveSnapshot', 'attendance', 'serviceList', 'serviceSummary', ...serviceWrites, ...dutyActions, ...promoActions, ...letterheadActions].includes(request.action)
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
    if (!actor.admin) throw new Error('Access denied. Administrator access is required.');
    const context = { actor: email, now: now(), uuid };
    const next = domain.mutate(state, request, context);
    domain.appendHubEvents(state, next, request, email, { owner: config.owner, admins: config.admins, treasurers: config.treasurers }, context);
    await store.save(baseline, next, domain.projectPublic(next), access);
    return { state: domain.projectForActor(next, actor), changeKey: await changeKey(next.revision), sync: { ok: true, revision: next.revision } };
  }
  return { execute };
}
