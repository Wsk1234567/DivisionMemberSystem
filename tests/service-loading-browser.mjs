import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.KPT_BROWSER_MODULE || 'playwright');
const server = spawn(process.execPath, [fileURLToPath(new URL('../scripts/serve.mjs', import.meta.url))], { env: { ...process.env, PORT: '4198' }, stdio: ['ignore', 'pipe', 'pipe'] });
let browser;
try {
  await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('error', reject); server.once('exit', code => reject(new Error('Preview server stopped: ' + code))); });
  browser = await chromium.launch({ headless: true, ...(process.env.KPT_BROWSER_EXECUTABLE ? { executablePath: process.env.KPT_BROWSER_EXECUTABLE } : {}) });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('http://127.0.0.1:4198/admin.html?mode=admin&view=Members');
  await page.waitForFunction(() => window.KPTServiceUI && window.KPTTransport);
  for (const awardType of ['ServiceStripeStar', 'SpecialServiceShield']) {
    await page.evaluate(type => {
      document.querySelector('#qa-service')?.remove();
      const container = document.createElement('section');
      container.id = 'qa-service';
      document.body.appendChild(container);
      window.KPTServiceUI.renderAdminPanel(container, {
        call: request => {
          if (request.action !== 'serviceList') throw new Error('Only read-only list requests are allowed in this test.');
          return new Promise((resolve, reject) => {
            window.rejectServiceRead = () => reject(new Error('Fictional network failure'));
            window.resolveServiceRead = () => resolve({ applications: [], batches: [], unreadCount: 0 });
          });
        }
      }, { owner: true, admin: true, members: [], awardType: type });
    }, awardType);
    const panel = page.locator('#qa-service');
    await panel.locator('#svc-admin').waitFor();
    await panel.locator('#svc-admin-notice').filter({ hasText: /正在读取申请|Loading applications/ }).waitFor();
    assert.ok((await panel.innerText()).length > 100);
    await page.evaluate(() => window.rejectServiceRead());
    await panel.locator('#svc-admin-notice').filter({ hasText: 'Fictional network failure' }).waitFor();
    assert.equal(await panel.locator('[data-svc-reload]').isVisible(), true);
    await panel.locator('[data-svc-reload]').click();
    await panel.locator('#svc-admin-notice').filter({ hasText: /正在读取申请|Loading applications/ }).waitFor();
    await page.evaluate(() => window.resolveServiceRead());
    await page.waitForFunction(() => document.querySelector('#qa-service #svc-admin-notice')?.textContent === '');
    assert.equal(await panel.locator('#svc-admin').isVisible(), true);
  }
  assert.deepEqual(errors, []);
  console.log('Service loading checks passed: Stripe/Star and SSS render before data arrives, show read errors and recover through Reload. Fictional local data only.');
} finally {
  if (browser) await browser.close();
  server.kill();
}
