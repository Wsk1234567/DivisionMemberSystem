const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { inspectAccess, readiness } = require('../scripts/migration-release-check.cjs');
const source = fs.readFileSync(path.join(__dirname, '../apps-script/admin/Code.gs'), 'utf8');
function context(owner) {
  const sandbox = vm.createContext({});
  vm.runInContext(source, sandbox);
  vm.runInContext(`
    identity_ = function(required) {
      if (required && !${owner}) throw new Error('Only the owner');
      return { config: { owner: 'owner@example.test', admins: ['secretary@example.test'], treasurers: [], ocs: [], dutyInCharges: [], privateId: 'PRIVATE-DO-NOT-EXPORT' } };
    };
    withLock_ = function() { throw new Error('Export must not read or write business state'); };
  `, sandbox);
  return sandbox;
}
test('backend migration export requires Owner and excludes private Sheet IDs', () => {
  const request = { action: 'migrationAccess' };
  const allowed = context(true).rpc(request, 'owner@example.test');
  assert.equal(allowed.ok, true);
  assert.equal(allowed.data.kind, 'TCCD_MIGRATION_ACCESS');
  assert.doesNotMatch(JSON.stringify(allowed), /PRIVATE-DO-NOT-EXPORT|privateId/);
  const denied = context(false).rpc(request, 'secretary@example.test');
  assert.equal(denied.ok, false);
  assert.match(denied.error, /Only the owner/);
});
test('access validation never guesses missing roles and never permits premature cutover', () => {
  const sample = { schema: 1, kind: 'TCCD_MIGRATION_ACCESS', owner: 'sttjjj1234@gmail.com', admins: ['secretary@example.test'], treasurers: [], ocs: [], dutyInCharges: [] };
  assert.equal(inspectAccess(sample).admins.length, 1);
  assert.throws(() => inspectAccess({ ...sample, owner: 'other@example.test' }), /Owner/);
  assert.throws(() => inspectAccess({ ...sample, dutyInCharges: undefined }), /access list/);
  const report = readiness({ count: 51, sourceSha256: 'test-hash' }, inspectAccess(sample));
  assert.equal(report.cutoverAllowed, false);
  assert.doesNotMatch(JSON.stringify(report), /secretary@example.test/);
});
