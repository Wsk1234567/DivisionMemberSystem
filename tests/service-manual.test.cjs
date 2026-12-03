const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'service-ui.js'), 'utf8');

test('Service Stripe & Star guide states the exact Year 1-5 badge combinations', () => {
  for (const label of [
    '1 Service Stripe',
    '2 Service Stripes',
    '1 Service Star',
    '1 Service Star + 1 Service Stripe',
    '2 Service Stars'
  ]) assert.match(source, new RegExp(label.replace(/[+]/g, '\\+')));
});

test('Service guide separates Efficient-year awards from required forms', () => {
  assert.match(source, /Service Stripe & Star guide/);
  assert.match(source, /It is not the school Form, years since joining, or application year/);
  assert.match(source, /The badge combination and required forms are separate/);
  assert.match(source, /2nd year results in two Stripes but still uses SS-02/);
  assert.match(source, /\[\[1, 2\], \[3, 5\], \[4\]\]/);
});
