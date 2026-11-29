const test = require('node:test');
const assert = require('node:assert/strict');
const { inspectMembers } = require('../scripts/migration-preflight.cjs');
const KPT = require('../src/domain.js');
const XLSX = require('../vendor/xlsx.full.min.js');
const Workbook = require('../src/workbook.js');
function bytes(rows) {
  const state = KPT.empty();
  state.Members = rows;
  return XLSX.write(Workbook.create(state, false), { type: 'buffer', bookType: 'xlsx' });
}
const member = { id: 'STU-000051', version: 7, name: 'Fictional Cadet', ic: '', sjamId: '0000051', race: '', form: '', joined: '', status: 'Active' };
test('migration preflight preserves identifiers and versions without inventing history', () => {
  const result = inspectMembers(bytes([member]));
  assert.equal(result.state.Members[0].id, member.id);
  assert.equal(result.state.Members[0].version, 7);
  assert.equal(result.state.Members[0].sjamId, '0000051');
  assert.equal(result.state.Enrolments.length, 0);
  assert.equal(result.state.Catalog.length, 0);
  assert.equal(result.summary.count, 1);
  assert.equal(result.summary.sourceSha256.length, 64);
  assert.doesNotMatch(JSON.stringify(result.summary), /Fictional Cadet|0000051/);
});
test('migration preflight rejects duplicate IDs and missing historical identity', () => {
  assert.throws(() => inspectMembers(bytes([member, member])), /validation failed/i);
  assert.throws(() => inspectMembers(bytes([{ ...member, id: '' }])), /internal ID/);
});
