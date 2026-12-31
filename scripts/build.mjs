import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const domain = require('../src/domain.js');
const demo = require('../src/demo-data.js');
const read = name => fs.readFile(path.join(root, name), 'utf8');
const write = async (name, value) => { const target = path.resolve(root, name); if (!target.startsWith(root + path.sep)) throw new Error('Output is outside the project.'); await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, value); };
const config = JSON.parse(await read('config.public.json'));
const publicKeys = ['organization', 'region', 'publicApiUrl', 'adminUrl', 'publicSiteUrl', 'googleClientId', 'firebaseAuthEnabled', 'firebasePublicEnabled', 'fastApiUrl'];
for (const key of ['firebaseAuthEnabled', 'firebasePublicEnabled']) if (config[key] != null && typeof config[key] !== 'boolean') throw new Error(key + ' must be a boolean.');
if (config.fastApiUrl && (!/^https:\/\/[a-z0-9.-]+\/api$/.test(config.fastApiUrl) || !config.firebaseAuthEnabled || !config.firebasePublicEnabled)) throw new Error('Fast data requires an HTTPS /api URL, Firebase sign-in and the Firestore public directory.');
if (Object.keys(config).some(key => !publicKeys.includes(key))) throw new Error('Public config has unsupported fields. Never add credentials.');
for (const key of ['adminUrl', 'publicApiUrl']) if (config[key] && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(config[key])) throw new Error('Use a Google /exec deployment URL for ' + key);
if (config.publicSiteUrl && !/^https:\/\/[\w.-]+\.github\.io\//.test(config.publicSiteUrl)) throw new Error('Use the GitHub Pages https URL for publicSiteUrl.');
if (config.googleClientId && !/\.apps\.googleusercontent\.com$/.test(config.googleClientId)) throw new Error('googleClientId must be a Google OAuth client id.');
execFileSync(process.execPath, ['scripts/build-finance-templates.cjs'], { cwd: root, stdio: 'inherit' });
const style = await read('src/styles.css');
const domainCode = await read('src/domain.js');
const workbook = await read('src/workbook.js');
const financeWorkbook = await read('src/finance-workbook.js');
const financePdf = await read('src/finance-pdf.js');
const financeTemplates = await read('src/finance-templates.js');
const admin = await read('src/admin.js');
const telegramBackend = await read('apps-script/admin/Telegram.gs');
const serviceBackend = await read('apps-script/admin/ServiceApplications.gs');
const dutyBackend = await read('apps-script/admin/DutyRecords.gs');
const firestoreBackend = await read('apps-script/admin/FirestoreStore.gs');
const firebaseIdentity = await read('apps-script/admin/FirebaseIdentity.gs');
const serviceUi = await read('src/service-ui.js');
const servicePdf = await read('src/service-pdf.js');
const dutyPdf = await read('src/duty-pdf.js');
const dutyRecordUi = await read('src/duty-record-ui.js');
const letterPdf = await read('src/letter-pdf.js');
const letterUi = await read('src/letter-tools-ui.js');
const annualDoc = await read('src/annual-finance-doc.js');
const annualUi = await read('src/annual-finance-ui.js');
const letterhead = await read('src/letterhead.js');
const bf18 = await read('src/bf18.js');
const bf1 = await read('src/bf1.js');
const announcementsUi = await read('src/announcements-ui.js');
const serviceTemplates = JSON.stringify({
  ...JSON.parse(await read('src/service-pdf-templates.json')),
  ...JSON.parse(await read('src/sss-pdf-templates.json'))
});
const pdfLibrary = await read('vendor/pdf-lib.min.js');
const pdfHash = crypto.createHash('sha256').update(pdfLibrary).digest('hex');
if (pdfHash !== (await read('vendor/PDF-SHA256.txt')).trim().split(/\s+/)[0]) throw new Error('PDF vendor checksum mismatch.');
const i18n = await read('src/i18n.js');
const brand = await read('src/brand.js');
const activityIntro = await read('src/activity-intro.js');
const library = await read('vendor/xlsx.full.min.js');
const libraryHash = crypto.createHash('sha256').update(library).digest('hex');
const expectedHash = (await read('vendor/SHA256.txt')).trim();
if (libraryHash !== expectedHash || !library.includes('0.20.3')) throw new Error('Excel vendor library checksum/version mismatch.');
const adminTemplate = await read('src/admin.html');
const inline = code => '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script>';
const transport = (await read('src/transport.js')).replace("'__PUBLIC_URL__'", JSON.stringify(config.publicSiteUrl || ''));
const assetVersion = crypto.createHash('sha256')
  .update([style, brand, domainCode, workbook, financeTemplates, financeWorkbook, financePdf, admin, transport, serviceUi, servicePdf, dutyPdf, dutyRecordUi, letterPdf, letterhead, letterUi, annualDoc, annualUi, bf18, bf1, announcementsUi, serviceTemplates, pdfHash, JSON.stringify(config)].join('\n'))
  .digest('hex')
  .slice(0, 12);
const versionedScript = name => '<script src="' + name + '?v=' + assetVersion + '"></script>';
const configScript = '<script>window.KPT_CONFIG = ' + JSON.stringify(config).replace(/</g, '\\u003c') + ';</script>';
const productionAdmin = adminTemplate.replace('__STYLE__', () => '<style>' + style + '</style>').replace('__CONFIG__', () => configScript).replace('__LIBRARY__', () => inline(library)).replace('__DOMAIN__', () => inline(domainCode)).replace('__WORKBOOK__', () => inline(workbook)).replace('__FINANCETPL__', () => inline(financeTemplates)).replace('__FINANCEWB__', () => inline(financeWorkbook)).replace('__FINANCEPDF__', () => inline(financePdf)).replace('__TRANSPORT__', () => inline(brand) + inline(i18n) + inline(activityIntro) + inline(transport)).replace('__ADMIN__', () => inline(pdfLibrary) + inline('window.SERVICE_PDF_TEMPLATES = ' + serviceTemplates.replace(/</g, '\\u003c') + ';') + inline(servicePdf) + inline(serviceUi) + inline(dutyPdf) + inline(dutyRecordUi) + inline(letterPdf) + inline(letterhead) + inline(letterUi) + inline(annualDoc) + inline(annualUi) + inline(bf18) + inline(bf1) + inline(announcementsUi) + inline(admin));
const previewAdmin = adminTemplate.replace('__STYLE__', '<link rel="stylesheet" href="styles.css">').replace('__CONFIG__', '<script src="config.js"></script>').replace('__LIBRARY__', '<script src="xlsx.full.min.js"></script>').replace('__DOMAIN__', '<script src="domain.js"></script>').replace('__WORKBOOK__', '<script src="workbook.js"></script>').replace('__FINANCETPL__', '<script src="finance-templates.js"></script>').replace('__FINANCEWB__', '<script src="finance-workbook.js"></script>').replace('__FINANCEPDF__', '<script src="finance-pdf.js"></script>').replace('__TRANSPORT__', '<script src="brand.js"></script><script src="i18n.js"></script><script src="activity-intro.js"></script><script src="demo-transport.js"></script>').replace('__ADMIN__', '<script src="pdf-lib.min.js"></script><script src="service-pdf-templates.js"></script><script src="service-pdf.js"></script><script src="service-ui.js"></script><script src="duty-pdf.js"></script><script src="duty-record-ui.js"></script><script src="letter-pdf.js"></script><script src="letterhead.js"></script><script src="letter-tools-ui.js"></script><script src="annual-finance-doc.js"></script><script src="annual-finance-ui.js"></script><script src="bf18.js"></script><script src="bf1.js"></script><script src="announcements-ui.js"></script><script src="admin.js"></script>');
const githubAdmin = adminTemplate.replace('__STYLE__', '<link rel="stylesheet" href="styles.css?v=' + assetVersion + '">').replace('__CONFIG__', versionedScript('config.js')).replace('__LIBRARY__', versionedScript('xlsx.full.min.js')).replace('__DOMAIN__', versionedScript('domain.js')).replace('__WORKBOOK__', versionedScript('workbook.js')).replace('__FINANCETPL__', versionedScript('finance-templates.js')).replace('__FINANCEWB__', versionedScript('finance-workbook.js')).replace('__FINANCEPDF__', versionedScript('finance-pdf.js')).replace('__TRANSPORT__', versionedScript('brand.js') + versionedScript('i18n.js') + versionedScript('activity-intro.js') + versionedScript('transport.js')).replace('__ADMIN__', versionedScript('pdf-lib.min.js') + versionedScript('service-pdf-templates.js') + versionedScript('service-pdf.js') + versionedScript('service-ui.js') + versionedScript('duty-pdf.js') + versionedScript('duty-record-ui.js') + versionedScript('letter-pdf.js') + versionedScript('letterhead.js') + versionedScript('letter-tools-ui.js') + versionedScript('annual-finance-doc.js') + versionedScript('annual-finance-ui.js') + versionedScript('bf18.js') + versionedScript('bf1.js') + versionedScript('announcements-ui.js') + versionedScript('admin.js'));
for (const dir of ['dist', 'preview']) {
  if (dir === 'dist') {
    await write(dir + '/firebase-admin-auth.js', await read('src/firebase-admin-auth.js'));
    for (const name of ['promotion.html', 'promotion.js', 'promotion-firebase.js', 'promotion-owner.html', 'promotion-owner.js']) {
      await write(dir + '/' + name, await read('src/' + name));
    }
  }
  const serviceScripts = (dir === 'preview' ? '<script src="domain.js"></script><script src="demo-transport.js"></script>' : versionedScript('transport.js')) + versionedScript('service-ui.js');
  await write(dir + '/index.html', (await read('src/public.html')).replace('__SERVICE_SCRIPTS__', serviceScripts));
  await write(dir + '/public.js', await read('src/public.js'));
  await write(dir + '/styles.css', style);
  await write(dir + '/config.js', 'window.KPT_CONFIG = ' + JSON.stringify(dir === 'preview' ? { ...config, demo: true } : config).replace(/</g, '\\u003c') + ';\n');
  await write(dir + '/pdf-lib.min.js', pdfLibrary);
  await write(dir + '/service-ui.js', serviceUi);
  await write(dir + '/service-pdf.js', servicePdf);
  await write(dir + '/service-pdf-templates.json', serviceTemplates);
  await write(dir + '/service-pdf-templates.js', 'window.SERVICE_PDF_TEMPLATES = ' + serviceTemplates.replace(/</g, '\\u003c') + ';\n');
}
// Step-by-step manuals (fictional data only) for the "?" button on each admin page.
for (const dir of ['dist', 'preview']) {
  await fs.mkdir(path.join(root, dir, 'manuals'), { recursive: true });
  for (const name of (await fs.readdir(path.join(root, 'src/manuals'))).filter(name => /^\d\d_[A-Za-z0-9_]+\.pdf$/.test(name))) await fs.copyFile(path.join(root, 'src/manuals', name), path.join(root, dir, 'manuals', name));
}
// Public homepage art (logo, capybara, badges, Plus Jakarta Sans + its OFL licence).
for (const dir of ['dist', 'preview']) {
  await fs.mkdir(path.join(root, dir, 'home'), { recursive: true });
  for (const name of (await fs.readdir(path.join(root, 'src/home'))).filter(name => /^[a-z0-9-]+\.(svg|webp|woff2)$|^OFL\.txt$/.test(name))) await fs.copyFile(path.join(root, 'src/home', name), path.join(root, dir, 'home', name));
}
await write('dist/.nojekyll', '');
await write('dist/admin.html', githubAdmin.replace(versionedScript('admin.js'), versionedScript('firebase-admin-auth.js') + versionedScript('admin.js')));
for (const file of ['domain.js', 'workbook.js', 'finance-templates.js', 'finance-workbook.js', 'finance-pdf.js', 'admin.js', 'transport.js', 'i18n.js', 'brand.js', 'activity-intro.js', 'duty-pdf.js', 'duty-record-ui.js', 'letter-pdf.js', 'letterhead.js', 'letter-tools-ui.js', 'annual-finance-doc.js', 'annual-finance-ui.js', 'bf18.js', 'bf1.js', 'announcements-ui.js']) await write('dist/' + file, await read('src/' + file));
await write('dist/xlsx.full.min.js', library);
await write('preview/admin.html', previewAdmin);
for (const file of ['domain.js', 'workbook.js', 'finance-templates.js', 'finance-workbook.js', 'finance-pdf.js', 'admin.js', 'demo-transport.js', 'i18n.js', 'brand.js', 'activity-intro.js', 'duty-pdf.js', 'duty-record-ui.js', 'letter-pdf.js', 'letterhead.js', 'letter-tools-ui.js', 'annual-finance-doc.js', 'annual-finance-ui.js', 'bf18.js', 'bf1.js', 'announcements-ui.js']) await write('preview/' + file, await read('src/' + file));
await write('preview/xlsx.full.min.js', library);
const fixture = demo.fixture(500, 2022, 2026);
domain.validateState(fixture);
await write('preview/demo-private.json', JSON.stringify(fixture));
await write('preview/demo-public.json', JSON.stringify(domain.projectPublic(fixture)));
await write('build/apps-script/admin/Admin.html', productionAdmin);
await write('build/apps-script/admin/Domain.gs', domainCode);
for (const project of ['admin', 'public']) for (const file of ['Code.gs', 'appsscript.json']) await write('build/apps-script/' + project + '/' + file, await read('apps-script/' + project + '/' + file));
await write('build/apps-script/admin/Code.gs', (await read('apps-script/admin/Code.gs')) + '\n' + firestoreBackend + '\n' + firebaseIdentity + '\n' + serviceBackend + '\n' + dutyBackend + '\n' + telegramBackend);
const approvedFiles = ['.nojekyll', 'config.js', 'index.html', 'public.js', 'styles.css', 'admin.html', 'domain.js', 'workbook.js', 'finance-templates.js', 'finance-workbook.js', 'finance-pdf.js', 'admin.js', 'transport.js', 'i18n.js', 'brand.js', 'activity-intro.js', 'xlsx.full.min.js', 'pdf-lib.min.js', 'service-ui.js', 'service-pdf.js', 'service-pdf-templates.json', 'service-pdf-templates.js', 'duty-pdf.js', 'duty-record-ui.js', 'letter-pdf.js', 'letterhead.js', 'letter-tools-ui.js', 'annual-finance-doc.js', 'annual-finance-ui.js', 'bf18.js', 'bf1.js', 'announcements-ui.js'];
const publicFiles = await fs.readdir(path.join(root, 'dist'));
for (const retired of ['member-direct.js', 'member-direct-store.js']) {
  if (publicFiles.includes(retired)) {
    await fs.unlink(path.join(root, 'dist', retired));
    publicFiles.splice(publicFiles.indexOf(retired), 1);
  }
}
approvedFiles.push('manuals', 'home', 'promotion.html', 'promotion.js', 'promotion-firebase.js', 'promotion-owner.html', 'promotion-owner.js', 'firebase-admin-auth.js');
for (const name of ['fast-data-worker.mjs', 'fast-data-store.mjs', 'fast-data-core.mjs', 'fast-data-google.mjs', 'domain.js']) await write('build/fast-data/' + name, await read('src/' + name));
await write('build/fast-data/wrangler.jsonc', JSON.stringify({ name: 'tccd-fast-data', main: 'fast-data-worker.mjs', compatibility_date: '2026-11-29', keep_vars: true, vars: { FIRESTORE_PROJECT_ID: 'tccd-942b9', ALLOWED_ORIGIN: 'https://wsk1234567.github.io' } }, null, 2));
if (publicFiles.some(name => !approvedFiles.includes(name))) throw new Error('Unexpected file in public dist. Review before publishing.');
console.log('Built TCCD public+admin site, preview, and Apps Script packages.');
console.log('GitHub Pages: dist/ | Preview: preview/ | Apps Script: build/apps-script/');
