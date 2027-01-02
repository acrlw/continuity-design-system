import { smoothPeakK, smoothCubicTable } from './bezier.js';

function singleCubicData(P0, P1, P2, P3, D1, aRad) {
  const p = q => ({ x: D1 - q.x, y: q.y });
  const c = { p0: p(P0), p1: p(P1), p2: p(P2), p3: p(P3) };
  const raw = smoothCubicTable([c], 160);
  raw[0].k = 0;
  raw[160].k = 1;
  raw[160].th = aRad;
  return { P0, P1, P2, P3, D1, X1: c.p3.x, Y1: P3.y, ell1: raw[160].s, maxK: Math.max(1, smoothPeakK(c)), aRad, raw };
}

// 固定圆心作为对照，令 d/R = 1 + α/(π/4)，与移动圆心的构造使用同一个起点。
export function buildSingleCubicG2(alphaRad) {
  const aRad = Math.max(.5 * Math.PI / 180, Math.min(89 * Math.PI / 180, alphaRad));
  const L2 = Math.tan(aRad * 0.5);
  const P3 = { x: 1 - Math.sin(aRad), y: 1 - Math.cos(aRad) };
  const P2 = { x: 1 - L2, y: 0 };
  const d12 = 1.5 * L2 * L2 / Math.max(1e-6, Math.sin(aRad));
  const D1 = 1 + aRad / (Math.PI / 4);
  const P0 = { x: D1, y: 0 };
  const P1 = { x: P2.x + d12, y: 0 };
  return singleCubicData(P0, P1, P2, P3, D1, aRad);
}

// 两端都匹配曲率。仅 k = k* 时，圆弧端的 dκ/ds 也为零。
export function solveCriticalG3K(s, fOverR = 1 + s) {
  if (!Number.isFinite(s) || !Number.isFinite(fOverR)) throw new RangeError('Expected finite cubic parameters');
  const amt = Math.max(0.001, Math.min(1.5, s));
  const phi = (Math.PI * amt) / 4;
  const sin = Math.sin(phi), cos = Math.cos(phi);
  const rhs = 1 + (fOverR - 1 + 2 * Math.sin(phi * 0.5) ** 2) / sin;
  let v = 0.65;
  for (let i = 0; i < 18; i++) {
    const f = 13.5 * cos * v * v * v - 4.5 * v * v + (cos + sin) * v - rhs;
    const df = 40.5 * cos * v * v - 9 * v + (cos + sin);
    const step = f / df;
    v -= step;
    if (Math.abs(step) < 1e-14) break;
  }
  return ((v * sin - Math.tan(phi * 0.5)) * sin) / (phi * phi);
}
function maxValidShiftK(s, fOverR = 1 + s) {
  const amt = Math.max(0.001, Math.min(1.5, s));
  const phi = (Math.PI * amt) / 4;
  const sin = Math.sin(phi), cos = Math.cos(phi);
  const B = cos + sin, C = fOverR - (cos - sin), A = 1.5 / sin;
  const cMax = (-B + Math.sqrt(Math.max(0, B * B + 4 * A * C))) / (2 * A);
  return Math.max(0, ((cMax - Math.tan(phi * 0.5)) * sin) / (phi * phi));
}
export function buildSingleCubicG3(alphaRad, shiftK = null) {
  if (!Number.isFinite(alphaRad) || (shiftK != null && !Number.isFinite(shiftK))) throw new RangeError('Expected finite angle and shift');
  const aRad = Math.max(.5 * Math.PI / 180, Math.min(60 * Math.PI / 180, alphaRad));
  const s = aRad / (Math.PI / 4);
  const D1 = 1 + s;
  const kStar = solveCriticalG3K(s, D1);
  const kMax = maxValidShiftK(s, D1);
  const k = (shiftK === null || shiftK === undefined) ? kStar : Math.max(0, Math.min(kMax * 0.94, shiftK));
  const delta = k * aRad * aRad;
  const sin = Math.sin(aRad), cos = Math.cos(aRad);
  const c = Math.tan(aRad * 0.5) + delta / sin;
  const b = (1.5 * c * c) / sin;
  const a = D1 - b - c * (cos + sin) - (cos - sin);
  const P0 = { x: D1, y: 0 };
  const P1 = { x: D1 - a, y: 0 };
  const P2 = { x: D1 - a - b, y: 0 };
  const P3 = { x: 1 + delta - sin, y: 1 + delta - cos };
  return { ...singleCubicData(P0, P1, P2, P3, D1, aRad), a, b, c, k, kStar, delta, denom: 1 + delta, spanPerR: D1 - delta };
}

// 保留原圆心，把半径和起弯距离各减 T，重新解一段 G² 曲线。整段法向距离仍有误差。
export function buildClosedFormOffsetCornerG3(outerD, T, alphaDeg, shiftK = null) {
  const aRad = Math.max(4, Math.min(45, alphaDeg)) * Math.PI / 180;
  const g = buildSingleCubicG3(aRad, shiftK);
  const ROut = outerD / g.D1;
  const RIn = ROut - T;
  const LIn = outerD - T;
  if (RIn <= 1e-8 || LIn <= 1e-8) return { valid: false, RIn, LIn, aIn: -1 };
  const deltaOut = g.delta * ROut;
  const sin = Math.sin(aRad), cos = Math.cos(aRad);
  const dx3 = RIn + deltaOut - RIn * sin;
  const dy3 = RIn + deltaOut - RIn * cos;
  const cIn = dy3 / sin;
  const bIn = (1.5 * cIn * cIn) / (RIn * sin);
  const aIn = LIn - dx3 - bIn - cIn * cos;
  const valid = aIn > 1e-8 && bIn > 1e-8 && cIn > 1e-8;
  return {
    valid, aIn, bIn, cIn, LIn, RIn, ROut, aRad, deltaOut,
    p0: { dx: LIn, dy: 0 },
    p1: { dx: LIn - aIn, dy: 0 },
    p2: { dx: LIn - aIn - bIn, dy: 0 },
    p3: { dx: dx3, dy: dy3 }
  };
}
