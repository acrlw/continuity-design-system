import { smoothCubicPoint, smoothCubicTable } from '../../src/geometry/bezier.js';
import { measure, rises } from '../lib/curvature.mjs';

// Penalize dimensionless errors at the candidate's own measured arc length.
// Coefficients multiply residuals before squaring. They are design choices.
export const weights = Object.freeze({ rate: 0.08, position: 9, joint: 0.06, tangentGuard: 0.7 });

export function target({ start, end, atArc, F, length = end.s, rampEnd }) {
  const N = 2048,
    rows = new Float64Array(4 * (N + 1));
  const L = end.s - start.s;
  for (let i = 0; i <= N; i++) {
    const s = start.s + (L * i) / N,
      k = F(s / length),
      h = 1 / 32768;
    const lo = Math.max(0, s / length - h),
      hi = Math.min(1, s / length + h);
    const rate = (F(hi) - F(lo)) / (hi - lo);
    let x, y;
    if (s > rampEnd?.s) {
      const a = rampEnd,
        th = a.th + s - a.s;
      x = a.x + Math.sin(th) - Math.sin(a.th);
      y = a.y + Math.cos(a.th) - Math.cos(th);
    } else {
      // The integration grid is uniform except for the analytic endpoints
      // of a subrange. Use a tangent-preserving Hermite interpolant.
      const p = atArc(s);
      x = p.x;
      y = p.y;
    }
    rows.set([k, rate, x, y], 4 * i);
  }
  return { start, end, L, length, N, rows, F };
}

export function residuals(curves, goal, { steps = 14, guard = 1, pure = false, regularize = [] } = {}) {
  const { N, rows, L, length } = goal;
  const result = new Float64Array(
    curves.length * ((steps + 1) * 5 + 3) + curves.length + 1 + regularize.length
  );
  const floor = pure ? 0.001 : Math.min(0.0005, Math.max(1e-9, (goal.end.k - goal.start.k) * 0.008));
  let s = 0,
    prevRate = 0,
    index = 0;
  const q = {},
    mid = {};
  for (const [i, c] of curves.entries()) {
    let prev = 0,
      min = Infinity;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      smoothCubicPoint(c, t, q);
      if (j) s += (prev + 4 * smoothCubicPoint(c, t - 0.5 / steps, mid).speed + q.speed) / (6 * steps);
      prev = q.speed;
      const z = Math.min(N, Math.max(0, (s * N) / L)),
        a = Math.min(N - 1, Math.floor(z)),
        f = z - a,
        u = 4 * a;
      const w = Math.sqrt((q.speed / (L * steps)) * (j === 0 || j === steps ? 0.5 : 1));
      const g = (q.slope * length) / q.speed ** 6;
      min = Math.min(min, g);
      result[index++] = w * (q.k - rows[u] - f * (rows[u + 4] - rows[u]));
      result[index++] =
        w * weights.rate * (pure ? 0.1 : 1) * (g - rows[u + 1] - f * (rows[u + 5] - rows[u + 1]));
      result[index++] =
        ((w * weights.position) / length) * (q.x - rows[u + 2] - f * (rows[u + 6] - rows[u + 2]));
      result[index++] =
        ((w * weights.position) / length) * (q.y - rows[u + 3] - f * (rows[u + 7] - rows[u + 3]));
      result[index++] = 2 * w * Math.min(0, g - floor);
      if (j === 0) result[index++] = weights.joint * (pure ? 0.05 : 1) * (g - (i ? prevRate : rows[1]));
      if (j === 0 || j === steps) result[index++] = weights.tangentGuard * Math.min(0, g - floor);
      if (j === steps) prevRate = g;
    }
    result[index++] = guard * Math.min(0, min - floor);
  }
  result[index++] = weights.joint * (pure ? 0.05 : 1) * (prevRate - rows[4 * N + 1]);
  for (const v of regularize) result[index++] = v;
  return result;
}

// Check the actual handles, including both one-sided curvatures. Also check
// the interval polynomial for each cubic, independently of the optimizer grid.
export function admissible(curves, start, end, pure = false) {
  let p = start;
  const close = (a, b) => Math.abs(a - b) <= 1e-8;
  for (const c of curves) {
    if (!rises(c)) return false;
    const first = measure([c.p0, c.p1, c.p2, c.p3], 0);
    if (
      !close(p.x, c.p0.x) ||
      !close(p.y, c.p0.y) ||
      !close(p.th, first.th) ||
      Math.abs(p.k - first.k) > 2e-7
    )
      return false;
    p = { ...c.p3, ...measure([c.p0, c.p1, c.p2, c.p3], 1) };
  }
  return (
    close(p.x, end.x) &&
    close(p.y, end.y) &&
    close(p.th, end.th) &&
    Number.isFinite(p.k) &&
    (pure ? p.k > 0 : Math.abs(p.k - end.k) < 2e-7)
  );
}

export function accuracy(curves, goal, steps = 64) {
  const samples = smoothCubicTable(curves, steps);
  let peak = 0,
    sum = 0,
    prev = 0,
    err = 0;
  for (const { s, k } of samples) {
    const diff = k - goal.F(Math.min(1, (s + goal.start.s) / goal.length));
    peak = Math.max(peak, Math.abs(diff));
    sum += ((diff * diff + err * err) * (s - prev)) / 2;
    err = diff;
    prev = s;
  }
  return { peak, rms: Math.sqrt(sum / prev) };
}

// Find the least slope on each cubic. These estimates guide the correction.
// Only the subsequent Bernstein test decides whether to keep a candidate.
export function rateFloor(c, length) {
  const q = {};
  function g(t) {
    smoothCubicPoint(c, t, q);
    return (length * q.slope) / q.speed ** 6;
  }
  let a = g(0),
    b = g(1 / 32),
    min = Math.min(a, b);
  for (let i = 2; i <= 32; i++) {
    const v = g(i / 32);
    if (b < a && b <= v) {
      let lo = (i - 2) / 32,
        hi = i / 32;
      for (let j = 0; j < 16; j++) {
        const d = (hi - lo) / 3;
        if (g(lo + d) < g(hi - d)) hi -= d;
        else lo += d;
      }
      min = Math.min(min, g((lo + hi) / 2));
    }
    min = Math.min(min, v);
    a = b;
    b = v;
  }
  return min;
}
