// A small numerical smoke test. The full angle sweep is opt-in (test:fit).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bind, catalog, lockEntry, validateRecord } from '../scripts/fit/catalog.mjs';
import { endpoints, reconstruct, solveBlock } from '../scripts/fit/block.mjs';
import { buildWhole } from '../scripts/fit/half.mjs';
import { accuracy, admissible } from '../scripts/fit/objective.mjs';
import { groupCuts } from '../scripts/fit/ramp.mjs';
import { refine } from '../scripts/fit/refine.mjs';
import { validateLaw } from '../scripts/fit/solve.mjs';
import { sampleRamp } from '../src/geometry/integrate.js';
import { rampParameters } from '../src/geometry/graph.js';
import { getUnit4C1A4C } from '../src/smooth-corner.js';
import { rectSpans, rises, measure } from '../scripts/lib/curvature.mjs';

const profile = {
  id: 'fixture',
  custom: true,
  kind: 'ramp',
  fingerprint: 'v1',
  parameters: { mix: { min: 0, max: 1, step: 0.05, default: 0.5 } },
  F: (u, { mix }) => (1 - mix) * u * u * (3 - 2 * u) + mix * u ** 3 * (10 + u * (-15 + 6 * u)),
};
const law = bind(profile);
assert.equal(law.key, 'fixture');
assert.equal(bind(profile, { mix: 0.75 }).key, 'fixture~0.75');
assert.throws(() => bind(profile, { mix: 0.777 }), /slider grid/);
assert.equal(bind(profile, { mix: 0.1 + 0.2 }).key, 'fixture~0.3');
const tiny = { ...profile, parameters: { mix: { min: 0, max: 1e-11, step: 1e-12, default: 0 } } };
assert.equal(bind(tiny, { mix: 2e-12 }).key, 'fixture~2e-12');
assert.throws(() => bind(tiny, { mix: 2.2e-12 }), /slider grid/);
assert.throws(() => bind(tiny, { mix: 2e-11 }), /slider grid/);
assert.throws(() => bind(profile, { mix2: 0.5 }), /unknown parameter/);
assert.throws(() => validateLaw({ ...law, F: (u) => 1 - u }), /invalid normalized curvature/);
assert.throws(() => validateLaw({ ...law, kind: 'whole', F: (u) => 2 * u }), /invalid normalized curvature/);
validateLaw(law);

const { ramp, ell1 } = sampleRamp(law, 27);
let previous = 1;
for (const count of [4, 8, 16]) {
  const cuts = [0, ...groupCuts(law.F, count / 4), 1];
  const curves = cuts.slice(1).flatMap((end, i) => {
    const bounds = endpoints(ramp, law.F, cuts[i], end);
    const result = solveBlock(bounds, 4, { anchor: true });
    assert.equal(result.parameters.length, 12);
    return reconstruct(bounds.start, bounds.end, result.parameters);
  });
  assert.equal(curves.length, count);
  assert.ok(admissible(curves, ramp[0], ramp.at(-1)));
  const error = accuracy(curves, { F: law.F, start: ramp[0], length: ell1 }, 192);
  assert.ok(error.peak < 0.005 && error.rms < previous, 'unexpected error for ' + count + 'C');
  previous = error.rms;
}

// Fit a whole profile independently. Altering either the function or the
// generated values must invalidate the record before bundling.
const peak = { id: 'arch', kind: 'whole', custom: true, fingerprint: 'v1', F: (u) => 4 * u * (1 - u) };
const result = [{ key: 'arch', params: {}, whole: buildWhole(peak) }];
const record = lockEntry(peak, result);
validateRecord(peak, result, record);
assert.throws(() => validateRecord({ ...peak, fingerprint: 'v2' }, result, record), /definition changed/);
result[0].whole[4][0][0] += 1e-4;
assert.throws(() => validateRecord(peak, result, record), /data changed/);

// A failing hundredth of a degree can lie between all original angle nodes.
const rows = refine(
  [
    [10, [0]],
    [11, [1]],
  ],
  {
    label: 'fixture',
    step: 0.01,
    midpoint: () => [0.8],
    accept: (a, [p]) => a !== 10.07 || p > 0.1,
  }
);
assert.equal(rows.length, 3);
assert.ok(rampParameters(rows, 10.07, null, true)[0] > 0.1);
assert.deepEqual(rampParameters(rows, 10, null, true), [0]);

const profiles = [...catalog().laws.values()];
for (const { id } of profiles.filter((law) => !law.custom && law.kind === 'ramp')) {
  for (const n of [8, 16]) {
    const cs = rectSpans(getUnit4C1A4C(id, 44.9999, n, 'pure'));
    assert.ok(cs.every((c) => rises(c)));
    for (let i = 1; i < cs.length; i++) {
      const evalK = (c, t) => measure([c.p0, c.p1, c.p2, c.p3], t).k;
      assert.ok(Math.abs(evalK(cs[i - 1], 1) - evalK(cs[i], 0)) < 1e-6);
    }
  }
}
const spec = JSON.parse(readFileSync(new URL('../spec.json', import.meta.url)));
const registered = profiles.filter((law) => law.custom);
assert.deepEqual(
  Object.keys(spec.customCurves ?? {}),
  registered.map((p) => p.id)
);
console.log(
  'Generated 4C / 8C / 16C from a curvature function and verified joins, angle refinement and stale-data detection.'
);
