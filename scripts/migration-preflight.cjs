const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const KPT = global.KPT = require('../src/domain.js');
global.XLSX = require('../vendor/xlsx.full.min.js');
const Workbook = require('../src/workbook.js');

function inspectMembers(bytes) {
  const parsed = Workbook.parse(bytes, { table: 'Members' });
  if (parsed.errors.length) throw new Error('Excel validation failed at rows: ' + parsed.errors.map(row => row.row).join(', '));
  if (!parsed.workbook.Members?.length) throw new Error('No members found.');
  const state = KPT.empty();
  state.Catalog = [];
  state.Members = parsed.workbook.Members.map((row, index) => {
    if (!row.id || !Number.isInteger(Number(row.version)) || Number(row.version) < 1) {
      throw new Error('An existing internal ID and positive version are required at member row ' + (index + 1));
    }
    return KPT.normalize('Members', row);
  });
  state.sequence = Math.max(0, ...state.Members.filter(row => /^STU-\d+$/.test(row.id)).map(row => Number(row.id.slice(4))));
  try { KPT.validateState(state); }
  catch { throw new Error('Member validation failed. Check duplicate IDs, IC, SJAM ID, dates and field values locally.'); }
  const statuses = {};
  state.Members.forEach(row => { statuses[row.status] = (statuses[row.status] || 0) + 1; });
  return {
    state,
    summary: {
      count: state.Members.length,
      sourceSha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      statuses,
      missingSjamId: state.Members.filter(row => !row.sjamId).length,
      missingIc: state.Members.filter(row => !row.ic).length,
      preservedIds: true,
      preservedVersions: true,
      otherTablesMigrated: false,
      annualEnrolmentsInSource: false,
      permissionsInSource: false
    }
  };
}

if (require.main === module) {
  try {
    const source = process.argv[2];
    if (!source) throw new Error('Usage: node scripts/migration-preflight.cjs <members.xlsx> [private-output-directory]');
    const bytes = fs.readFileSync(source);
    const result = inspectMembers(bytes);
    if (process.argv[3]) {
      const output = path.resolve(process.argv[3]);
      const repo = path.resolve(__dirname, '..');
      if (output === repo || output.startsWith(repo + path.sep)) throw new Error('Private migration files must stay outside the repository.');
      fs.mkdirSync(output, { recursive: true });
      fs.writeFileSync(path.join(output, 'members-source.xlsx'), bytes, { flag: 'wx' });
      fs.writeFileSync(path.join(output, 'members-staging.json'), JSON.stringify(result.state, null, 2), { flag: 'wx' });
      fs.writeFileSync(path.join(output, 'migration-summary.json'), JSON.stringify(result.summary, null, 2), { flag: 'wx' });
    }
    process.stdout.write(JSON.stringify(result.summary, null, 2) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  }
}
module.exports = { inspectMembers };
