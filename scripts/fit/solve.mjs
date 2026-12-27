import { sampleRamp } from '../../src/geometry/integrate.js';
import { pureDouble, pureParams } from '../../src/geometry/graph.js';
import { buildRamp, evaluateRamp } from './ramp.mjs';
import { buildPure, buildWhole, controlRows, halfTarget } from './half.mjs';
import { admissible, accuracy } from './objective.mjs';
import { checkResults } from './catalog.mjs';

export function validateLaw(law) {
  const whole = law.kind === 'whole';
  let last = 0;
  for (let i = 0; i <= 4096; i++) {
    const u = i / (whole ? 8192 : 4096),
      k = law.F(u);
    if (
      !Number.isFinite(k) ||
      k < last - 1e-10 ||
      k > 1 + 1e-10 ||
      (i === 0 && Math.abs(k) > 1e-10) ||
      (i === 4096 && Math.abs(k - 1) > 1e-10) ||
      (whole && !(Math.abs(law.F(1 - u) - k) <= 1e-10))
    ) {
      throw new Error(law.id + ': invalid normalized curvature at ' + u);
    }
    last = k;
  }
}

// Check the same interpolation used for actual paths. Include off-grid
// angles, particularly where the capsule has little or no straight edge.
export function verifyRamp(law, { ramp, pure }, step = 0.01) {
  const worst = { 4: 0, 8: 0, 16: 0 };
  const count = Math.round(87.5 / step);
  for (let i = 0; i <= count; i++) {
    const a = (Math.round(0.5 / step) + i) / Math.round(1 / step);
    const { ramp: points, ell1 } = sampleRamp(law, a, 256, 88);
    for (const n of [3, 4, 8, 16]) {
      const cs = evaluateRamp(law, ramp, a, n);
      if (!admissible(cs, points[0], points.at(-1)))
        throw new Error(law.id + ' ' + n + 'C failed at ' + a + '°');
      if (n !== 3 && (i % 100 === 0 || i === count || a === 27)) {
        const { peak } = accuracy(cs, { F: law.F, start: points[0], length: ell1 });
        if (!Number.isFinite(peak)) throw new Error(law.id + ' non-finite error at ' + a + '°');
        worst[n] = Math.max(worst[n], peak);
      }
    }
    if (a >= 4 && a <= 45) {
      const { start, end, rampEnd } = halfTarget(law, a);
      const cs = pureDouble(end, rampEnd.th, pureParams(pure, a));
      if (!admissible(cs, start, end, true)) throw new Error(law.id + ' pure 4C failed at ' + a + '°');
    }
  }
  return worst;
}

export function solve(law, { progress = () => {}, verifyStep = 0.01 } = {}) {
  validateLaw(law);
  let results;
  if (law.kind === 'whole') {
    results = { whole: buildWhole(law, { progress }) };
  } else {
    const ramp = buildRamp(law, { progress }),
      pure = buildPure(law);
    results = { ramp, pure };
    if (law.id === 'exp-default') {
      results.entry27 = Object.fromEntries(
        [4, 8, 16].map((n) => [n, controlRows(evaluateRamp(law, ramp, 27, n))])
      );
    }
    const worst = verifyRamp(law, results, verifyStep);
    progress({ worst });
  }
  checkResults(law, results);
  return results;
}
