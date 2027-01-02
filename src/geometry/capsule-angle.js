import { DEFAULT_CORNER_PROFILE } from './defaults.js';
import { curveKey, resolveSmoothLaw } from './laws.js';
import { checkCornerBox } from './inputs.js';
import { measureRamp } from './integrate.js';
import { buildSingleCubicG3 } from './single-cubic.js';
import { createGeometryCache } from './cache.js';

// Only the usable aspect ratio matters. Search the source geometry, so that
// switching the drawing degree or the SVG subdivision cannot change the angle.
const angleLimits = createGeometryCache(128);

export function getCapsuleAngleLimit(w, h, {law = DEFAULT_CORNER_PROFILE.law, params, straight = 0} = {}) {
  checkCornerBox(w,h);
  const W = Math.max(w,h), H = Math.min(w,h);
  if (!(H > 0 && Number.isFinite(W) && Number.isFinite(straight) && straight >= 0 && straight <= W-H))
    throw new RangeError('Expected a positive box and a straight length between zero and the side difference');
  const key = curveKey({law, params}), target = resolveSmoothLaw(key);
  if (!target) throw new RangeError('Unknown capsule curvature law');
  const ratio = (W-straight)/H;
  if (ratio <= 1 || !['ramp','cubic_g2','cubic_g3'].includes(target.kind)) return 0;
  const cacheKey = key + ':' + ratio;
  const cached = angleLimits.get(cacheKey);
  if (cached !== undefined) return cached;
  const limit = target.kind === 'cubic_g3' ? 60 : 88;
  function excess(angle) {
    if (target.kind === 'cubic_g2') return 1 + angle/45 - ratio;
    if (target.kind === 'cubic_g3') {
      const g = buildSingleCubicG3(angle*Math.PI/180, target.shiftK);
      return g.spanPerR/g.denom - ratio;
    }
    // With unit radius the circle centre is (X - sin α, Y + cos α).
    // The tip is one radius beyond the centre.
    const {X1,Y1,aRad} = measureRamp(target, angle);
    return (1 + X1 - Math.sin(aRad))/(Y1 + Math.cos(aRad)) - ratio;
  }
  // Keep a feasible lower bound. A bracketed secant step normally needs
  // only a few integrations. Bisect if a step would leave the bracket.
  let lo = .5, hi = limit, a = excess(lo), b = excess(hi);
  if (a > 1e-14) return angleLimits.set(cacheKey,0);
  if (a >= -1e-14) return angleLimits.set(cacheKey,lo);
  if (b <= 0) return angleLimits.set(cacheKey,hi);
  for (let i=0; i<54 && hi-lo>1e-11 && a < -1e-14; i++) {
    const next = lo - a*(hi-lo)/(b-a);
    const mid = next>lo && next<hi && i<10 ? next : (lo+hi)/2;
    const delta = excess(mid);
    if (delta <= 0) { lo=mid; a=delta; }
    else { hi=mid; b=delta; }
  }
  return angleLimits.set(cacheKey,lo);
}
