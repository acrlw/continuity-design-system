import { refine } from './refine.mjs';
import { sampleRamp, sampleWholeCorner, sourceAtArc } from '../../src/geometry/integrate.js';
import { pureDouble } from '../../src/geometry/graph.js';
import { solveBlock, endpoints, reconstruct } from './block.mjs';
import { groupCuts } from './ramp.mjs';
import { target, residuals, admissible, accuracy } from './objective.mjs';
import { correct } from './correct.mjs';
import { minimize } from './least-squares.mjs';

export function controlRows(curves) {
  return curves.map((c) => [c.p1.x, c.p1.y, c.p2.x, c.p2.y, c.p3.x, c.p3.y]);
}

export function halfTarget(law, angle) {
  const { ramp, aRad, ell1 } = sampleRamp(law, angle);
  const start = ramp[0],
    rampEnd = ramp.at(-1),
    th = Math.PI / 4,
    length = ell1 + th - aRad;
  const end = {
    x: rampEnd.x + Math.sin(th) - Math.sin(aRad),
    y: rampEnd.y + Math.cos(aRad) - Math.cos(th),
    th,
    k: 1,
    s: length,
  };
  return {
    start,
    end,
    rampEnd,
    length,
    F: (u) => law.F(Math.min(1, (u * length) / ell1)),
    atArc: (s) => sourceAtArc(ramp, s),
  };
}

// The final curvature is another free variable when the second half is a
// reflection. In the whole-peak model it is fixed to 1 by the chosen scale.
function solvePair(bounds, near, whole = false) {
  const { start, end, rampEnd, length, atArc } = bounds,
    a = rampEnd.th;
  const expand = (p) => (whole ? [...p, 1] : p);
  const build = (p) => pureDouble(end, a, expand(p));
  const goal = target(bounds);
  const attempts = near ? [near] : [];
  for (const t of [0.82, 0.72, 0.9, 0.62, 0.52, 0.94, 0.45, 0.35]) {
    const v = atArc(t * rampEnd.s),
      k = bounds.F(v.s / length);
    const p = [v.th / a, k, v.y / Math.sin(v.th) / a, (length - v.s) / (3 * length)];
    if (!whole) p.push(1.005);
    attempts.push(p);
  }
  let best;
  for (const seed of attempts) {
    let x = seed;
    for (const guard of [1, 20, 300]) {
      const score = (p) =>
        residuals(build(p), goal, {
          steps: 32,
          guard,
          pure: true,
          regularize: near ? p.map((v, i) => 0.02 * (v - near[i])) : [],
        });
      const run = minimize(score, x, near ? 26 : 58, { limit: 0.12 });
      x = run.x;
      if (!Number.isFinite(run.cost)) break;
      const moved = correct(x, build, bounds, !whole);
      if (!moved) continue;
      const cost = score(moved).reduce((s, v) => s + v * v, 0);
      if (!best || cost < best.cost) best = { cost, p: expand(moved) };
      break;
    }
    if (best && near) break;
  }
  if (!best)
    throw new RangeError('Could not construct a monotone two-cubic half at ' + (a * 180) / Math.PI + '°');
  return best.p;
}

export function buildPure(law, step = 0.01) {
  // Different starting angles can converge to different local solutions.
  // Never interpolate across a branch that failed the interval checks.
  let failure;
  for (const anchor of [18, 10, 27, 36]) {
    try {
      return pureBranch(law, step, anchor);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      failure = error;
    }
  }
  throw failure;
}

function pureBranch(law, step, anchor) {
  const rows = [];
  for (let a = anchor; a <= 45; a++) rows.push([a, solvePair(halfTarget(law, a), rows.at(-1)?.[1])]);
  for (let a = anchor - 1; a >= 4; a--) rows.unshift([a, solvePair(halfTarget(law, a), rows[0][1])]);
  return refine(rows, {
    label: 'pure 4C',
    step,
    accept(angle, p) {
      const { start, end, rampEnd } = halfTarget(law, angle);
      return admissible(pureDouble(end, rampEnd.th, p), start, end, true);
    },
    midpoint(angle, p) {
      const bounds = halfTarget(law, angle);
      return (
        correct(p, (v) => pureDouble(bounds.end, bounds.rampEnd.th, v), bounds, true) ?? solvePair(bounds, p)
      );
    },
  });
}

export function buildWhole(law, { progress = () => {} } = {}) {
  const { half } = sampleWholeCorner(law),
    F = (u) => law.F(u / 2);
  const end = half.at(-1),
    bounds = endpoints(half, F, 0, 1),
    data = {};
  const p = solvePair({ ...bounds, rampEnd: end }, null, true);
  for (const n of [2, 4, 8, 16]) {
    const cuts = [0, ...groupCuts(F, Math.ceil(n / 4)), 1];
    const curves =
      n === 2
        ? pureDouble(end, end.th, p)
        : cuts.slice(1).flatMap((hi, i) => {
            const span = endpoints(half, F, cuts[i], hi);
            const result = solveBlock(span, 4, { anchor: true });
            if (!result) throw new Error('Could not fit whole ' + n + 'C, block ' + i);
            return reconstruct(span.start, span.end, result.parameters);
          });
    if (!admissible(curves, half[0], end)) throw new Error('Invalid whole ' + n + 'C');
    data[n] = controlRows(curves);
    progress({ n, ...accuracy(curves, bounds, 256), rows: curves.length });
  }
  return data;
}
