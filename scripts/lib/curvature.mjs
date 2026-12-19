// 直接由控制点求切线和曲率，避免读到拟合器标注的目标值。
export function measure([a, b, c, d], t) {
  const u = 1 - t;
  const v = axis => 3 * (u*u*(b[axis]-a[axis]) + 2*u*t*(c[axis]-b[axis]) + t*t*(d[axis]-c[axis]));
  const acc = axis => 6 * (u*(a[axis]-2*b[axis]+c[axis]) + t*(b[axis]-2*c[axis]+d[axis]));
  const x = v('x'), y = v('y');
  return { th: Math.atan2(y, x), k: (x*acc('y') - y*acc('x')) / Math.hypot(x, y)**3 };
}

// 对每个角度检查整段曲线。令 v = B′/3、C = det(v,v′)、V = v·v，
// 则曲率导数与 2 C′ V − 3 C V′ 同号。用五次 Bernstein 系数的凸包
// 判断非负性，正负混合时二分，避免采样漏掉接点附近的极短回落。
function nonnegative(values, depth = 0) {
  if (values.every(v => v >= 0)) return true;
  if (!(values[0] >= 0 && values[5] >= 0) || depth === 20) return false;
  const work = values.slice(), left = [work[0]], right = [work[5]];
  for (let n = 5; n > 0; n--) {
    for (let i = 0; i < n; i++) work[i] = (work[i] + work[i+1])/2;
    left.push(work[0]);
    right.push(work[n-1]);
  }
  return nonnegative(left, depth+1) && nonnegative(right.reverse(), depth+1);
}

export function rises({ p0, p1, p2, p3 }, flatEnd = false) {
  const edge = (a, b) => [b.x-a.x, b.y-a.y];
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1];
  const det = (a, b) => a[0]*b[1] - a[1]*b[0];
  const a = edge(p0,p1), b = edge(p1,p2), c = edge(p2,p3);
  if (!(a[0] > 0 && b[0] > 0 && c[0] > 0)) return false;
  const C = [2*det(a,b), det(a,c), 2*det(b,c)];
  const V = [dot(a,a), dot(a,b), (dot(a,c)+2*dot(b,b))/3, dot(b,c), dot(c,c)];
  const q = Array(6).fill(0);
  for (let i=0; i<2; i++) for (let j=0; j<5; j++) {
    q[i+j] += 4*(C[i+1]-C[i])*V[j]*[1,4,6,4,1][j];
  }
  for (let i=0; i<3; i++) for (let j=0; j<4; j++) {
    q[i+j] -= 12*C[i]*(V[j+1]-V[j])*[1,2,1][i]*[1,3,3,1][j];
  }
  // 对称中点的理论斜率为零。只容许该端点出现双精度运算的舍入尾差。
  if (flatEnd === true && Math.abs(q[5]) < 18 * V[4]**3 * 1e-11) q[5]=0;
  return nonnegative(q.map((v,i) => v/[1,5,10,10,5,1][i]));
}

// 矩形控制点以起弯距离为单位，转换到与胶囊相同的局部坐标。
export function rectSpans(unit) {
  const point = p => ({ x: 1-p.dx, y: p.dy });
  return unit.cubics.map(c => ({
    p0: point(c.p0), p1: point(c.p1), p2: point(c.p2), p3: point(c.p3)
  }));
}

// 从控制点独立计算 dκ/ds，检查曲率梳在内部接点处是否折断。
export function curvatureSlope(c, t) {
  const points=[c.p0,c.p1,c.p2,c.p3];
  const axis=k=>{
    const [a,b,d,e]=points.map(p=>p[k]), u=1-t;
    return [3*((b-a)*u*u+2*(d-b)*u*t+(e-d)*t*t),
      6*((a-2*b+d)*u+(b-2*d+e)*t),6*(e-3*d+3*b-a)];
  };
  const [x,xx,xxx]=axis('x'),[y,yy,yyy]=axis('y'),v=x*x+y*y;
  return ((x*yyy-y*xxx)*v-3*(x*yy-y*xx)*(x*xx+y*yy))/v**3;
}
