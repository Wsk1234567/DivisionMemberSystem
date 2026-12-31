const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const KPT = require('../src/domain.js');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
let serial = 0;
const ctx = (now = '2026-12-31T02:00:00.000Z') => ({ actor: 'secretary@example.test', now, uuid: () => 'fictional-' + ++serial });
const sample = extra => Object.assign({ title: 'Uniform inspection', body: 'Full uniform.\nBe early.', date: '2026-12-31', tag: 'Notice' }, extra);
const save = (state, extra, now) => KPT.announcementApply(state, { action: 'announcementSave', announcement: sample(extra) }, ctx(now));

test('announcements: publish, edit, conflict, remove', () => {
  const state = KPT.empty();
  delete state.announcements; // live data saved before this feature
  const first = save(state);
  assert.equal(first.announcements.length, 1);
  assert.equal(first.revision, 1);
  const edited = save(state, { id: first.row.id, version: 1, title: 'New title', pinned: true });
  assert.deepEqual([edited.row.title, edited.row.version, edited.row.pinned, edited.announcements.length], ['New title', 2, true, 1]);
  assert.throws(() => save(state, { id: first.row.id, version: 1 }), /Conflict/);
  KPT.validateState(KPT.upgradeState(state));
  assert.throws(() => KPT.announcementApply(state, { action: 'announcementRemove', id: first.row.id, version: 1 }, ctx()), /Conflict/);
  assert.equal(KPT.announcementApply(state, { action: 'announcementRemove', id: first.row.id, version: 2 }, ctx()).announcements.length, 0);
  assert.throws(() => save(state, { id: first.row.id, version: 2 }), /removed/);
});

test('announcements: unsafe or incomplete input is refused', () => {
  const state = KPT.empty();
  for (const [extra, message] of [
    [{ title: ' ' }, /title/], [{ title: 'x'.repeat(121) }, /120/], [{ body: 'x'.repeat(2001) }, /2000/],
    [{ date: '2026-02-30' }, /real date/], [{ tag: 'Other' }, /Choose/],
    [{ link: 'javascript:alert(1)' }, /https/], [{ link: 'http://example.test' }, /https/],
    [{ body: 'IC 990101-00-0000' }, /IC number/], [{ title: '990101000000' }, /IC number/]
  ]) assert.throws(() => save(state, extra), message);
  assert.equal(state.announcements.length, 0);
  assert.equal(save(state, { link: 'https://example.test/form?a=1', body: 'Call 012-0000000' }).announcements.length, 1);
  while (state.announcements.length < 50) save(state);
  assert.throws(() => save(state), /already 50/);
});

test('announcements: the public copy is ordered and never names the author', () => {
  const state = KPT.empty();
  save(state, { title: 'Old', date: '2026-01-01' });
  save(state, { title: 'Same day, earlier' }, '2026-12-31T01:00:00.000Z');
  save(state, { title: 'Same day, later' }, '2026-12-31T03:00:00.000Z');
  save(state, { title: 'Pinned', date: '2025-01-01', pinned: true });
  const list = KPT.projectPublic(state).announcements;
  assert.deepEqual(list.map(row => row.title), ['Pinned', 'Same day, later', 'Same day, earlier', 'Old']);
  assert.deepEqual(Object.keys(list[0]), ['id', 'title', 'body', 'date', 'tag', 'pinned', 'link']);
  assert.doesNotMatch(JSON.stringify(list), /secretary@/);
  assert.equal(KPT.projectForActor(state, { admin: true, email: 'a@example.test' }).announcements.length, 4);
  assert.equal(KPT.projectForActor(state, { treasurer: true, email: 't@example.test' }).announcements, undefined);
});

test('announcements: every route checks for Admin, and the homepage reads only the announcements field', () => {
  assert.match(read('src/transport.js'), /'announcementSave', 'announcementRemove'/);
  assert.match(read('src/fast-data-core.mjs'), /announcementActions\.has\(request\.action\) && !actor\.admin/);
  assert.match(read('apps-script/admin/Code.gs'), /'announcementRemove'\) \{\n\s+if \(!actor\.admin\)[^\n]+\n[\s\S]{0,200}sync: sync_\(next\)/);
  assert.match(read('src/public.js'), /mask\.fieldPaths=announcements/);
});
