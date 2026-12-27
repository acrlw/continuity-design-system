import { SMOOTH_LAWS } from './laws.js';
import { readUnit, cacheUnit, sourceSamples } from './cache.js';

export function sampleRamp(law, alphaDeg = 27, steps = 256, maxAlpha = 45) {
  const angle = Math.max(maxAlpha > 45 ? .5 : 4, Math.min(maxAlpha, alphaDeg));
  return sourceSamples(law, 'ramp:' + angle + ':' + steps, () => integrateRamp(law, angle, steps));
}

// F depends on normalized arc length, not the requested turn. Retain one
// quadrature grid per immutable law, including its half-step Simpson sums.
const rampGrids = new WeakMap();
function rampGrid(law, steps) {
  const previous = rampGrids.get(law);
  if (previous?.steps === steps) return previous;
  const du = 1 / steps;
  const half = new Float64Array(steps);
  const full = new Float64Array(steps);
  const end = new Float64Array(steps);
  let mu = 0;
  for (let i=0;i<steps;i++) {
    const u0=i*du, um=(i+0.5)*du, u1=(i+1)*du, f0=law.F(u0), fm=law.F(um), f1=law.F(u1);
    half[i] = f0 + 4*law.F(u0 + 0.25*du) + fm;
    full[i] = f0 + 4*fm + f1;
    end[i] = f1;
    mu += full[i]*du/6;
  }
  const grid = { steps, half, full, end, mu };
  rampGrids.set(law, grid);
  return grid;
}

// Inverse sizing tries many angles exactly once. It only needs the end
// coordinates. Do not fill the small arc-length cache with trial profiles.
export function measureRamp(law, angle, steps = 256) {
  return integrateRamp(law, angle, steps, false);
}

function integrateRamp(law, angle, steps, collect = true) {
  const { mu, half, full, end } = rampGrid(law, steps);
  const aRad = angle*Math.PI/180, du = 1/steps;
  const ell1 = aRad/mu, ds = ell1*du;
  const ramp = collect ? [{ x:0, y:0, th:0, k:0, s:0 }] : null;
  let x=0, y=0, th=0;
  for (let i=0;i<steps;i++) {
    const thM = th + ds*half[i]/12, thE = th + ds*full[i]/6;
    x += ds*(Math.cos(th)+4*Math.cos(thM)+Math.cos(thE))/6;
    y += ds*(Math.sin(th)+4*Math.sin(thM)+Math.sin(thE))/6;
    th = thE;
    if (ramp) ramp.push({ x, y, th, k:end[i], s:(i+1)*ds });
  }
  if (!ramp) return { X1:x, Y1:y, aRad };
  // 强制端点曲率与偏转角解析精确（避免浮点累积漂移）
  ramp[steps].th = aRad;
  ramp[steps].k = 1;
  const D1 = x + y + Math.cos(aRad) - Math.sin(aRad);
  return { ramp, ell1, X1:x, Y1:y, D1, aRad };
}

// 整角单峰。沿 90° 的整角积分后取前一半。
export function sampleWholeCorner(law, halfSteps = 128) {
  return sourceSamples(law, 'whole:' + halfSteps, () => integrateWholeCorner(law, halfSteps));
}

function integrateWholeCorner(law, halfSteps) {
  const N = halfSteps * 2, dv = 1 / N;
  let area = 0;
  for (let i = 0; i < N; i++) area += (law.F(i * dv) + 4 * law.F((i + 0.5) * dv) + law.F((i + 1) * dv)) * dv / 6;
  const L1 = (Math.PI / 2) / area, ds = L1 * dv;
  const raw = [{ x: 0, y: 0, th: 0, k: 0, s: 0 }];
  let x = 0, y = 0, th = 0;
  for (let i = 0; i < N; i++) {
    const v0 = i * dv, vm = (i + 0.5) * dv, v1 = (i + 1) * dv;
    const f0 = law.F(v0), fm = law.F(vm), f1 = law.F(v1);
    const thM = th + ds * (f0 + 4 * law.F(v0 + 0.25 * dv) + fm) / 12;
    const thE = th + ds * (f0 + 4 * fm + f1) / 6;
    x += ds * (Math.cos(th) + 4 * Math.cos(thM) + Math.cos(thE)) / 6;
    y += ds * (Math.sin(th) + 4 * Math.sin(thM) + Math.sin(thE)) / 6;
    th = thE;
    raw.push({ x, y, th, k: f1, s: (i + 1) * ds });
  }
  const D1 = x;
  const half = raw.slice(0, halfSteps + 1);
  half[halfSteps].th = Math.PI / 4;
  half[halfSteps].k = law.F(0.5);
  return { raw, half, D1, L1, maxK: law.F(0.5) };
}

// 与 G∞ 指数商在 45° 对角等距的 G¹ 等效圆弧半径比 RcPerD
export function getCircleEquivR(alphaDeg = 27) {
  const key = `rc:${alphaDeg}`;
  const cached = readUnit(key);
  if (cached !== undefined) return cached;
  const { X1, Y1, D1, aRad } = sampleRamp(SMOOTH_LAWS['exp-default'], Math.min(45, alphaDeg), 256);
  const x45 = X1 + Math.sin(Math.PI / 4) - Math.sin(aRad);
  const y45 = Y1 + Math.cos(aRad) - Math.cos(Math.PI / 4);
  const Rc = Math.hypot((D1 - x45) / D1, y45 / D1) / (Math.SQRT2 - 1);
  cacheUnit(key, Rc);
  return Rc;
}

// 用弧长作自变量，在相邻采样点间做三次 Hermite 插值。
export function sourceAtArc(points, s) {
  let lo = 0, hi = points.length - 1;
  if (s <= points[0].s) return points[0];
  if (s >= points[hi].s) return points[hi];
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1;
    if (points[mid].s <= s) lo = mid; else hi = mid;
  }
  const a = points[lo], b = points[hi], h = Math.max(1e-12, b.s - a.s), t = (s - a.s) / h, w = 1 - t;
  const blend = t * t * (3 - 2 * t), l = h * t * w * w, r = -h * t * t * w;
  return {
    x: a.x + (b.x - a.x) * blend + l * Math.cos(a.th) + r * Math.cos(b.th),
    y: a.y + (b.y - a.y) * blend + l * Math.sin(a.th) + r * Math.sin(b.th),
    th: a.th + (b.th - a.th) * blend + l * a.k + r * b.k,
    k: a.k + (b.k - a.k) * t,
    s
  };
}
