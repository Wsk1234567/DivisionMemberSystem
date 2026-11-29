const fs = require('node:fs');
const path = require('node:path');
const { inspectMembers } = require('./migration-preflight.cjs');
function inspectAccess(input) {
  if (input.kind !== 'TCCD_MIGRATION_ACCESS' || input.schema !== 1) throw new Error('Use the Owner-only access export from the existing system.');
  if (input.owner !== 'sttjjj1234@gmail.com') throw new Error('Owner does not match the approved migration Owner.');
  const roles = {};
  for (const key of ['admins', 'treasurers', 'ocs', 'dutyInCharges']) {
    if (!Array.isArray(input[key]) || input[key].some(email => typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw new Error('Invalid access list: ' + key);
    roles[key] = [...new Set(input[key].map(email => email.trim().toLowerCase()))].sort();
  }
  return { owner: input.owner, ...roles };
}
function readiness(members, access) {
  return {
    members: { ready: members.count === 51, count: members.count, fingerprint: members.sourceSha256 },
    access: { ready: !!access, counts: access ? Object.fromEntries(Object.entries(access).filter(([key]) => key !== 'owner').map(([key, list]) => [key, list.length])) : null },
    cutoverAllowed: false,
    pending: [
      ...(!access ? ['Capture and verify current role lists'] : []),
      'Validate the prepared Firestore storage and Firebase identity adapters against the real project',
      'Verify private Drive access and daily backup/restore without paid services',
      'Verify Owner, Secretary, Duty, Treasurer, OC and unauthorized accounts online',
      'Compare all 51 records and measure public search and save latency',
      'Explicit cutover and rollback approval'
    ]
  };
}
if (require.main === module) {
  try {
    if (!process.argv[2]) throw new Error('Usage: node scripts/migration-release-check.cjs <members.xlsx> [private-access.json]');
    const members = inspectMembers(fs.readFileSync(path.resolve(process.argv[2]))).summary;
    const access = process.argv[3] ? inspectAccess(JSON.parse(fs.readFileSync(path.resolve(process.argv[3]), 'utf8'))) : null;
    console.log(JSON.stringify(readiness(members, access), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { inspectAccess, readiness };
