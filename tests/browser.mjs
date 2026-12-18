import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.KPT_BROWSER_MODULE || 'playwright');
const results = path.resolve('test-results');
await fs.mkdir(results, { recursive: true });
let server;
if (!process.env.KPT_PREVIEW_URL) {
  server = spawn(process.execPath, [fileURLToPath(new URL('../scripts/serve.mjs', import.meta.url))], { env: { ...process.env, PORT: '4174' }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('error', reject); server.once('exit', code => { if (code) reject(new Error('Preview server could not start.')); }); });
}
const browser = await chromium.launch({ headless: true, ...(process.env.KPT_BROWSER_EXECUTABLE ? { executablePath: process.env.KPT_BROWSER_EXECUTABLE } : {}) });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const base = process.env.KPT_PREVIEW_URL || 'http://127.0.0.1:4174';
async function revealNav(page, selector) {
  // New UI V2 (2026-12-18): less-used pages live on the "More tools" page and the
  // application pages under "Applications"; on a phone the menu sits behind the bottom bar.
  await page.waitForFunction(() => document.querySelector('#navigation button'), null, { timeout: 30000 });
  const phone = await page.locator('#tabbar').isVisible().catch(() => false);
  const openSheet = async () => {
    if (await page.evaluate(() => document.body.classList.contains('nav-sheet-open'))) return;
    const old = page.locator('#tabbar [data-tab-more]');
    if (await old.count()) await old.click();
    else { await page.locator('#tabbar [data-tab="More"]').click(); await page.locator('#content [data-open-sheet]').click(); }
    await page.waitForTimeout(300);
  };
  const key = (selector.match(/data-nav="([^"]+)"/) || [])[1];
  if (key) {
    const direct = page.locator('#navigation [data-nav="' + key + '"]').first();
    if (await direct.count()) {
      if (phone) {
        const tab = page.locator('#tabbar [data-tab="' + key + '"]');
        if (await tab.count()) return tab.first();
        await openSheet();
      }
      return direct;
    }
    const parent = page.locator('#navigation [data-nav-children~="' + key + '"]').first();
    if (await parent.count()) {
      const parentKey = await parent.getAttribute('data-nav');
      const tab = page.locator('#tabbar [data-tab="' + parentKey + '"]');
      if (phone && await tab.count()) await tab.first().click();
      else { if (phone) await openSheet(); await parent.click(); }
      await page.waitForTimeout(300);
      const inner = page.locator('#content [data-action="navigate"][data-id="' + key + '"]').first();
      if (await inner.count()) return inner;
      return phone && await tab.count() ? tab.first() : parent;
    }
  }
  if (phone) await openSheet();
  await page.waitForTimeout(150);
  return page.locator(selector).first();
}
async function navigate(view) {
  await (await revealNav(page, '[data-nav="' + view + '"]')).click();
}
async function saveRecord() { await page.locator('#record-form button[type="submit"]').click(); await page.waitForFunction(() => !document.querySelector('#editor').open); }
try {
  await page.goto(base);
  await page.locator('#query').fill('Sample Member 001');
  await page.locator('#search-button').click();
  await page.getByRole('heading', { name: '1 member found', exact: true }).waitFor();
  assert.equal(await page.locator('.member-card').count(), 1);
  assert.equal(await page.locator('#search-mode').count(), 0);
  await page.screenshot({ path: path.join(results, 'public-desktop.png'), fullPage: true });
  await page.locator('#query').fill('010010');
  await page.locator('#search-button').click();
  await page.locator('.member-card .pill').filter({ hasText: 'Graduated' }).waitFor();
  await page.setViewportSize({ width: 375, height: 812 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: path.join(results, 'public-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/admin.html?mode=admin&view=Overview');
  await page.locator('.home-stats').waitFor();
  assert.match(await page.locator('.home-stats').textContent(), /of 500 on record/);
  await page.screenshot({ path: path.join(results, 'admin-desktop.png'), fullPage: true });
  assert.equal(await page.locator('#navigation [data-nav="Phase"], [data-id="Phase"]').count(), 0, 'Phase page removed');
  await navigate('Members');
  await page.locator('[data-action="add"][data-table="Members"]').click();
  await page.locator('#field-name').fill('Browser Test Student');
  await page.locator('#field-ic').fill('000000-01-0999');
  await page.locator('#field-form').selectOption('Form 1');
  await saveRecord();
  await page.locator('#filter').fill('Browser Test Student');
  await page.locator('.member-card', { hasText: 'Browser Test Student' }).waitFor();
  assert.equal(await page.locator('.member-list .member-card').count(), 1);
  await page.locator('[data-action="edit"]').click();
  await page.locator('#field-sjamId').fill('000999');
  await saveRecord();
  await page.locator('.member-card', { hasText: '000999' }).waitFor();
  assert.equal(await page.locator('.member-card', { hasText: '000999' }).count(), 1);
  // Annual Duty is no longer in the sidebar; it opens from a button on Duty Record.
  assert.equal(await page.locator('[data-nav="Duty"]').count(), 0);
  await navigate('DutyRecord');
  await page.locator('[data-action="navigate"][data-id="Duty"]').click();
  // Annual Duty keeps the Duty Record tab row; it is just the active tab.
  await page.locator('.duty-tabs-annual .duty-annual-chip.active').waitFor();
  assert.equal(await page.locator('.duty-tabs-annual [data-action="dutyTab"]').count(), 5);
  assert.equal(await page.locator('[data-nav="DutyRecord"].active').count(), 1);
  await page.locator('#filter').fill('Browser Test Student');
  await page.locator('[data-action="duty"]').click();
  await page.locator('#field-hours').fill('60');
  await saveRecord();
  await page.getByRole('cell', { name: '60', exact: true }).waitFor();
  await page.locator('.duty-tabs-annual [data-action="dutyTab"][data-id="log"]').click();
  await page.locator('[data-duty-tab="log"].active').waitFor();
  await page.locator('#duty-ev-activity').waitFor();
  await page.locator('[data-action="navigate"][data-id="Duty"]').click();
  await page.locator('.duty-tabs-annual .duty-annual-chip.active').waitFor();
  await navigate('Activities');
  await page.locator('[data-action="add"]').click();
  await page.locator('#field-name').fill('Browser Combined Activity');
  await page.locator('#field-date').fill('2026-10-08');
  await page.locator('input[name="tags"][value="Inspection"]').check();
  await page.locator('input[name="tags"][value="Exam"]').check();
  await page.locator('#field-examType').selectOption('BFA (New)');
  await saveRecord();
  await page.locator('#filter').fill('Browser Combined Activity');
  await page.locator('[data-action="attendance"]').click();
  await page.locator('.roster label').filter({ hasText: 'Browser Test Student' }).locator('input').check();
  await page.locator('#attendance-form button[type="submit"]').click();
  await page.waitForFunction(() => !document.querySelector('#editor').open);
  await navigate('Exams');
  await page.locator('#filter').fill('Browser Test Student');
  await page.getByRole('cell', { name: 'Pending', exact: true }).waitFor();
  await page.locator('[data-action="edit"]').click();
  assert.equal(await page.locator('#field-attended').isChecked(), true);
  assert.equal(await page.locator('#field-attended').isDisabled(), true);
  await page.locator('#field-result').selectOption('Fail');
  await saveRecord();
  await page.getByRole('cell', { name: 'Fail', exact: true }).waitFor();
  await navigate('Awards');
  await page.locator('[data-action="add"]').click();
  await page.locator('#field-memberId').selectOption({ label: 'Browser Test Student · 000999' });
  await page.locator('#field-catalogId').selectOption({ label: 'Probadge · Knowledge of the Order of St. John · Category 0' });
  await page.locator('#field-date').fill('2026-10-08');
  await saveRecord();
  await navigate('Import');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('.import-export summary').click();
  await page.locator('[data-action="export"]').click();
  const download = await downloadPromise;
  const exportedPath = path.join(results, 'roundtrip.xlsx');
  await download.saveAs(exportedPath);
  await page.locator('#excel-file').setInputFiles(exportedPath);
  await page.locator('[data-action="previewImport"]').click();
  await page.locator('.import-result .import-tally', { hasText: /0\s+(rows ready|行没问题)/ }).waitFor();
  assert.match(await page.locator('.import-result .import-tally').innerText(), /0\s+(rows with problems|行有问题)/);
  await navigate('Members');
  await page.locator('#filter').fill('Browser Test Student');
  // List masks IC and has no inline Delete; View shows full IC + Delete.
  await page.locator('.member-card', { hasText: 'IC 000000-01-****' }).waitFor();
  assert.equal(await page.locator('.member-list', { hasText: '000000-01-0999' }).count(), 0);
  assert.equal(await page.locator('#content [data-action="delete"]').count(), 0);
  await page.locator('#content [data-action="detail"]').first().click();
  await page.locator('#editor').getByText('000000-01-0999', { exact: true }).waitFor();
  page.once('dialog', dialog => dialog.accept('wrong'));
  await page.locator('#editor [data-action="delete"][data-table="Members"]').click();
  await page.getByText('Delete cancelled: confirmation text did not match.', { exact: true }).waitFor();
  page.once('dialog', dialog => dialog.accept('DELETE'));
  await page.locator('#editor [data-action="delete"][data-table="Members"]').click();
  await page.locator('#notice', { hasText: /Moved to Recycle Bin\.|Record moved to Recycle Bin\./ }).waitFor();
  await navigate('Trash');
  await page.getByRole('cell', { name: /Members · Browser Test Student/ }).waitFor();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('[data-action="restoreTrash"]').click();
  await page.getByText('Record restored from Recycle Bin.', { exact: true }).waitFor();
  await navigate('Members');
  await page.locator('#filter').fill('Browser Test Student');
  await page.locator('.member-card', { hasText: 'Browser Test Student' }).waitFor();
  await navigate('Settings');
  await page.locator('[data-action="backup"]').click();
  await page.getByText(/Private backup created/).waitFor();
  await page.locator('[data-action="listBackups"]').click();
  await page.locator('[data-action="restore"]').first().waitFor();
  assert.equal(await page.locator('#backup-list a', { hasText: 'Download' }).count() > 0, true);
  page.once('dialog', dialog => dialog.accept('RESTORE'));
  await page.locator('[data-action="restore"]').first().click();
  await page.getByText(/Records saved/).waitFor();
  await page.setViewportSize({ width: 375, height: 812 });
  await navigate('Overview');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: path.join(results, 'admin-mobile.png'), fullPage: true });
  assert.deepEqual(errors, []);
  console.log('Browser checks passed: public search, alumni, mobile widths, member CRUD, Duty, multi-tag attendance, linked exams, awards, Excel round trip, Recycle Bin and backup restore.');
} catch (error) {
  await page.screenshot({ path: path.join(results, 'failure.png'), fullPage: true });
  console.error(await page.locator('body').innerText());
  throw error;
} finally { await browser.close(); if (server) server.kill(); }
