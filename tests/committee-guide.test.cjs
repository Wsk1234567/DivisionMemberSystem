'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const guide = require('../src/committee-guide.js');

test('committee guide: Your work list shows count, title and the action to open', () => {
  const html = guide.tasksHtml([{ n: 2, tone: 'warn', title: 'activity accounts are waiting', sub: 'BFA <x>', attrs: { 'data-action': 'navigate', 'data-id': 'Finance' } }]);
  assert.match(html, /id="guide-work"/);
  assert.match(html, /data-action="navigate" data-id="Finance"/);
  assert.match(html, /<span class="guide-tile warn"[^>]*>2<\/span>/);
  assert.match(html, /BFA &lt;x&gt;/);
  assert.match(html, /2 to do/);
});

test('committee guide: nothing left shows the all-done state', () => {
  const html = guide.tasksHtml([]);
  assert.match(html, /Nothing to do right now/);
  assert.doesNotMatch(html, /guide-task"/);
});

test('committee guide: empty state is one sentence and one big button', () => {
  const html = guide.emptyHtml('No session yet.', 'Add attendance session', { 'data-action': 'add', 'data-table': 'Activities' });
  assert.equal((html.match(/<button/g) || []).length, 1);
  assert.match(html, /class="button primary guide-empty-btn" data-action="add" data-table="Activities"/);
});

test('committee guide: every role has a 4-step tour ending at the ? button', () => {
  for (const role of ['admin', 'owner', 'treasurer', 'duty', 'hub']) {
    const steps = guide.steps(role);
    assert.equal(steps.length, 4, role);
    assert.equal(steps[3].target(), '#help-link');
    assert.match(steps[0].body, /4 steps/);
  }
});
