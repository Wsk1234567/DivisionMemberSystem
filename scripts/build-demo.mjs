// Builds the presentation demo site into build/demo/ (never into dist/, never published
// by GitHub Pages). Run after `npm run build`:
//   DEMO_EMAIL=someone@example.com npm run build:demo
// Fictional data only; the login password is a Cloudflare secret typed at deploy time.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'build/demo');
const site = path.join(out, 'public');
const at = name => path.join(site, name);
const read = name => fs.readFile(name, 'utf8');
const swap = (text, from, to, label) => { const next = text.replaceAll(from, to); if (next === text) throw new Error('Demo build: nothing to replace for ' + (label || from)); return next; };
const edit = async (name, change) => fs.writeFile(at(name), change(await read(at(name))));

const templates = require('../src/demo/templates.cjs');
const demo = require('../src/demo/fixture.cjs');
globalThis.XLSX = require('../vendor/xlsx.full.min.js');
globalThis.KPT = require('../src/domain.js');

await fs.rm(out, { recursive: true, force: true });
await fs.cp(path.join(root, 'preview'), site, { recursive: true });
await fs.rm(at('demo-public.json'));

// ---- Data
const letterSource = await read(path.join(root, 'src/letter-pdf.js'));
const boxes = new Function('return ' + letterSource.match(/const PROMO_ADM2_LAYOUT = (\{[\s\S]*?\n  \});/)[1])().boxes;
const { state, files, counter } = demo.build({ samplePdf: await templates.samplePdf() });
await fs.writeFile(at('demo-private.json'), JSON.stringify({ state, files, counter, letterTemplates: await templates.letterTemplates(boxes) }));
await fs.writeFile(at('demo-promotion.json'), JSON.stringify(demo.promotion(state)));
await fs.writeFile(at('finance-templates.js'), 'globalThis.KPTFinanceTemplates = ' + JSON.stringify(await templates.financeTemplates()) + ';\n');

// ---- Sample Excel for the import page: three good rows, three with a mistake on purpose
const info = require('../src/workbook.js').templateInfo('Members');
const people = [
  { name: 'Sample 101', sjamId: 'PH00-000101', ic: '130203-00-0101', race: 'Cina', form: 'Form 1', joined: '2026-12-01', status: 'Active' },
  { name: 'Sample 102', sjamId: 'PH00-000102', ic: '130304-00-0102', race: 'Melayu', form: 'Form 1', joined: '2026-12-01', status: 'Active' },
  { name: 'Sample 103', sjamId: '', ic: '120405-00-0103', race: 'India', form: 'Form 2', joined: '2026-12-01', status: 'Active' },
  { name: '', sjamId: 'PH00-000104', ic: '120506-00-0104', race: 'Cina', form: 'Form 2', joined: '2026-12-01', status: 'Active' },
  { name: 'Sample 105', sjamId: 'PH00-000001', ic: '110607-00-0105', race: 'Cina', form: 'Form 3', joined: '2026-12-01', status: 'Active' },
  { name: 'Sample 106', sjamId: 'PH00-000106', ic: '110708-00-0106', race: 'Melayu', form: 'Tingkatan 3', joined: '2026-12-01', status: 'Active' }
];
const zip = require('../src/finance-workbook.js');
const book = await zip.readZip(Buffer.from(require('../src/workbook.js').createStyledBytes(state, true, null, { table: 'Members' })));
let rows = new TextDecoder().decode(book.get('xl/worksheets/sheet1.xml'));
people.forEach((person, r) => info.columns.forEach((column, c) => {
  const cell = '<c r="' + String.fromCharCode(65 + c) + (info.dataStartRow + r) + '"';
  const at = rows.indexOf('<v></v>', rows.indexOf(cell));
  rows = rows.slice(0, at) + '<v>' + person[column.field] + '</v>' + rows.slice(at + 7);
}));
book.set('xl/worksheets/sheet1.xml', new TextEncoder().encode(rows));
await fs.writeFile(at('sample-import-members.xlsx'), await zip.writeZip(book));

// ---- Pages: demo-site.js first, no Google script, no live addresses
const { organization, region } = JSON.parse(await read(path.join(root, 'config.public.json')));
await fs.writeFile(at('config.js'), 'window.KPT_CONFIG = ' + JSON.stringify({ organization, region, publicSiteUrl: 'index.html', firebaseAuthEnabled: true, demo: true }) + ';\n');
await fs.copyFile(path.join(root, 'src/demo/demo-site.js'), at('demo-site.js'));
await fs.appendFile(at('styles.css'), await read(path.join(root, 'src/demo/demo-site.css')));
const first = '<script src="demo-site.js"></script>';
const LIVE_SITE = 'https://wsk1234567.github.io/DivisionMemberSystem/';
await edit('admin.html', html => swap(swap(html, '<script src="https://accounts.google.com/gsi/client" async defer></script>', '', 'Google script'), '<meta charset="utf-8">', '<meta charset="utf-8">' + first));
await edit('index.html', html => html.replace(/<meta charset="utf-8">/i, tag => tag + first));
await edit('admin.js', code => {
  code = swap(code, LIVE_SITE, 'index.html');
  // Owner 2026-12-29: the demo's admin side has no Duty Record, and nobody sees the Activity
  // workspace (OC / OS / OT). Duty In Charge keeps its own page, reached with "View as".
  code = swap(code, "['Duty', 'Duty'], ['DutyRecord', 'Duty Record'], ['Awards'", "['Awards'", 'admin Duty Record');
  code = swap(code, "if (user.dutyInCharge) items.push(['duty', 'Duty Record']);", '', 'Duty Record in the workspace menu');
  code = swap(code, "if (!isOcOnly()) items.push(['portal', t('mode.Home')]);", '', 'activity Home in the workspace menu');
  code = swap(code, "if (requested === 'portal') return 'portal';", '', 'activity Home address');
  code = swap(code, "if (requested === 'duty' && user.dutyInCharge) return 'duty';", '', 'Duty Record address');
  code = swap(code, "if (user.oc && user.dutyInCharge) items.push(['oc', t('brand.ActivityWorkspace')]);", '', 'Activity workspace in the workspace menu');
  code = swap(code, "if (requested === 'oc' && user.oc) return 'oc';", '', 'Activity workspace address');
  code = swap(code, " + button('OC shell', 'demoRole', 'oc') + button('OS shell', 'demoRole', 'os') + button('OT shell', 'demoRole', 'ot')", '', 'OC / OS / OT buttons');
  return swap(code, 'Treasurer / Admin / Owner / OC / OS / OT shells', 'Treasurer / Admin / Owner shells');
});
await edit('public.js', code => {
  code = swap(swap(code, LIVE_SITE, 'index.html'), /https:\/\/firestore\.googleapis\.com[^']*/g, 'about:blank', 'Firestore URL');
  [['2026-12-20', '2026-11-30'], ['2026-12-14', '2026-11-24'], ['2026-12-08', '2026-11-18'], ["date: '2026-11-30', title: 'Uniform", "date: '2026-11-10', title: 'Uniform"], ['run every Saturday in January', 'run this Saturday and Sunday']].forEach(([from, to]) => { code = swap(code, from, to); });
  return code;
});

await edit('letter-pdf.js', code => code.replace(/^\s*\/\/ "TAN ZHE.*$/m, ''));

// ---- NCO Promotion: same pages and code, with a browser-only stand-in for Firebase
await fs.copyFile(path.join(root, 'src/demo/demo-firebase.js'), at('demo-firebase.js'));
for (const name of ['promotion.js', 'promotion-owner.js']) {
  await fs.copyFile(path.join(root, 'src', name), at(name));
  await edit(name, code => code.replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[^']+|\.\/promotion-firebase\.js/g, './demo-firebase.js'));
}
for (const name of ['promotion.html', 'promotion-owner.html']) {
  await fs.copyFile(path.join(root, 'src', name), at(name));
  await edit(name, html => html.replace('<meta charset="utf-8">', '<meta charset="utf-8">' + first + '<style>#login,#logout{display:none}.owner-head #reload{position:static;width:auto;padding:8px 16px;font-size:.9rem}</style>').replace('Tan Zhe Zhe', 'Sample 050'));
}

// ---- Nothing in the package may point at the live system
const forbidden = /tccd-942b9|script\.google\.com\/macros|workers\.dev|firestore\.googleapis|gstatic\.com|wsk1234567|"apiKey"|apiKey:/i;
for (const name of await fs.readdir(site)) {
  if (!/\.(js|html|json|css)$/.test(name) || /^(xlsx|pdf-lib)/.test(name)) continue;
  const hit = (await read(at(name))).match(forbidden);
  if (hit) throw new Error('Demo build: ' + name + ' still contains ' + hit[0]);
}

// ---- Worker
await fs.copyFile(path.join(root, 'src/demo/worker.mjs'), path.join(out, 'worker.mjs'));
await fs.writeFile(path.join(out, 'wrangler.jsonc'), JSON.stringify({
  name: 'tccd-demo', main: 'worker.mjs', compatibility_date: '2026-11-29', workers_dev: true,
  assets: { directory: './public', binding: 'ASSETS', run_worker_first: true, html_handling: 'none', not_found_handling: 'none' },
  vars: { DEMO_EMAIL: process.env.DEMO_EMAIL || 'demo@example.com' }
}, null, 2) + '\n');
console.log('Built demo site: build/demo/');
