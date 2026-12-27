import { correct } from './correct.mjs';
import { fitGraphBlock } from '../../src/geometry/graph.js';
import { sourceAtArc } from '../../src/geometry/integrate.js';
import { minimize } from './least-squares.mjs';
import { target, residuals, accuracy } from './objective.mjs';

// n=4: three relative widths, two handle ratios per segment and the middle
// graph second derivative. Softmax makes every projected edge positive.
function encode(parameters, n) {
  const widths = [],
    ratios = [];
  let x = 0;
  for (let i = 0; i < n; i++) {
    const j = 3 * i,
      end = i === n - 1 ? 1 : parameters[j + 2],
      w = end - x;
    const left = parameters[j],
      right = parameters[j + 1],
      middle = w - left - right;
    widths.push(w);
    ratios.push(Math.log(left / middle), Math.log(right / middle));
    x = end;
  }
  const last = widths.pop();
  return [...widths.map((w) => Math.log(w / last)), ...ratios, ...(n === 4 ? [parameters[11]] : [])];
}

function decode(z, n) {
  const exp = (v) => Math.exp(Math.max(-4.2, Math.min(4.2, v)));
  const widths = [...z.slice(0, n - 1).map(exp), 1],
    scale = 1 / widths.reduce((a, b) => a + b, 0);
  const p = [];
  let x = 0;
  for (let i = 0; i < n; i++) {
    const j = n - 1 + 2 * i,
      a = exp(z[j]),
      b = exp(z[j + 1]),
      w = widths[i] * scale;
    const gap = w / (1 + a + b);
    p.push(a * gap, b * gap);
    x += w;
    if (i < n - 1) p.push(x);
  }
  if (n === 4) p.push(z[11]);
  return p;
}

export function endpoints(points, F, left, right) {
  const length = points.at(-1).s;
  const at = (u) =>
    u === 0 ? points[0] : u === 1 ? points.at(-1) : { ...sourceAtArc(points, length * u), k: F(u) };
  return { start: at(left), end: at(right), length, F, atArc: (s) => sourceAtArc(points, s) };
}

export function reconstruct(start, end, p) {
  const curves = fitGraphBlock(start, end, p);
  if (start.s === 0) curves[0].p1.y = curves[0].p2.y = 0;
  return curves;
}

function seedFor(goal, n, levels, stations) {
  const { start, end, F, length, atArc } = goal;
  const axis = (start.th + end.th) / 2,
    c = Math.cos(axis),
    s = Math.sin(axis);
  const z = [],
    widths = [],
    ratios = [];
  let p = start,
    q2 = 0;
  for (let j = 1; j <= n; j++) {
    let t = stations && j < n ? stations[j - 1] : j / n;
    if (j < n && levels) {
      const k = start.k + levels[j - 1] * (end.k - start.k);
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 24; i++) {
        const m = (lo + hi) * 0.5;
        if (F((start.s + m * (end.s - start.s)) / length) < k) lo = m;
        else hi = m;
      }
      t = 0.92 * hi + 0.08 * t;
    }
    const next = j === n ? end : atArc(start.s + t * (end.s - start.s));
    const w = (next.x - p.x) * c + (next.y - p.y) * s;
    const turn = next.th - p.th;
    const h = (next.s - p.s) * (turn > 1e-6 ? (4 * Math.tan(turn / 4)) / (3 * turn) : 1 / 3);
    const l = h * Math.cos(p.th - axis),
      r = h * Math.cos(next.th - axis);
    const gap = w - l - r;
    widths.push(w);
    ratios.push(Math.log(l / gap), Math.log(r / gap));
    if (j === 2) q2 = F(next.s / length) / Math.cos(next.th - axis) ** 3;
    p = next;
  }
  const last = widths.pop();
  z.push(...widths.map((w) => Math.log(w / last)), ...ratios);
  if (n === 4) z.push(q2);
  return z;
}

export function solveBlock(
  bounds,
  n,
  { near, anchor = false, trace, stability = 0.006, refinement = -1, follow = false } = {}
) {
  const { start, end } = bounds,
    goal = target(bounds);
  const cubics = (p) => reconstruct(start, end, p);
  const fitCost = (z, guard, steps = 14) =>
    residuals(cubics(decode(z, n)), goal, {
      guard,
      steps,
      regularize: z.map((v, i) => 0.000002 * v + (nearZ ? stability * (v - nearZ[i]) : 0)),
    });
  const nearZ = near ? encode(near, n) : null;
  if (near && refinement >= 0) {
    const moved = correct(nearZ, (p) => cubics(decode(p, n)), bounds, false, !!near);
    if (moved) {
      if (refinement > 1) return { parameters: decode(moved, n) };
      const trial = minimize((v) => fitCost(v, 1), moved, 10, { limit: 0.06 });
      const adjusted = correct(trial.x, (p) => cubics(decode(p, n)), bounds, false, !!near);
      if (
        adjusted &&
        fitCost(adjusted, 1).reduce((s, v) => s + v * v, 0) < fitCost(moved, 1).reduce((s, v) => s + v * v, 0)
      )
        return { parameters: decode(adjusted, n) };
      return { parameters: decode(moved, n) };
    }
  }
  const levels =
    n === 3
      ? [null, [0.05, 0.95], [0.15, 0.65], [0.33, 0.9]]
      : [null, [0.04, 0.5, 0.96], [0.12, 0.4, 0.75], [0.25, 0.65, 0.93], [0.005, 0.35, 0.94]];
  const attempts = nearZ ? [nearZ] : [];
  for (const split of levels) attempts.push(seedFor(bounds, n, split));
  if (n === 4) {
    for (const stations of [
      [0.14, 0.4, 0.75],
      [0.25, 0.45, 0.85],
      [0.34, 0.64, 0.86],
      [0.15, 0.5, 0.82],
    ]) {
      const z = seedFor(bounds, n, null, stations);
      // Try unequal handles on opposite sides of the short leading spans.
      z[3] -= 0.12;
      z[4] += 0.1;
      z[5] += 0.11;
      z[6] -= 0.1;
      attempts.push(z);
    }
  }
  let best;
  for (let i = 0; i < attempts.length; i++) {
    let z = attempts[i];
    for (const guard of [1, 16, 256, 4096]) {
      const steps = guard === 1 ? 14 : guard === 4096 ? 128 : 40;
      const it = guard !== 1 ? 15 : i === 0 && nearZ && !anchor ? 18 : 58;
      const run = minimize((v) => fitCost(v, guard, steps), z, it, { trace });
      z = run.x;
      const moved = correct(z, (p) => cubics(decode(p, n)), bounds, false, !!near);
      if (!moved) continue;
      z = moved;
      const parameters = decode(z, n),
        curves = cubics(parameters);
      const score = fitCost(z, 1, 32).reduce((a, v) => a + v * v, 0);
      if (!best || score < best.score) best = { parameters, score, ...accuracy(curves, goal) };
      break;
    }
    if (best && near && follow) break;
    if (best && (!anchor || i >= 4) && best.peak < (n === 3 ? 0.03 : 0.006)) break;
  }
  return best;
}
