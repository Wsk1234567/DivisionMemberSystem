const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
test('Promotion trial is isolated and loads Firebase without Analytics or Storage', () => {
  const config = read('src/promotion-firebase.js');
  assert.match(config, /tccd-942b9/);
  assert.doesNotMatch(config, /getAnalytics|getStorage/);
  assert.doesNotMatch(read('src/promotion.js'), /signIn|localStorage|KPTTransport/);
  assert.match(read('src/promotion.js'), /createdAt: serverTimestamp\(\)/);
});
test('Promotion rules restrict reading and interview changes to verified Google Owner', () => {
  const rules = read('src/promotion.firestore.rules');
  assert.match(rules, /allow read: if owner\(\)/);
  assert.match(rules, /email_verified == true/);
  assert.match(rules, /sign_in_provider == 'google.com'/);
  assert.match(rules, /sttjjj1234@gmail.com/);
  assert.match(rules, /allow update: if owner\(\)/);
  assert.match(rules, /affectedKeys\(\).hasOnly\(\['interviewDate', 'interviewTime'\]\)/);
  assert.match(rules, /allow delete: if false/);
  assert.match(rules, /createdAt == request.time/);
});
test('Public Promotion rendering does not insert submitted HTML', () => {
  for (const name of ['src/promotion.js', 'src/promotion-owner.js']) {
    assert.doesNotMatch(read(name), /innerHTML|insertAdjacentHTML/);
    assert.match(read(name), /textContent/);
  }
});
