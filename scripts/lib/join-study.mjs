import { getUnit4C1A4C } from '../../src/smooth-corner.js';
import { measure, rectSpans, curvatureSlope, rises } from './curvature.mjs';

// The first join moves during fitting. Measure each segment on its own domain.
// Convert unit geometry to physical curvature (1/d) and curvature slope (1/d²).
export function inspectJoin({ alpha = 20, d = 54, optimize = true, steps = 4096 } = {}) {
  const unit = getUnit4C1A4C('exp-default', alpha, 4, 'arc', optimize);
  const spans = rectSpans(unit);
  const [first, second] = spans;
  const series = [];
  let s = 0;
  for (const {p0, p1, p2, p3} of [first, second]) {
    const points = [p0, p1, p2, p3];
    let prev = p0;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      const at = key => u**3*p0[key] + 3*u*u*t*p1[key] + 3*u*t*t*p2[key] + t**3*p3[key];
      const x = at('x'), y = at('y');
      s += d * Math.hypot(x - prev.x, y - prev.y);
      if (i || !series.length) series.push({ s, k: measure(points, t).k / d });
      prev = { x, y };
    }
  }
  const join = series[steps];
  const peak = series.slice(0, steps+1).reduce((best, p) => p.k > best.k ? p : best);
  const entry = c => [c.p0, c.p1, c.p2, c.p3];
  const left = measure(entry(first), 1), right = measure(entry(second), 0);
  return {
    alpha, d, optimize, steps, peak, join, series,
    dropPercent: 100 * (peak.k - join.k) / peak.k,
    positionGap: d * Math.hypot(first.p3.x - second.p0.x, first.p3.y - second.p0.y),
    angleGap: Math.abs(left.th - right.th),
    curvatureGap: Math.abs(left.k - right.k) / d,
    slopeLeft: curvatureSlope(first, 1) / d**2,
    slopeRight: curvatureSlope(second, 0) / d**2,
    nondecreasing: spans.every(span => rises(span))
  };
}
