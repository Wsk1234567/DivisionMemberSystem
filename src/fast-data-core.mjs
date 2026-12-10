const ordinaryTables = new Set(['Members', 'Activities', 'Exams', 'Duty', 'Awards', 'Enrolments', 'Catalog']);
// Service Stripe & Star form saves change only application/batch records (no Drive
// files), so they run here instead of the slower Apps Script round trip.
const serviceSaves = new Set(['serviceSave', 'serviceSaveBatch']);
export function isFastDataAction(request) {
  return ['bootstrap', 'portalLogin', 'liveProbe', 'liveSnapshot', 'attendance', 'serviceList', 'serviceSummary', ...serviceSaves].includes(request.action)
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
    if (['serviceList', 'serviceSummary', ...serviceSaves].includes(request.action) && !actor.admin) throw new Error('Access denied. Administrator access is required.');
    baseline = baseline || await store.load();
    const state = baseline.state;
    if (request.action === 'serviceList') {
      const services = domain.serviceListProjection(state);
      return { ...services, summary: domain.serviceSummary(state), unreadCount: services.applications.filter(app => ['PendingSecretary', 'NeedsInfo'].includes(app.status)).length };
    }
    if (serviceSaves.has(request.action)) {
      // Same domain calls as the Apps Script serviceSave/serviceSaveBatch actions; like
      // there, the revision does not change, and the result is the refreshed list.
      const next = domain.copy(state);
      if (request.action === 'serviceSave') domain.serviceSave(next, request, { actor: email, now: now(), uuid });
      else domain.serviceSaveBatch(next, request, { actor: email, now: now(), uuid });
      await store.save(baseline, next, domain.projectPublic(next), access);
      const services = domain.serviceListProjection(next);
      return { ...services, unreadCount: services.applications.filter(app => ['PendingSecretary', 'NeedsInfo'].includes(app.status)).length };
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
