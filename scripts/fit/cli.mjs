import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { catalog, inventory, root } from './catalog.mjs';
import { plan, publish, exportCopy } from './publish.mjs';

const help = `npm run fit -- <curve-id> [--param name=value] [--write | --out NEW_FOLDER]
npm run fit -- --all [--write | --out NEW_FOLDER]
npm run fit -- --list
npm run fit -- --check

--write keeps unchanged historical data. --replace-archive with --write opts
into replacing even unchanged release shapes and reviewing their baselines.
Default: solve, measure and validate in memory. --write updates the data and
rebuilds the specimen and offline bundles. --out writes only candidate tables.
--all fits all curvature profiles. Lamé superellipses use a separate model.`;

const pct = (x) => (x * 100).toFixed(5) + '%';
function progress({ law, n, peak, rms, rows, worst, preserved }) {
  if (preserved) console.log('Kept ' + preserved + ' (unchanged archive).');
  else if (law) console.log('\n' + law.key + (law.kind === 'whole' ? ' · half corner' : ' · 27° ramp'));
  else if (worst)
    console.log(
      '  Sweep max |Δκ| / κmax (1° samples): ' +
        Object.entries(worst)
          .map(([k, v]) => k + 'C ' + pct(v))
          .join(' · ')
    );
  else
    console.log(
      '  ' + String(n).padStart(2) + 'C  max ' + pct(peak) + '  RMS ' + pct(rms) + '  rows ' + rows
    );
}

function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      list: { type: 'boolean' },
      check: { type: 'boolean' },
      all: { type: 'boolean' },
      'replace-archive': { type: 'boolean' },
      write: { type: 'boolean' },
      out: { type: 'string' },
      param: { type: 'string', multiple: true },
    },
  });
  if (values.help || (!positionals.length && !Object.keys(values).length)) {
    console.log(help);
    return;
  }
  if (values.list || values.check) {
    if (positionals.length || Object.keys(values).length !== 1)
      throw new Error('Use --list and --check alone.');
    if (values.check) {
      const check = (bin, ...args) =>
        execFileSync(bin, [...args, '--check'], { cwd: root, stdio: 'inherit' });
      check(process.execPath, 'scripts/build-ui.mjs');
      check(process.execPath, 'scripts/art.mjs');
      check('python3', '-B', 'templates/reader/design_tokens.py');
      console.log('Verified fit definitions, coefficients, generated UI and reader.');
    } else console.log(inventory(catalog().laws).join('\n'));
    return;
  }
  if (values.write && values.out !== undefined) throw new Error('Choose either --write or --out.');
  if (values.all ? positionals.length || values.param : positionals.length !== 1) throw new Error(help);
  const { laws } = catalog();
  const profiles = values.all ? [...laws.values()] : [laws.get(positionals[0])];
  if (!profiles[0]) throw new Error('Unknown profile ' + positionals[0] + '. Use npm run fit -- --list.');
  const params = Object.create(null);
  for (const pair of values.param ?? []) {
    const [key, value, ...extra] = pair.split('=');
    if (
      !key ||
      !value?.trim() ||
      extra.length ||
      Object.hasOwn(params, key) ||
      !Number.isFinite(Number(value))
    )
      throw new Error('Expected one finite name=value per --param.');
    params[key] = Number(value);
  }
  if (values['replace-archive'] && !values.write) throw new Error('--replace-archive requires --write.');
  const files = plan(profiles, params, progress, { keepArchive: values.write && !values['replace-archive'] });
  if (values.write) {
    if (!files.size) {
      console.log('No fitting data changed. Use --out NEW_FOLDER for a fresh calculation.');
      return;
    }
    publish(files);
    console.log('Updated data and offline UI. Reload specimen.html.');
  } else if (values.out !== undefined) {
    exportCopy(files, values.out);
    console.log('Saved candidates to ' + values.out + '.');
  } else console.log('Preview only. Add --write to apply these fits.');
}

try {
  main();
} catch (error) {
  console.error('fit: ' + error.message);
  process.exitCode = 1;
}
