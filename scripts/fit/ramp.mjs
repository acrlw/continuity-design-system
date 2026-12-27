import { refine } from './refine.mjs';
import { sampleRamp } from '../../src/geometry/integrate.js';
import { rampParameters } from '../../src/geometry/graph.js';
import { endpoints, reconstruct, solveBlock } from './block.mjs';
import { admissible, accuracy } from './objective.mjs';

// Mix arc length and curvature increment to keep steep shoulders out of
// nearly circular, ill-conditioned subproblems. Cumulative mass is monotone.
export function groupCuts(F, count) {
  const flat = F(0.75) > 0.99 || F(0.25) < 0.01;
  const mix = flat ? 0.45 : 0;
  return Array.from({ length: count - 1 }, (_, i) => {
    let lo = 0,
      hi = 1;
    for (let j = 0; j < 32; j++) {
      const u = (lo + hi) * 0.5;
      if ((1 - mix) * u + mix * F(u) < (i + 1) / count) lo = u;
      else hi = u;
    }
    return Math.round((lo + hi) * 128) / 256;
  });
}

export function evaluateRamp(law, fit, angle, n) {
  const { ramp } = sampleRamp(law, angle, 256, 88);
  const cuts = [0, ...(fit.cuts[n] ?? []), 1];
  return fit.blocks[n].flatMap((rows, i) => {
    const { start, end } = endpoints(ramp, law.F, cuts[i], cuts[i + 1]);
    return reconstruct(
      start,
      end,
      rampParameters(rows, angle, n === 3 ? null : fit.splitAt, fit.interpolation === 'linear')
    );
  });
}

const coarse = [
  0.5, 4, 8, 12, 16, 20, 24, 27, 30, 34, 38, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 80, 82, 84,
  86, 88,
];

// A large angle step can land on another local minimum. If two nearby
// solutions cannot be connected, track this group again in smaller steps.
const fine = [0.5, ...Array.from({ length: 88 }, (_, i) => i + 1)];
function buildGroup(law, n, from, to, options) {
  let failed;
  for (const [grid, anchor] of [
    [coarse, 27],
    [fine, 27],
    [coarse, 88],
    [fine, 88],
  ]) {
    try {
      return track(law, n, from, to, options, grid, anchor);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      failed = error;
    }
  }
  throw failed;
}

function track(law, n, from, to, options, grid, anchor) {
  const rows = [];
  const bounds = (angle) => endpoints(sampleRamp(law, angle, 256, 88).ramp, law.F, from, to);
  const order = grid.indexOf(anchor),
    size = Math.min(n, 4);
  const label = n + 'C [' + from + ',' + to + ']';
  function insert(angle, near) {
    const candidate = solveBlock(bounds(angle), size, {
      near,
      anchor: angle === anchor,
      follow: grid === fine,
    });
    if (!candidate) throw new RangeError(label + ' at ' + angle + '°: could not fit a monotone block');
    rows.push([angle, candidate.parameters]);
    return candidate.parameters;
  }
  const base = insert(anchor);
  for (const side of [-1, 1]) {
    let seed = base;
    for (let i = order + side; i >= 0 && i < grid.length; i += side) seed = insert(grid[i], seed);
  }
  // Interpolating between two different minima can keep the curve rising
  // while destroying its shape. Bound the midpoint error as well as the sign.
  const errors = new Map();
  function peak([angle, p]) {
    if (!errors.has(angle)) {
      const b = bounds(angle);
      errors.set(angle, accuracy(reconstruct(b.start, b.end, p), b, 24).peak);
    }
    return errors.get(angle);
  }
  const tolerance = n === 3 ? 0.002 : 0.003 / n;
  return refine(rows, {
    label,
    step: options.step,
    accept(angle, p, left, right, mid) {
      const { start, end } = options.probe(angle, from, to);
      if (!admissible(reconstruct(start, end, p), start, end)) return false;
      return !mid || peak([angle, p]) <= 1.1 * Math.max(peak(left), peak(right)) + tolerance;
    },
    midpoint(angle, near, depth) {
      errors.delete(angle);
      const candidate = solveBlock(bounds(angle), size, { near, stability: 0.012, refinement: depth });
      if (!candidate) throw new RangeError(label + ' at ' + angle + '°: cannot join solution branches');
      return candidate.parameters;
    },
  });
}

export function buildRamp(law, { step = 0.01, progress = () => {} } = {}) {
  const cuts = { 8: groupCuts(law.F, 2), 16: groupCuts(law.F, 4) };
  if (law.F(0.75) > 0.99) cuts[8][0] = Math.max(0.15625, cuts[8][0] - 0.0625);
  // Dense validation shares the same angular grid across all groups. Keep
  // just the boundary points rather than 257 position samples per angle.
  const stations = [...new Set([0, ...cuts[8], ...cuts[16], 1])];
  const known = new Map();
  function probe(angle, from, to) {
    if (!known.has(angle)) {
      const { ramp } = sampleRamp(law, angle, 256, 88);
      known.set(angle, new Map(stations.map((u) => [u, ramp[u * 256]])));
    }
    const row = known.get(angle);
    return { start: row.get(from), end: row.get(to) };
  }
  const blocks = {},
    fit = { cuts, splitAt: null, interpolation: 'linear', blocks };
  for (const n of [3, 4, 8, 16]) {
    const limits = [0, ...(cuts[n] ?? []), 1];
    blocks[n] = limits.slice(1).map((to, i) => buildGroup(law, n, limits[i], to, { step, probe }));
    const curves = evaluateRamp(law, fit, 27, n);
    const { ramp, ell1 } = sampleRamp(law, 27);
    const errors = accuracy(curves, { F: law.F, length: ell1, start: ramp[0] }, 256);
    progress({ n, ...errors, rows: blocks[n].reduce((s, r) => s + r.length, 0) });
  }
  return fit;
}
