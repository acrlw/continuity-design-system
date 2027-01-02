// Exercise the public command end to end without editing the developer's curves.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { evaluateRamp } from '../scripts/fit/ramp.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const scratch = join(root, 'tmp');
mkdirSync(scratch, { recursive: true });
const dir = mkdtempSync(join(scratch, 'fit-check-'));
const read = (name) => readFileSync(join(dir, name), 'utf8');
function copy(name, destination = name) {
  const path = join(dir, destination);
  mkdirSync(dirname(path), { recursive: true });
  cpSync(join(root, name), path, { recursive: true });
}
function cli(args, ok = true, script='scripts/fit/cli.mjs') {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: dir,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  const log = result.stdout + result.stderr;
  assert.equal(result.status === 0, ok, log);
  return log;
}
const table = 'src/geometry/data/profiles/blend.json';
const formula = 'src/algorithms/blend.mjs';
const withHigh = process.argv.includes('--high');
const highTable = 'src/geometry/data/high-order.json';
const high = (args) => cli(['--law', 'blend', ...args], true, 'scripts/fit/high-order.mjs');
const profiles = () => JSON.parse(read(highTable)).profiles.filter(p=>p.law==='blend');
try {
  for (const name of [
    'package.json',
    'LICENSE',
    'assets/mark.svg',
    'spec.json',
    'specimen.html',
    'scripts',
    'src',
    'tokens',
    'standalone',
    'examples/specimen-data',
    'examples/specimen-corner.js',
    'examples/specimen-inspection.js',
    'examples/specimen-surface.js',
    'templates/base.css',
    'templates/chart-theme.js',
    'templates/motion.js',
    'templates/reader/design_tokens.py',
    'templates/reader/src',
    'docs/continuous-corners.svg',
  ])
    copy(name);
  // Only the fixture belongs to this isolated copy. Preserve the user's tree.
  for (const name of ['src/algorithms', 'src/geometry/data/profiles'])
    rmSync(join(dir, name), { recursive: true, force: true });
  copy('examples/blend.mjs', formula);
  // The isolated copy must not depend on other user-defined ramps.
  const originalHigh = JSON.parse(read(highTable));
  originalHigh.profiles = originalHigh.profiles.filter(p=>p.law!=='blend' && existsSync(join(dir,'src/geometry/data/ramp',p.law+'.json')));
  writeFileSync(join(dir,highTable),JSON.stringify(originalHigh,null,2)+'\n');
  if (withHigh) {
    const before=read(highTable);
    high(['--angle','12']);
    assert.equal(read(highTable),before);
    high(['--angle','27,12','--write']);
    assert.deepEqual(profiles().map(p=>p.alpha).sort((a,b)=>a-b),[12,27]);
  }
  assert.match(cli(['--list']), /blend +ramp +runtime/);
  assert.match(cli(['blend', '--param', 'mix=0.123', '--write'], false), /slider grid/);
  assert.ok(!existsSync(join(dir, table)));
  const sourceBefore = read('specimen.html');
  cli(['blend', '--param', 'mix=.75', '--out', 'candidates']);
  assert.equal(read('specimen.html'), sourceBefore);
  assert.ok(!existsSync(join(dir, table)));
  cli(['blend', '--param', 'mix=.75', '--write']);
  assert.equal(read(table), read('candidates/' + table), 'a fresh solve must be reproducible');
  assert.match(cli(['--list']), /blend~0\.75/);
  assert.equal(JSON.parse(read('spec.json')).customCurves.blend.parameters.mix.default, 0.5);
  cli(['--check']);
  const original = read(table);
  writeFileSync(join(dir, formula), read(formula).replace('mix * (quintic', 'mix * mix * (quintic'));
  if (withHigh) {
    const old=profiles();
    assert.match(cli([],false,'scripts/build-ui.mjs'),/Changed target blend/);
    high(['--write']); // All installed angles, including 12°, must change together.
    const current=profiles();
    assert.equal(current.length,2);
    for(const fit of current){
      const previous=old.find(p=>p.alpha===fit.alpha);
      assert.notEqual(fit.hash,previous.hash);
      for(const degree of [6,7])assert.notDeepEqual(fit.controls[degree],previous.controls[degree]);
      for(const name of ['3x4','2x5','3x5']){
        assert.ok(fit.variants[name]);
        assert.notDeepEqual(fit.variants[name].controls,previous.variants[name].controls);
      }
    }
  }
  assert.match(cli(['--check'], false), /curve definition changed/);
  cli(['blend', '--write']);
  assert.notEqual(read(table), original);
  const { variants } = JSON.parse(read(table));
  assert.deepEqual(
    variants.map((v) => v.key),
    ['blend', 'blend~0.75']
  );
  cli(['--check']);
  for (const file of ['src/smooth-corner.js', 'standalone/smooth-corner.js']) {
    const api = await import(pathToFileURL(join(dir, file)));
    if (withHigh) {
      const {measureCornerFit}=await import(pathToFileURL(join(dir,'src/batch.js')));
      for(const alpha of [27,12]) for(const degree of [6,7]){
        const opts={law:'blend',degree,alpha,d:18};
        assert.ok(api.resolveHighOrderCorner(100,40,opts));
        assert.equal(api.resolveHighOrderCorner(100,40,{...opts,params:{mix:.75}}),null);
        const recorded=profiles().find(p=>p.alpha===alpha).metrics[degree];
        assert.ok(Math.abs(measureCornerFit(opts).peak-recorded.maxK)<1e-9);
      }
    }
    for (const row of variants) {
      const law = { F: (u) => api.SMOOTH_LAWS.blend.evaluate(u, row.params) };
      for (const n of [4, 8, 16])
        for (const angle of [14.625, 27, 62.16, 86.01]) {
          const actual = api.getUnitCapsuleData('blend', angle, n, 'arc', true, undefined, row.params).cubics;
          const expected = evaluateRamp(law, row.ramp, angle, n);
          for (const [i, curve] of actual.entries())
            for (const name of ['p0', 'p1', 'p2', 'p3']) {
              assert.deepEqual(curve[name], expected[i][name], file + ' ' + row.key + ' ' + n + 'C');
            }
        }
    }
    // A slider position with no table must use the live curve, with a distinct key.
    const path = (mix) => api.buildSmoothRectPath(180, 80, { d: 34, law: 'blend', params: { mix } });
    assert.notEqual(path(0.75), path(0.5));
    assert.notEqual(path(0.15), path(0.5));
    assert.doesNotMatch(path(0.15), /NaN|Infinity/);
  }
  // Failure after the UI has been rebuilt must restore all generated targets.
  const outputs = [
    'spec.json',
    'specimen.html',
    'standalone/smooth-corner.js',
    'src/continuous-ui.global.js',
    'src/geometry/registered.js',
    'src/geometry/registered-fits.js',
    'src/smooth-corner.d.ts',
    table,
  ];
  const before = outputs.map(read);
  writeFileSync(
    join(dir, 'src/algorithms/arch.mjs'),
    "export default {id:'arch',label:'拱形',kind:'whole',F:u=>4*u*(1-u)};"
  );
  writeFileSync(join(dir, 'scripts/art.mjs'), "throw Error('intentional build failure');");
  assert.match(cli(['arch', '--write'], false), /intentional build failure/);
  assert.deepEqual(outputs.map(read), before);
  assert.ok(!existsSync(join(dir, 'src/geometry/data/profiles/arch.json')));
  console.log(
    'Passed preview, deterministic generation, formula edit, variant rebuild, runtime dispatch and rollback.'
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
