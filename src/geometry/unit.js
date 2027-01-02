import { DEFAULT_CORNER_PROFILE } from './defaults.js';
import { registeredFits } from './registered-fits.js';
import { curveKey } from './laws.js';
import { checkedCornerLaw, checkCornerCount, MAX_CORNER_SAMPLES } from './inputs.js';
import { readUnit, cacheUnit } from './cache.js';
import { smoothCubicPoint, smoothPeakK, smoothCornerCubics, smoothCubicTable, toRectCubics } from './bezier.js';
import { buildSingleCubicG2, buildSingleCubicG3 } from './single-cubic.js';
import { sampleRamp, sampleWholeCorner, getCircleEquivR, sourceAtArc } from './integrate.js';
import { fitRampSegsUnitR, fitRampSegs } from './fit-ramp.js';
import { hasWholeFit, fitWholePeak, wholeQuadrant } from './fit-whole.js';
import { pureSplitCubic, fitCompleteShoulder } from './fit-pure.js';
import { fitRegisteredCorner } from './fit-custom.js';
import { hasSquircleFit, squircleExponent, shortSquircleQuadrant, fitSquircleHalf, squircleQuadrant, sampleSquircleHalf } from './superellipse.js';

function cacheSmoothCorner(key, res, alpha, monotone = false) {
  res.aRad = alpha * Math.PI / 180;
  if (res.cubics.length) {
    // 已验证单调的超椭圆前半角在 45° 处达到峰值。仍取实际拟合的曲率。
    const peak = monotone ? smoothCubicPoint(smoothCornerCubics(res.cubics.slice(-1))[0],1).k
      : Math.max(...smoothCornerCubics(res.cubics).map(smoothPeakK));
    res.maxKPerD = Math.max(peak, res.R > 0 && res.betaRad > 0 ? 1 / res.R : 0);
  }
  cacheUnit(key, res);
  return res;
}

export function getUnit4C1A4C(lawKey = DEFAULT_CORNER_PROFILE.law, alphaDeg = DEFAULT_CORNER_PROFILE.alpha, segsPerRamp = DEFAULT_CORNER_PROFILE.segs, fitMode = 'arc', optimize = true, n, params) {
  if (params) lawKey = curveKey({ law: lawKey, params });
  const law = checkedCornerLaw(lawKey, alphaDeg, n, segsPerRamp, fitMode, optimize);
  if (lawKey === 'squircle-4' && n != null) n = squircleExponent(n);
  const aClamped = Math.max(4, Math.min(45, alphaDeg));
  const key = `4c:${lawKey}:${aClamped}:${segsPerRamp}:${fitMode}:${optimize}:${n}`;
  const cached = readUnit(key);
  if (cached !== undefined) return cached;
  if (law.kind === 'circle' || law.kind === 'micro' || (law.kind === 'squircle' && n === 2)) {
    // 等轴 Lamé 曲线 n=2 的半径就是 d，不能套用与指数缓和等对角的换算半径。
    const Rc = law.kind === 'circle' ? getCircleEquivR(aClamped) : 1;
    const res = { kind: law.kind === 'squircle' ? 'circle' : law.kind, cubics: [], R: Rc, betaRad: Math.PI / 2, maxKPerD: 1 / Rc };
    return cacheSmoothCorner(key, res, aClamped);
  }
  if (law.custom && optimize && (!registeredFits[lawKey] || ![4,8,16].includes(segsPerRamp))) {
    const res = fitRegisteredCorner(law, aClamped, segsPerRamp, fitMode, false);
    return cacheSmoothCorner(key, res, aClamped);
  }
  if (law.kind === 'squircle') {
    const full = shortSquircleQuadrant(segsPerRamp, n ?? 4);
    if (full) {
      // cubics 沿用半角接口，供弧长、等距内框和半角视图使用。
      // 仅 3C 跨过中线，外框与分段检查必须使用未切开的 quadrant。
      const half = [full[0]];
      const res = { kind:'squircle', R:0, betaRad:0 };
      if (full.length === 3) {
        half.push(pureSplitCubic(full[1], 2)[0]);
        res.quadrant = toRectCubics(full, 1);
      }
      res.cubics = toRectCubics(half, 1);
      return cacheSmoothCorner(key, res, aClamped);
    }
    const nHalf = fitMode === 'pure' ? Math.max(2, Math.round(segsPerRamp / 2)) : Math.max(2, segsPerRamp);
    const cubics = n == null ? fitRampSegs(sampleSquircleHalf(4, Math.PI / 4, 256), nHalf, 1)
      : toRectCubics(fitSquircleHalf(n, nHalf), 1);
    const res = { kind:'squircle', cubics, R: 0, betaRad: 0 };
    return cacheSmoothCorner(key, res, aClamped, n!=null && hasSquircleFit(nHalf));
  }
  if (law.kind === 'whole') {
    // G∞ 整角单峰（无圆弧平台）：对称前半角 [0 -> 45°]
    const { half, D1, maxK } = sampleWholeCorner(law, 128);
    const nHalf = fitMode === 'pure' ? Math.max(1, Math.round(segsPerRamp / 2)) : Math.max(1, segsPerRamp);
    const cubics = optimize && hasWholeFit(nHalf,lawKey)
      ? toRectCubics(fitWholePeak(nHalf,lawKey),D1) : fitRampSegs(half, nHalf, D1);
    const res = { kind:'whole', cubics, R: 0, betaRad: 0, maxKPerD: maxK * D1 };
    return cacheSmoothCorner(key, res, aClamped);
  }
  if (law.kind === 'cubic_g2' || law.kind === 'cubic_g3') {
    const aRad = aClamped * Math.PI / 180;
    const betaRad = Math.max(0, Math.PI / 2 - 2 * aRad);
    const g = law.kind === 'cubic_g3' ? buildSingleCubicG3(aRad, law.shiftK) : buildSingleCubicG2(aRad);
    const arcOff = law.kind === 'cubic_g3' ? (1 + g.delta) : 1;
    if (fitMode === 'pure') {
      const halfPts = [...g.raw];
      if (betaRad > 1e-10) {
        const halfBeta = betaRad * 0.5, nArc = 64;
        for (let i = 1; i <= nArc; i++) {
          const ang = aRad + halfBeta * (i / nArc);
          halfPts.push({ x: g.D1 - (arcOff - Math.sin(ang)), y: arcOff - Math.cos(ang), th: ang, k: 1, s: g.ell1 + halfBeta * (i / nArc) });
        }
      }
      const n = Math.max(1, Math.round(segsPerRamp / 2));
      const cubics = toRectCubics(fitCompleteShoulder(halfPts,n,lawKey,aClamped,optimize,null,g),g.D1);
      const res = { kind:'pure', cubics, R: 0, betaRad: 0, maxKPerD: g.maxK * g.D1 };
      return cacheSmoothCorner(key, res, aClamped);
    }
    const cubics = [{
      p0: { dx: 1, dy: 0 },
      p1: { dx: g.P1.x / g.D1, dy: 0 },
      p2: { dx: g.P2.x / g.D1, dy: 0 },
      p3: { dx: g.P3.x / g.D1, dy: g.P3.y / g.D1 }
    }];
    const res = { kind:'4c1a4c', cubics, R: 1 / g.D1, betaRad, maxKPerD: g.maxK * g.D1 };
    return cacheSmoothCorner(key, res, aClamped);
  }
  // In pure 8C/16C a tiny separate arc loses endpoint curvature to
  // cancellation. Use the limiting half-corner, still scaled to the exact
  // requested extent. The analytic-arc mode keeps the input angle throughout.
  const halfCount=segsPerRamp/2;
  const limit=optimize && fitMode==='pure' && [4,8].includes(halfCount)
    && (45-aClamped)*Math.PI/180 < halfCount*1e-4;
  const { ramp, ell1, X1, Y1, D1, aRad } = sampleRamp(law, limit?45:aClamped, 256, 45);
  const betaRad = Math.max(0, Math.PI / 2 - 2 * aRad);
  if (fitMode === 'pure') {
    // 整角纯 nC。拟合到对角线为止，再镜像另外 n/2 段。
    const halfPts = [...ramp];
    if (betaRad > 1e-10) {
      const halfBeta = betaRad * 0.5, nArc = 64;
      for (let i = 1; i <= nArc; i++) {
        const ang = aRad + halfBeta * (i / nArc);
        halfPts.push({ x: X1 + Math.sin(ang) - Math.sin(aRad), y: Y1 + Math.cos(aRad) - Math.cos(ang), th: ang, k: 1, s: ell1 + halfBeta * (i / nArc) });
      }
    }
    const n = Math.max(1, Math.round(segsPerRamp / 2));
    const cubics = toRectCubics(fitCompleteShoulder(halfPts,n,lawKey,limit?45:aClamped,optimize,ramp),D1);
    const res = { kind:'pure', cubics, R: 0, betaRad: 0, maxKPerD: D1 };
    return cacheSmoothCorner(key, res, aClamped);
  }
  const cubics = fitRampSegs(ramp, Math.max(1, segsPerRamp), D1, lawKey, aClamped, optimize);
  const res = { kind:'4c1a4c', cubics, R: 1 / D1, betaRad, maxKPerD: D1 };
  return cacheSmoothCorner(key, res, aClamped);
}

// 胶囊端帽。先构造一个象限，另一个象限轴对称。
export function getUnitCapsuleData(lawKey = DEFAULT_CORNER_PROFILE.law, alphaDeg = DEFAULT_CORNER_PROFILE.alpha, segsPerRamp = DEFAULT_CORNER_PROFILE.segs, fitMode = 'arc', optimize = true, n, params) {
  if (params) lawKey = curveKey({ law: lawKey, params });
  const law = checkedCornerLaw(lawKey, alphaDeg, n, segsPerRamp, fitMode, optimize);
  if (lawKey === 'squircle-4' && n != null) n = squircleExponent(n);
  const aClamped = Math.max(0, Math.min(88, alphaDeg));
  const key = `cap:${lawKey}:${aClamped}:${segsPerRamp}:${fitMode}:${optimize}:${n}`;
  const cached = readUnit(key);
  if (cached !== undefined) return cached;
  if (law.kind === 'circle' || law.kind === 'micro' || (law.kind === 'squircle' && n === 2) || aClamped < .5) {
    const res = { kind: 'circle', aRad: 0, betaFull: Math.PI, X1: 0, Y1: 0, denom: 1, spanPerR: 1, cubics: [] };
    cacheUnit(key, res); return res;
  }
  if (law.custom && optimize && (!registeredFits[lawKey] || ![4,8,16].includes(segsPerRamp))) {
    const res = fitRegisteredCorner(law, aClamped, segsPerRamp, fitMode, true);
    cacheUnit(key, res); return res;
  }
  if (law.kind === 'squircle') {
    const cubics = squircleQuadrant(n, Math.max(2, segsPerRamp));
    const res = { kind: 'squircle', aRad: Math.PI / 2, betaFull: 0, X1: 1, Y1: 1, denom: 1, spanPerR: 1, cubics };
    cacheUnit(key, res); return res;
  }
  if (law.kind === 'whole') {
    // 整角单峰用于胶囊 180° 端帽：沿完整 90° 上象限积分（F(v) 对称，峰在 45°），镜像成 180° 端帽
    const { raw, D1 } = sampleWholeCorner(law, 128);
    const normPts = raw.map(p => ({ x: p.x / D1, y: p.y / D1, th: p.th, k: p.k * D1, s: p.s / D1 }));
    const cubics = optimize && hasWholeFit(segsPerRamp/2,lawKey)
      ? wholeQuadrant(segsPerRamp,D1,fitWholePeak(segsPerRamp/2,lawKey)) : fitRampSegsUnitR(normPts, Math.max(2,segsPerRamp));
    const res = { kind: 'whole', aRad: Math.PI / 2, betaFull: 0, X1: 1, Y1: 1, denom: 1, spanPerR: 1, cubics };
    cacheUnit(key, res); return res;
  }
  if (law.kind === 'cubic_g2' || law.kind === 'cubic_g3') {
    const maxCapA = law.kind === 'cubic_g3' ? 60 : 88;
    const aRad = Math.max(.5, Math.min(maxCapA, aClamped)) * Math.PI / 180;
    const g = law.kind === 'cubic_g3' ? buildSingleCubicG3(aRad, law.shiftK) : buildSingleCubicG2(aRad);
    const denom = law.kind === 'cubic_g3' ? g.denom : 1;
    const spanPerR = law.kind === 'cubic_g3' ? g.spanPerR : g.D1;
    const betaCap = Math.max(0, Math.PI / 2 - aRad);
    const betaFull = Math.max(0, Math.PI - 2 * aRad);
    if (fitMode === 'pure') {
      const quad = [...g.raw];
      if (betaCap > 1e-10) {
        const nArc = 64;
        for (let i = 1; i <= nArc; i++) {
          const ang = aRad + betaCap * (i / nArc);
          quad.push({ x: g.D1 - (denom - Math.sin(ang)), y: denom - Math.cos(ang), th: ang, k: 1, s: g.ell1 + betaCap * (i / nArc) });
        }
      }
      const cubics = fitCompleteShoulder(quad,Math.max(2,segsPerRamp),lawKey,Math.min(maxCapA,aClamped),optimize,null,g);
      const res = { kind: 'pure', aRad: Math.PI / 2, betaFull: 0, X1: spanPerR, Y1: denom, denom, spanPerR, cubics };
      cacheUnit(key, res); return res;
    }
    const cubics = [{
      p0: { x: 0, y: 0 },
      p1: { x: g.D1 - g.P1.x, y: 0 },
      p2: { x: g.D1 - g.P2.x, y: 0 },
      p3: { x: g.X1, y: g.Y1 },
      th0: 0, th1: aRad, k0: 0, k1: 1
    }];
    const res = { kind: 'smooth', aRad, betaFull, X1: g.X1, Y1: g.Y1, denom, spanPerR, cubics };
    cacheUnit(key, res); return res;
  }
  const { ramp, ell1, X1, Y1, aRad } = sampleRamp(law, aClamped, 256, 88);
  const betaCap = Math.max(0, Math.PI / 2 - aRad);
  const betaFull = Math.max(0, Math.PI - 2 * aRad);
  const denom = Y1 + Math.cos(aRad);
  const spanPerR = X1 - Math.sin(aRad) + 1;
  if (fitMode === 'pure') {
    // 胶囊整端纯 2nC（每上/下 90° 象限用 n 段三次曲线拟合）
    const quad = [...ramp];
    if (betaCap > 1e-10) {
      const nArc = 64;
      for (let i = 1; i <= nArc; i++) {
        const ang = aRad + betaCap * (i / nArc);
        quad.push({ x: X1 + Math.sin(ang) - Math.sin(aRad), y: Y1 + Math.cos(aRad) - Math.cos(ang), th: ang, k: 1, s: ell1 + betaCap * (i / nArc) });
      }
    }
    const cubics = fitCompleteShoulder(quad,Math.max(2,segsPerRamp),lawKey,aClamped,optimize,ramp);
    const res = { kind: 'pure', aRad: Math.PI / 2, betaFull: 0, X1: spanPerR, Y1: denom, denom, spanPerR, cubics };
    cacheUnit(key, res); return res;
  }
  const cubics = fitRampSegsUnitR(ramp, Math.max(1, segsPerRamp), lawKey, aClamped, optimize);
  const res = { kind: 'smooth', aRad, betaFull, X1, Y1, denom, spanPerR, cubics };
  cacheUnit(key, res); return res;
}

// 从实际写入路径的三次曲线和圆弧取样，用相同弧长读位置、切线与曲率。
export function getFittedCornerSamples(lawKey = DEFAULT_CORNER_PROFILE.law, alpha = DEFAULT_CORNER_PROFILE.alpha, samples = 80, segs = DEFAULT_CORNER_PROFILE.segs, fitMode = 'arc', optimize = true, n, params) {
  if (params) lawKey = curveKey({ law: lawKey, params });
  checkCornerCount(samples, MAX_CORNER_SAMPLES, 'samples');
  checkedCornerLaw(lawKey, alpha, n, segs, fitMode, optimize);
  if (lawKey === 'squircle-4' && n != null) n = squircleExponent(n);
  const key = `fitted:${lawKey}:${alpha}:${samples}:${segs}:${fitMode}:${optimize}:${n}`;
  const cached = readUnit(key);
  if (cached !== undefined) return cached;
  const u = getUnit4C1A4C(lawKey, alpha, segs, fitMode, optimize, n);
  const table = smoothCubicTable(smoothCornerCubics(u.cubics), 64);
  const end = table[table.length - 1] || { s: 0, x: 1 - u.R, y: 0, th: 0 };
  const length = end.s * 2 + u.betaRad * u.R;
  const pts = Array.from({ length: samples + 1 }, (_, i) => {
    const mirror = i > samples / 2, s = length * Math.min(i, samples-i) / samples;
    let dx, dy, th, k;
    if (table.length && (s <= end.s || !u.R)) {
      const p = sourceAtArc(table, s);
      dx = 1 - p.x; dy = p.y; th = p.th; k = p.k;
    } else {
      th = end.th + (s - end.s) / u.R;
      dx = 1 - end.x + u.R * (Math.sin(end.th) - Math.sin(th));
      dy = end.y + u.R * (Math.cos(end.th) - Math.cos(th));
      k = 1 / u.R;
    }
    return mirror ? { dx: dy, dy: dx, th: Math.PI / 2 - th, k } : { dx, dy, th, k };
  });
  const res = { pts, RPerD: u.R || 1 / u.maxKPerD, maxKPerD: u.maxKPerD, length };
  cacheUnit(key, res);
  return res;
}

export function getLawKFactor(lawKey = DEFAULT_CORNER_PROFILE.law, alphaDeg = DEFAULT_CORNER_PROFILE.alpha, n = 4, params) {
  if (params) lawKey = curveKey({ law: lawKey, params });
  const law = checkedCornerLaw(lawKey, alphaDeg, n, 1, 'arc', true);
  if (lawKey === 'squircle-4') n = squircleExponent(n);
  if (lawKey === 'micro' || (lawKey === 'squircle-4' && n === 2)) return 1;
  if (lawKey === 'circle') return 1 / getCircleEquivR(alphaDeg);
  const key = `kf:${lawKey}:${alphaDeg}:${n}`;
  const cached = readUnit(key);
  if (cached !== undefined) return cached;
  let rho;
  if (law.kind === 'squircle') {
    rho = Math.SQRT2 * (1 - Math.pow(0.5, 1 / n));
  } else if (law.kind === 'whole') {
    const { half, D1 } = sampleWholeCorner(law, 128);
    const m = half[half.length - 1];
    rho = Math.hypot((D1 - m.x) / D1, m.y / D1);
  } else if (law.kind === 'cubic_g3') {
    const g3 = buildSingleCubicG3(Math.min(45, alphaDeg) * Math.PI / 180, law.shiftK);
    rho = (Math.SQRT2 * (1 + g3.delta) - 1) / g3.D1;
  } else if (law.kind === 'cubic_g2') {
    const g2 = buildSingleCubicG2(Math.min(45, alphaDeg) * Math.PI / 180);
    const c = 1 - Math.SQRT1_2;
    rho = Math.hypot(c / g2.D1, c / g2.D1);
  } else {
    const { X1, Y1, D1, aRad } = sampleRamp(law, alphaDeg, 256, 45);
    const x45 = X1 + Math.sin(Math.PI/4) - Math.sin(aRad);
    const y45 = Y1 + Math.cos(aRad) - Math.cos(Math.PI/4);
    rho = Math.hypot((D1 - x45)/D1, y45/D1);
  }
  const kf = (Math.SQRT2 - 1) / Math.max(0.05, rho);
  cacheUnit(key, kf);
  return kf;
}

// 保留旧版函数名。
export const getUnitCorner4C1A4C = getUnit4C1A4C;
