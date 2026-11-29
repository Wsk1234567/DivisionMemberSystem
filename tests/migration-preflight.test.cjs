const test = require('node:test');
const assert = require('node:assert/strict');
const { inspectMembers } = require('../scripts/migration-preflight.cjs');
const KPT = require('../src/domain.js');
const XLSX = require('../vendor/xlsx.full.min.js');
const Workbook = require('../src/workbook.js');
const fs = require('node:fs');
const path = require('node:path');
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
test('migration trial is Owner-only, create-only and never touches production collections', () => {
  const rules = fs.readFileSync(path.join(__dirname, '../src/promotion.firestore.rules'), 'utf8');
  const block = rules.slice(rules.indexOf('match /migrationTrials/'), rules.indexOf('match /{document=**}'));
  assert.match(block, /allow get: if owner\(\)/);
  assert.match(block, /allow create: if owner\(\)/);
  assert.match(block, /allow list, update, delete: if false/);
  assert.match(block, /members.size\(\) == 51/);
  const client = fs.readFileSync(path.join(__dirname, '../src/member-migration.js'), 'utf8');
  assert.match(client, /getDocFromServer/);
  assert.match(client, /runTransaction/);
  assert.doesNotMatch(client, /innerHTML|localStorage|promotionApplications/);
  assert.match(client, /action: 'migrationPrepareFirestore'/);
  assert.doesNotMatch(client, /action: '(restore|save|commitImport)'/);
});
