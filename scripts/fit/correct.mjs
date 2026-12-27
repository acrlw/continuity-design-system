import { rateFloor, admissible } from './objective.mjs';
import { smoothCubicPoint } from '../../src/geometry/bezier.js';
import { minimize } from './least-squares.mjs';

// Project a trial point onto the rising side of the active constraints.
// Endpoints are separate constraints, since a span can dip at both ends.
export function correct(x, decode, bounds, pure = false, local = false) {
  const { start, end, length } = bounds;
  if (admissible(decode(x), start, end, pure)) return x;
  const floor = pure ? 0.0006 : Math.max(1e-9, Math.min(0.00028, (end.k - start.k) * 0.001));
  const q = {};
  for (const [margin, penalty] of local
    ? [
        [floor, 0.12],
        [floor, 0.008],
        [floor * 0.05, 0.0001],
      ]
    : [
        [floor, 0.0001],
        [floor * 0.05, 0.0001],
      ]) {
    const errors = (v) => {
      const r = [];
      for (const c of decode(v)) {
        for (let j = 0; j <= 8; j++) {
          smoothCubicPoint(c, j / 8, q);
          r.push(Math.min(0, (q.slope * length) / q.speed ** 6 - margin));
        }
        r.push(Math.min(0, rateFloor(c, length) - margin));
      }
      for (let i = 0; i < v.length; i++) r.push(penalty * (v[i] - x[i]));
      return r;
    };
    const run = minimize(errors, x, 22, { limit: 0.08, h: 2e-7 });
    if (admissible(decode(run.x), start, end, pure)) return run.x;
  }
  return null;
}
