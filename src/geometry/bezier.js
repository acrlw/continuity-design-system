// 三次曲线在参数 t 处的位置、切向、曲率和曲率导数的符号。
// 局部坐标沿上边向右、向下为正，内法向为 (-sin θ, cos θ)。
export function smoothCubicPoint({ p0, p1, p2, p3 }, t, out = {}) {
  const u = 1 - t;
  const x0 = p1.x - p0.x, x1 = p2.x - p1.x, x2 = p3.x - p2.x;
  const y0 = p1.y - p0.y, y1 = p2.y - p1.y, y2 = p3.y - p2.y;
  const vx = 3*(x0*u*u + 2*x1*t*u + x2*t*t), vy = 3*(y0*u*u + 2*y1*t*u + y2*t*t);
  const ax = 6*((x1-x0)*u + (x2-x1)*t), ay = 6*((y1-y0)*u + (y2-y1)*t);
  const v2 = vx*vx + vy*vy, speed = Math.sqrt(v2), cross = vx*ay - vy*ax;
  out.x = p0.x*u**3 + 3*p1.x*t*u*u + 3*p2.x*t*t*u + p3.x*t**3;
  out.y = p0.y*u**3 + 3*p1.y*t*u*u + 3*p2.y*t*t*u + p3.y*t**3;
  out.th = Math.atan2(vy, vx);
  out.k = cross / (v2*speed);
  out.speed = speed;
  out.slope = 6*(vx*(y2-2*y1+y0) - vy*(x2-2*x1+x0))*v2 - 3*cross*(vx*ax + vy*ay);
  return out;
}

export function smoothPeakK(c) {
  let prev = smoothCubicPoint(c, 0), peak = prev.k;
  for (let j = 1; j <= 16; j++) {
    let lo = (j - 1)/16, hi = j/16;
    const p = smoothCubicPoint(c, hi);
    peak = Math.max(peak, p.k);
    if (prev.slope > 0 && p.slope < 0) {
      for (let i = 0; i < 28; i++) {
        const m = (lo+hi)/2;
        if (smoothCubicPoint(c, m).slope > 0) lo = m; else hi = m;
      }
      peak = Math.max(peak, smoothCubicPoint(c, (lo+hi)/2).k);
    }
    prev = p;
  }
  return peak;
}

export function smoothCornerCubics(cubics, D = 1) {
  const point = p => ({ x: (1 - p.dx)*D, y: p.dy*D });
  return cubics.map(c => ({ p0: point(c.p0), p1: point(c.p1), p2: point(c.p2), p3: point(c.p3) }));
}

// 为等弧长查询建表。每个参数小区间对速度积分，不能直接把 t 当作弧长。
export function smoothCubicTable(cubics, steps, table = []) {
  let s = 0, index = 0;
  for (const c of cubics) {
    // 辛普森积分在半步处只用到速度。保留原步数和运算顺序，省掉半步的曲率和切线计算。
    const {p0,p1,p2,p3} = c;
    const x0 = p1.x-p0.x, x1 = p2.x-p1.x, x2 = p3.x-p2.x;
    const y0 = p1.y-p0.y, y1 = p2.y-p1.y, y2 = p3.y-p2.y;
    let prev = smoothCubicPoint(c, 0, index ? undefined : table[0]);
    if (!index) { prev.s = s; table[index++] = prev; }
    for (let j = 1; j <= steps; j++) {
      const p = smoothCubicPoint(c, j / steps, table[index]);
      const t = (j - 0.5) / steps, u = 1 - t;
      const vx = 3*(x0*u*u + 2*x1*t*u + x2*t*t), vy = 3*(y0*u*u + 2*y1*t*u + y2*t*t);
      s += (prev.speed + 4 * Math.sqrt(vx*vx + vy*vy) + p.speed) / (6 * steps);
      p.s = s;
      table[index++] = p;
      prev = p;
    }
  }
  table.length = index;
  return table;
}

// 指定两端位置、切向与曲率，求两条控制边的长度。近直线或无可用正根时回退。
export function solveG2HandlesXY(A, B) {
  const dx = B.x - A.x, dy = B.y - A.y;
  const chord = Math.hypot(dx, dy);
  const dTh = B.th - A.th;
  const s = Math.sin(dTh);
  const hFallback = (2 / 3) * chord / (1 + Math.cos(dTh * 0.5));
  if (chord < 1e-8 || Math.abs(s) < 1e-10) return [hFallback, hFallback];
  const a = Math.cos(A.th) * dy - Math.sin(A.th) * dx;
  const c = dx * Math.sin(B.th) - dy * Math.cos(B.th);
  const eps = 64 * Number.EPSILON * chord;
  if (a <= eps || c <= eps) return [hFallback, hFallback];
  const k0 = Math.max(0, A.k || 0), k1 = Math.max(0, B.k || 0);
  const h1Tan = c / s, h2Tan = a / s;
  if (k0 < 1e-10 && k1 < 1e-10) return [h1Tan * 0.55, h2Tan * 0.55];
  if (k0 < 1e-10) {
    const h2 = h2Tan;
    const h1 = (c - 1.5 * k1 * h2 * h2) / s;
    return [Math.max(0.02 * h1Tan, Math.min(0.98 * h1Tan, h1)), h2];
  }
  if (k1 < 1e-10) {
    const h1 = h1Tan;
    const h2 = (a - 1.5 * k0 * h1 * h1) / s;
    return [h1, Math.max(0.02 * h2Tan, Math.min(0.98 * h2Tan, h2))];
  }
  const h1Hi = Math.min(h1Tan, Math.sqrt(Math.max(0, a / (1.5 * k0))));
  const g = h1 => {
    const h2 = (a - 1.5 * k0 * h1 * h1) / s;
    return 1.5 * k1 * h2 * h2 + s * h1 - c;
  };
  let prevH = 1e-7 * h1Hi, prevG = g(prevH);
  for (let i = 1; i <= 48; i++) {
    const curH = h1Hi * (i / 48), curG = g(curH);
    if (prevG * curG <= 0) {
      let lo = prevH, hi = curH, gLo = prevG;
      for (let it = 0; it < 36; it++) {
        const mid = 0.5 * (lo + hi), gm = g(mid);
        if (gLo * gm <= 0) hi = mid; else { lo = mid; gLo = gm; }
      }
      const h1 = 0.5 * (lo + hi);
      const h2 = (a - 1.5 * k0 * h1 * h1) / s;
      if (h1 > 1e-6 * chord && h2 > 1e-6 * chord) return [h1, h2];
    }
    prevH = curH; prevG = curG;
  }
  return [Math.min(hFallback, 0.9 * h1Tan), Math.min(hFallback, 0.9 * h2Tan)];
}

export function withEndpointData(c) {
  const a=smoothCubicPoint(c,0), b=smoothCubicPoint(c,1);
  return {...c,th0:a.th,th1:b.th,k0:a.k,k1:b.k};
}

export function toRectCubics(cubics, D1) {
  return cubics.map(s => ({
    p0: { dx: (D1 - s.p0.x) / D1, dy: s.p0.y / D1 },
    p1: { dx: (D1 - s.p1.x) / D1, dy: s.p1.y / D1 },
    p2: { dx: (D1 - s.p2.x) / D1, dy: s.p2.y / D1 },
    p3: { dx: (D1 - s.p3.x) / D1, dy: s.p3.y / D1 }
  }));
}
