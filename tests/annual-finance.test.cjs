const test = require('node:test');
const assert = require('node:assert/strict');
const KPT = require('../src/domain.js');

let counter = 0;
const ctx = (actor = 'treasurer@example.com') => ({ actor, now: '2026-12-20T10:00:00.000Z', uuid: () => 'u' + ++counter });

// Fictional data only.
function fixture() {
  const state = KPT.empty();
  state.DocPackages.push({ id: 'PKG-1', version: 1, activityType: 'OrientationDay', year: 2026, eventDate: '2026-03-01', status: 'Open', otEmail: 'ot@example.com' });
  state.FinBooks.push(
    { id: 'FB-1', version: 3, activityName: 'Orientation Day', packageId: 'PKG-1', status: 'Approved', reviewedAt: '2026-03-10T00:00:00Z' },
    { id: 'FB-2', version: 2, activityName: 'Sales Day', packageId: '', status: 'Submitted', submittedAt: '2026-11-01T00:00:00Z' },
    { id: 'FB-3', version: 1, activityName: 'Draft Camp', packageId: '', status: 'Draft' },
    { id: 'FB-4', version: 3, activityName: 'Old Camp', packageId: '', status: 'Approved', reviewedAt: '2025-08-01T00:00:00Z' }
  );
  state.FinIncomes.push(
    { id: 'FI-1', version: 1, bookId: 'FB-1', date: '2026-03-01', description: 'Fees', amount: 100.1 },
    { id: 'FI-2', version: 1, bookId: 'FB-1', date: '2026-03-01', description: 'Donation', amount: 0.2 },
    { id: 'FI-3', version: 1, bookId: 'FB-2', date: '2026-10-01', description: 'Sales', amount: 897 },
    { id: 'FI-4', version: 1, bookId: 'FB-3', date: '2026-10-01', description: 'Sales', amount: 50 }
  );
  state.FinExpenses.push(
    { id: 'FE-1', version: 1, bookId: 'FB-1', date: '2026-03-01', item: 'Food', description: '', quantity: '', unitCost: '', amount: 40 },
    { id: 'FE-2', version: 1, bookId: 'FB-2', date: '2026-10-01', item: 'Stall', description: '', quantity: '', unitCost: '', amount: 418.97 },
    { id: 'FE-3', version: 1, bookId: 'FB-4', date: '2025-08-01', item: 'Tent', description: '', quantity: '', unitCost: '', amount: 9 }
  );
  return state;
}

test('approved activity books of the year join the statement by themselves', () => {
  const statement = KPT.annualFinanceStatement(fixture(), 2026);
  assert.deepEqual(statement.incomeLines.map(line => [line.label, line.amount]), [['Orientation Day', 100.3]]);
  assert.deepEqual(statement.expenseLines.map(line => [line.label, line.amount]), [['Orientation Day', 40]]);
  assert.equal(statement.totalIncome, 100.3);
  assert.equal(statement.surplus, 60.3);
  // Submitted = waiting for the Treasurer; drafts and other years stay out.
  assert.deepEqual(statement.waiting.map(book => [book.activityName, book.income, book.expense]), [['Sales Day', 897, 418.97]]);
  assert.equal(KPT.annualFinanceStatement(fixture(), 2025).expenseLines[0].label, 'Old Camp');
});

test('Treasurer lines: free text, or tagged to an activity to join its line', () => {
  const state = fixture();
  KPT.annualFinSave(state, { entry: { kind: 'Income', description: 'Membership fees', amount: '2664', date: '2026-02-01' } }, ctx());
  KPT.annualFinSave(state, { entry: { kind: 'Expense', description: 'Water OT forgot', amount: 12.5, date: '2026-03-02', bookId: 'FB-1' } }, ctx());
  KPT.annualFinSave(state, { entry: { kind: 'Expense', description: 'Banners', amount: 30, year: 2026, bookId: 'FB-3' } }, ctx());
  const statement = KPT.annualFinanceStatement(state, 2026);
  assert.deepEqual(statement.incomeLines.map(line => [line.label, line.amount]), [['Orientation Day', 100.3], ['Membership fees', 2664]]);
  assert.deepEqual(statement.expenseLines.map(line => [line.label, line.amount]), [['Orientation Day', 52.5], ['Draft Camp', 30]]);
  assert.equal(statement.totalExpense, 82.5);
  assert.equal(statement.surplus, 2681.8);
  assert.equal(statement.entries.length, 3);
});

test('save checks, edit with version, remove', () => {
  const state = fixture();
  assert.throws(() => KPT.annualFinSave(state, { entry: { kind: 'Income', description: '', amount: 5, year: 2026 } }, ctx()), /what this money/);
  assert.throws(() => KPT.annualFinSave(state, { entry: { kind: 'Income', description: 'x', amount: 0, year: 2026 } }, ctx()), /more than RM 0/);
  assert.throws(() => KPT.annualFinSave(state, { entry: { kind: 'Gift', description: 'x', amount: 1, year: 2026 } }, ctx()), /money in/);
  assert.throws(() => KPT.annualFinSave(state, { entry: { kind: 'Income', description: 'x', amount: 1, date: '2026-02-31' } }, ctx()), /real date/);
  assert.throws(() => KPT.annualFinSave(state, { entry: { kind: 'Income', description: 'x', amount: 1, year: 2026, bookId: 'nope' } }, ctx()), /no longer exists/);
  const row = KPT.annualFinSave(state, { entry: { kind: 'Income', description: 'Fees', amount: 10, year: 2026 } }, ctx());
  const revision = state.revision;
  assert.throws(() => KPT.annualFinSave(state, { entry: { id: row.id, version: 9, kind: 'Income', description: 'Fees', amount: 11, year: 2026 } }, ctx()), /Conflict/);
  const edited = KPT.annualFinSave(state, { entry: { id: row.id, version: 1, kind: 'Income', description: 'Fees', amount: 11, year: 2026 } }, ctx());
  assert.equal(edited.version, 2);
  assert.equal(state.revision, revision + 1);
  KPT.annualFinRemove(state, { id: row.id, version: 2 }, ctx());
  assert.equal(state.annualFinance.length, 0);
  assert.throws(() => KPT.annualFinRemove(state, { id: row.id }, ctx()), /already removed/);
});

test('division assets list, filtered by year acquired', () => {
  const state = fixture();
  const tent = KPT.assetSave(state, { asset: { item: 'Tent', quantity: '2', yearAcquired: '2024' } }, ctx());
  KPT.assetSave(state, { asset: { item: 'Stretcher', quantity: 1, yearAcquired: 2027 } }, ctx());
  KPT.assetSave(state, { asset: { item: 'First aid box', quantity: '' } }, ctx());
  assert.throws(() => KPT.assetSave(state, { asset: { item: 'X', quantity: 0 } }, ctx()), /Quantity/);
  assert.throws(() => KPT.assetSave(state, { asset: { item: '', quantity: 1 } }, ctx()), /item name/);
  assert.deepEqual(KPT.annualFinanceStatement(state, 2026).assets.map(row => [row.item, row.quantity]), [['First aid box', 1], ['Tent', 2]]);
  const result = KPT.annualFinApply(state, { action: 'assetRemove', id: tent.id, version: 1 }, ctx());
  assert.equal(result.divisionAssets.length, 2);
  assert.throws(() => KPT.annualFinApply(state, { action: 'nope' }, ctx()), /Unknown/);
});

test('only Treasurer and Owner see the annual account', () => {
  const state = fixture();
  KPT.annualFinSave(state, { entry: { kind: 'Income', description: 'Fees', amount: 10, year: 2026 } }, ctx());
  KPT.assetSave(state, { asset: { item: 'Tent', quantity: 1 } }, ctx());
  assert.equal(KPT.projectForActor(state, { email: 't@example.com', treasurer: true }).annualFinance.length, 1);
  assert.equal(KPT.projectForActor(state, { email: 'o@example.com', owner: true }).divisionAssets.length, 1);
  assert.equal(KPT.projectForActor(state, { email: 'a@example.com', admin: true }).annualFinance, undefined);
  assert.equal(KPT.projectForActor(state, { email: 'ot@example.com' }).divisionAssets, undefined);
  assert.equal(JSON.stringify(KPT.projectPublic(state)).includes('annualFinance'), false);
  KPT.validateState(KPT.upgradeState(state));
});

test('works on live data saved before Annual Finance existed (no lists yet)', () => {
  const state = fixture();
  delete state.annualFinance;
  delete state.divisionAssets;
  const first = KPT.annualFinApply(state, { action: 'annualFinSave', entry: { kind: 'Income', description: 'Fees', amount: 10000, date: '2026-12-03' } }, ctx());
  assert.equal(first.annualFinance.length, 1);
  assert.deepEqual(first.divisionAssets, []);
  const other = fixture();
  delete other.annualFinance;
  delete other.divisionAssets;
  assert.deepEqual(KPT.annualFinApply(other, { action: 'assetSave', asset: { item: 'Tent', quantity: 1 } }, ctx()).annualFinance, []);
});
