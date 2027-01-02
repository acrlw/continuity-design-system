import { DEFAULT_CORNER_PROFILE } from './defaults.js';
import { checkCornerBox, finiteCornerValue } from './inputs.js';
import { createGeometryCache } from './cache.js';
import { curveKey, resolveSmoothLaw } from './laws.js';
import { smoothCubicPoint, smoothPeakK, smoothCornerCubics, solveG2HandlesXY } from './bezier.js';
import { buildClosedFormOffsetCornerG3 } from './single-cubic.js';
import { getUnit4C1A4C, getLawKFactor } from './unit.js';
import { smoothRoundRect, emitSmoothRect, smoothRectExtent, resolveSmoothCapsule, emitSmoothCapsule, smoothCircleCapsule, smoothCapCubics, buildSmoothCapsulePath, buildSmoothRectPath } from './path.js';

// 保留原圆心的单段近似，单独供闭式构造演示使用。
export function buildClosedFormOffsetRectPath(w, h, T, outerD, { law = 'cubic-g3', alpha = DEFAULT_CORNER_PROFILE.alpha, fitMode = 'arc' } = {}) {
  checkCornerBox(w,h);
  finiteCornerValue(T, 'inset');
  finiteCornerValue(alpha, 'alpha');
  const model = resolveSmoothLaw(law), wi = w - 2*T, hi = h - 2*T;
  if (model?.kind !== 'cubic_g3' || fitMode !== 'arc' || !(wi > 0 && hi > 0)) return null;
  const cf = buildClosedFormOffsetCornerG3(smoothRectExtent(w,h,outerD), T, alpha, model.shiftK);
  if (!cf.valid || 2*cf.LIn > Math.min(wi,hi)) return null;
  const pt = p => ({ x: cf.LIn - p.dx, y: p.dy });
  const cs = [{ p0: pt(cf.p0), p1: pt(cf.p1), p2: pt(cf.p2), p3: pt(cf.p3) }];
  return emitSmoothRect(wi, hi, cf.LIn, Math.PI/2 - 2*cf.aRad > 1e-10 ? cf.RIn : 0, cs);
}

const SMOOTH_OFFSET_LIMIT = 1 - 1e-8;
// 返回外框的最小曲率半径（px），等距内缩必须严格小于该值。
// 半径取自实际拟合控制点，包括接近圆时自动增加的段。
export function getSmoothInsetLimit(w,h,options={}) {
  const {law=DEFAULT_CORNER_PROFILE.law,d=law==='micro'?5:32,alpha,n,segs,fitMode,optimize,capsule}=options;
  checkCornerBox(w,h);
  if (!(w>0 && h>0)) return 0;
  if (capsule) {
    const cap=resolveSmoothCapsule(w,h,options);
    if (cap.u.kind==='circle') return cap.R;
    const peak=Math.max(0,...smoothCapCubics(cap).map(smoothPeakK));
    return Math.min(w/2,h/2,cap.u.betaFull>1e-10?cap.R:Infinity,1/peak);
  }
  const extent=smoothRectExtent(w,h,d);
  const unit=getUnit4C1A4C(law,alpha,segs,fitMode,optimize,n,options.params);
  return extent/unit.maxKPerD;
}

// 从实际输出的三次曲线沿内法向偏移，圆弧仍按原圆心画。
// 在内框局部坐标下，起点仍为 (0,0)，所以 y 坐标还要减 T。
export function offsetSmoothCubics(cubics, T, tolerance = 0.0015) {
  if (!T) return cubics;
  const out = [];
  for (const cubic of cubics) {
    if (T > 0 && T*smoothPeakK(cubic) >= SMOOTH_OFFSET_LIMIT) return null;
    const at = t => {
      const p = smoothCubicPoint(cubic, t);
      const scale = 1 - T*p.k;
      return { x: p.x - T*Math.sin(p.th), y: p.y + T*(Math.cos(p.th)-1),
        th: p.th, k: p.k / scale, speed: p.speed * scale };
    };
    const fit = (lo, hi, A, B, depth) => {
      const dt = hi - lo;
      const [a, b] = solveG2HandlesXY(A, B);
      const c = {
        p0: A, p1: { x: A.x + a*Math.cos(A.th), y: A.y + a*Math.sin(A.th) },
        p2: { x: B.x - b*Math.cos(B.th), y: B.y - b*Math.sin(B.th) }, p3: B
      };
      // 控制边方程在极短且接近直线的区间会病态。必要时细分，最末级保留端点切向。
      const matched = a > 0 && b > 0 &&
        Math.abs(smoothCubicPoint(c,0).k - A.k) <= 1e-6*(1+Math.abs(A.k)) &&
        Math.abs(smoothCubicPoint(c,1).k - B.k) <= 1e-6*(1+Math.abs(B.k));
      if (depth === 10) {
        c.p1 = { x: A.x + dt*A.speed*Math.cos(A.th)/3, y: A.y + dt*A.speed*Math.sin(A.th)/3 };
        c.p2 = { x: B.x - dt*B.speed*Math.cos(B.th)/3, y: B.y - dt*B.speed*Math.sin(B.th)/3 };
        out.push(c); return;
      }
      // 用切向投影迭代找近点。同一个参数 t 通常不会落在同一条法线上。
      let accept = matched;
      for (let i = 1; accept && i < 8; i++) {
        const target = at(lo + dt*i/8);
        let t = i/8;
        for (let j = 0; j < 6; j++) {
          const v = smoothCubicPoint(c, t);
          const step = ((target.x-v.x)*Math.cos(v.th) + (target.y-v.y)*Math.sin(v.th)) / v.speed;
          t = Math.max(0, Math.min(1, t + step));
          if (Math.abs(step) < 1e-10) break;
        }
        const p = smoothCubicPoint(c, t);
        accept = Math.hypot(target.x-p.x, target.y-p.y) <= tolerance;
      }
      if (accept) { out.push(c); return; }
      const mid = (lo+hi)/2, M = at(mid);
      fit(lo, mid, A, M, depth+1);
      fit(mid, hi, M, B, depth+1);
    };
    fit(0, 1, at(0), at(1), 0);
  }
  return out;
}

// 内缩曲线只取决于单位轮廓、尺寸和内缩量，不依赖直边长度。
// 矩形和胶囊各自只保留当前单位轮廓，切换参数时释放旧表。
function offsetCache(toCubics) {
  let unit;
  const entries = createGeometryCache(32);
  return (shape, size, inset) => {
    if (shape !== unit) {
      entries.clear();
      unit = shape;
    }
    const key = size + ':' + inset;
    const cached = entries.get(key);
    if (cached !== undefined) return cached;
    const result = offsetSmoothCubics(toCubics(shape, size), inset);
    return entries.set(key, result);
  };
}
const offsetCap = offsetCache((u, R) => smoothCapCubics({u, R}));
const offsetRect = offsetCache((u, D) => smoothCornerCubics(u.cubics, D));

// w、h 是内胶囊尺寸，外胶囊的长短边各多 2T。旧接口的 outerH 保留。
export function buildExactOffsetCapsulePath(w, h, T, outerH, { law = DEFAULT_CORNER_PROFILE.law, alpha = DEFAULT_CORNER_PROFILE.alpha, n, params, segs = DEFAULT_CORNER_PROFILE.segs, fitMode = 'arc', optimize = true } = {}) {
  checkCornerBox(w,h);
  finiteCornerValue(T, 'inset');
  if (params) law = curveKey({law, params});
  if (!(w > 0 && h > 0)) return '';
  const opts = { law, alpha, segs, fitMode, optimize, n };
  if (!T || !(w + 2*T > 0 && h + 2*T > 0)) return buildSmoothCapsulePath(w, h, opts);
  const cap = resolveSmoothCapsule(w + 2*T, h + 2*T, opts);
  if (cap.u.kind === 'circle') return law==='squircle-4'?smoothCircleCapsule(w,h):smoothRoundRect(w, h, Math.min(w,h)/2);
  const hasArc = cap.u.betaFull > 1e-10;
  const cs = hasArc && T >= cap.R ? null : offsetCap(cap.u, cap.R, T);
  if (!cs) return buildSmoothCapsulePath(w, h, opts);
  return emitSmoothCapsule(w, h, cap.Dcap - T, hasArc ? cap.R - T : 0, cs);
}

// w、h 是外框尺寸。结果使用内框坐标，绘制时整体平移 (T,T)。
export function buildExactOffsetRectPath(w, h, T, outerD, lawKey = DEFAULT_CORNER_PROFILE.law, alpha = DEFAULT_CORNER_PROFILE.alpha, segs = DEFAULT_CORNER_PROFILE.segs, fitMode = 'arc', optimize = true, n, params) {
  checkCornerBox(w,h);
  finiteCornerValue(T, 'inset');
  if (params) lawKey = curveKey({ law: lawKey, params });
  const wi = w - 2*T, hi = h - 2*T;
  if (!(wi > 0 && hi > 0)) return '';
  const opts = { law: lawKey, alpha, segs, fitMode, optimize, n };
  const D = smoothRectExtent(w,h,outerD);
  if (!T) return buildSmoothRectPath(w, h, { ...opts, d: D });
  const u = getUnit4C1A4C(lawKey, alpha, segs, fitMode, optimize, n);
  if (!u.cubics.length || !D) return smoothRoundRect(wi, hi, D*u.R-T);
  const cs = T*u.maxKPerD >= D*SMOOTH_OFFSET_LIMIT ? null : offsetRect(u, D, T);
  if (!cs) {
    // 正则偏移已失效。按对角线处的间距重新取同形圆角，最小为直角。
    return buildSmoothRectPath(wi, hi, { ...opts, d: Math.max(0, D - T*getLawKFactor(lawKey, alpha, n)) });
  }
  return emitSmoothRect(wi, hi, D-T, u.betaRad > 1e-10 ? u.R*D - T : 0, cs);
}
