import { solveG2HandlesXY, withEndpointData } from './bezier.js';
import { fitRampSegsUnitR } from './fit-ramp.js';
import { pureSplitCubic } from './fit-pure.js';
import SQUIRCLE_3C from './data/squircle-3c.json' with { type: 'json' };
import SQUIRCLE_4C_LOW from './data/squircle-4c-low.json' with { type: 'json' };
import SQUIRCLE_4C from './data/squircle-4c.json' with { type: 'json' };
import SQUIRCLE_HIGH from './data/squircle-high.json' with { type: 'json' };

export const hasSquircleFit = segments => Object.hasOwn(SQUIRCLE_HIGH, segments);

// 保留原 law 键 squircle-4。n 是每次调用自己的指数，不能修改共享曲线表。
export function squircleExponent(value) {
  // 滑杆步长为 0.05。外部输入在圆的 0.005 邻域内按圆处理，
  // 避免在短首段上使用未经验证的解。其余非刻度值保留原指数。
  if (!Number.isFinite(value)) return 4;
  return value < 2.005 ? 2 : Math.min(8, value);
}

// 对称 2C 固定直边端 κ=0、精确对角点及峰顶 dκ/ds=0 后没有自由度。
// 临界值约 2.2058898。低于此值时前半角曲率会回落，至少用 3C。
// 首个滑杆刻度 2.05 以下改用短首段的 4C 解。n=2 直接画圆弧。
function minSquircleCubics(n) {
  return n==null || n===2 ? 0 : n<2.05 ? 4 : n<2.206 ? 3 : 2;
}

// n=2.05…8.00，间隔 0.05。每行是第一接点的 x、y、切线斜率。
// 离线平衡三个法向偏差极值，同时令接点两侧 dκ/ds 相等。
// 只存三个自由量，其余控制点按精确对角位置和 G² 接续还原。

// 给定 0.05 表中相邻两行线性插值的 [x,y,m]。仅对非刻度值做修正。
// 消去直线端两控制柄和 45° 对角位置约束后，dκ/ds 跳差等于 2*jump/(9*(1+m²)³)。
function squircle3Slope(n,x,y,m) {
  const c=(2**(1-1/n)-1-x+y)*(4/3);
  function jump(t) {
    const v=c/(1-t), h=y/t, f=1-x-y-(1+t)*v;
    const e=h*h*(1-t)*f/(t*v*v), d=1+t*t;
    return t/(h*h*h)*(d*(h-x-3*e)+6*e*e/h)
      -(1-t)/(v*v*v)*(d*((1+t)*v+4*f)-6*(1+t)*f*f/v);
  }
  const eps=1e-7;
  for(let i=0;i<3;i++) m-=jump(m)*(2*eps)/(jump(m+eps)-jump(m-eps));
  return m;
}

function squircle3Controls(n) {
  const at=(n-2.05)*20, nearest=Math.round(at);
  const tick=Math.abs(at-nearest)<1e-10;
  const [x,y,slope]=tick ? SQUIRCLE_3C[nearest] :
    SQUIRCLE_3C[Math.floor(at)].map((v,j)=>v+(at%1)*(SQUIRCLE_3C[Math.ceil(at)][j]-v));
  const m=tick?slope:squircle3Slope(n,x,y,slope);
  const v=(2**(1-1/n)-1-x+y)*(4/3)/(1-m), h=y/m, b=x-h;
  const a=b-h*h*(1-m)*(1-x-y-(1+m)*v)/(m*v*v);
  return [a,b,x,y,x+v,y+m*v];
}

// Lamé 超椭圆的低段数拟合，以完整 90° 象限计。两端与直边 G²，
// 内部接点 G³，45° 处经过解析曲线。单位控制点与尺寸和接入角无关。
export function shortSquircleQuadrant(count, n) {
  count=Math.max(count,minSquircleCubics(n));
  if (count !== 2 && count !== 3) return null;
  const flip = p => ({ x: 1-p.y, y: 1-p.x });
  const p0 = { x: 0, y: 0 };
  let first, middle;
  if (count === 2) {
    // 前两条控制边水平，末边 45°。由终点 dκ/ds=0 解第二条控制边长。
    const x = 2**(-1/n), y = 1-x, b = x-y;
    const h = (y + Math.sqrt(y*y + 4*y*b/3))/2;
    first = { p0, p1: {x:b-h,y:0}, p2: {x:b,y:0}, p3: {x,y} };
  } else {
    const [a,b,x,y,hx,hy] = squircle3Controls(n);
    const q = {x,y}, h = {x:hx,y:hy};
    first = { p0, p1:{x:a,y:0}, p2:{x:b,y:0}, p3:q };
    middle = { p0:q, p1:h, p2:flip(h), p3:flip(q) };
  }
  const last = { p0:flip(first.p3), p1:flip(first.p2), p2:flip(first.p1), p3:flip(p0) };
  return middle ? [first,middle,last] : [first,last];
}

// 4C 每个半角两段。离线联合调整接点、切线与控制柄，压低最大径向偏差。
// n 接近 2 时首段很短。两张表的间隔都是 0.05，分区插值以免混合位置相距很远的接点。
// 2.00…2.15 储存 [x, y/x², m/x, v]，首尾行是插值边界，正圆直接用 A。

// 2.15…8.00 储存 [x, y−解析纵坐标, m, v]。插值偏差可防止接点在 n≈2.9 漂移。

function squircle4Half(n) {
  const X=2**(-1/n), Y=1-X, low=n<2.15;
  const table=low?SQUIRCLE_4C_LOW:SQUIRCLE_4C;
  const at=n*20-(low?40:43), nearest=Math.round(at);
  const tick=Math.abs(at-nearest)<1e-10;
  const [x,ordinate,slope,v]=tick ? table[nearest] :
    table[Math.floor(at)].map((a,i)=>a+(at%1)*(table[Math.ceil(at)][i]-a));
  const y=low ? ordinate*x*x : ordinate-Math.expm1(Math.log1p(-(x**n))/n);
  let m=low?slope*x:slope;

  // Q=(x,y)，第二段的两个控制点为 Q+v(1,m)、(X,Y)−w(1,1)。
  // 峰顶 dκ/ds=0 给出 w。第一段的两条水平控制边保证直边端 κ=0，
  // 末柄水平投影 h 由切线确定，再由 Q 两侧曲率相等解出第二条边长 e。
  const dx=X-x, dy=Y-y;
  let w,h,e;
  function join(t) {
    const s=1-t, d=1+t*t, c=dx-dy-s*v;
    w=3*c*(dx+dy-(1+t)*v)/(10*c+s*v);
    const f=dy-t*dx-s*w, b=dx+t*dy-(1+t)*w;
    h=y/t;
    e=h*h*f/(t*v*v);
    return t/h**3*(d*(h-x-3*e)+6*e*e/h)-(d*(s*w+10*f)-6*f*b/v)/v**3;
  }
  // 滑杆刻度直接还原。仅对外部传入的非刻度指数修正 dκ/ds 跳差。
  if(!tick){
    const eps=1e-7;
    for(let i=0;i<5;i++){
      const jump=join(m);
      if(Math.abs(jump)<1e-11)break;
      m-=jump*(2*eps)/(join(m+eps)-join(m-eps));
    }
  }
  join(m);
  const q={x,y};
  return [
    {p0:{x:0,y:0},p1:{x:x-h-e,y:0},p2:{x:x-h,y:0},p3:q},
    {p0:q,p1:{x:x+v,y:y+m*v},p2:{x:X-w,y:Y-w},p3:{x:X,y:Y}}
  ];
}

// 8C、16C 及分半拟合的整角 32C。离线联合优化接点、切向和控制柄，
// 依次用 2、4、8、16 范数压低径向偏差，保留整段曲率单调的解。
// 高段数按半角段数 m 分组。每行依次为 n、m−1 个内部接点的
// [x, y 相对解析值的偏差, 斜率相对解析值的偏差]，以及每段两端的柄长 / 弦长。
// 同一指数出现两次表示两支解在此切换。取右侧，避免跨分支插值。

// 插值的是对解析超椭圆的修正量。恢复几何后仍按当前 n 联立校正控制柄。
function squircleFitRow(n,rows) {
  let lo=0, hi=rows.length-1;
  while(hi-lo>1){
    const j=(lo+hi)>>1;
    if(n<rows[j][0])hi=j; else lo=j;
  }
  const a=rows[lo], b=rows[hi], t=(n-a[0])/(b[0]-a[0]);
  return t===0?a:t===1?b:a.map((v,j)=>v+(b[j]-v)*t);
}

// 矩形和胶囊共用同一半角。只缓存 3 × 120 个滑杆刻度，外部传入的
// 非刻度指数不取整，仍由单位轮廓的有界缓存复用。
const squircleHalves = new Map();
export function fitSquircleHalf(n,m) {
  if (m===2) return squircle4Half(n);
  const tick=Math.round(n*20);
  if(!SQUIRCLE_HIGH[m] || n!==tick/20)return solveSquircleHalf(n,m);
  const key=256*m+tick;
  let half=squircleHalves.get(key);
  if(!half){
    half=solveSquircleHalf(n,m);
    squircleHalves.set(key,half);
  }
  return half;
}

function solveSquircleHalf(n,m) {
  const rows=SQUIRCLE_HIGH[m], row=rows && squircleFitRow(n,rows);
  // 保留复用接口对非标准段数的原有处理。
  if (!row && n<2.10) {
    const [first,last]=squircle4Half(n);
    const [a,b]=pureSplitCubic(last,2), peakCount=Math.max(1,Math.floor(m/4));
    return [first,...pureSplitCubic(a,m-1-peakCount),...pureSplitCubic(b,peakCount)];
  }
  const X=2**(-1/n), power=Math.min(1.5,4.65/n);
  const pts=Array.from({length:m+1},(_,i)=>{
    if(row && !i)return {x:0,y:0,u:1,v:0};
    if(row && i===m)return {x:X,y:1-X,u:Math.SQRT1_2,v:Math.SQRT1_2};
    const j=1+3*(i-1), x=row?row[j]:X*(i/m)**power;
    // 接近圆时首段很短，避免直接相减损失纵坐标的有效位。
    const y=i===m?1-X:-Math.expm1(Math.log1p(-(x**n))/n);
    const Y=1-y, slope=(x/Y)**(n-1);
    if(row){
      const s=slope+row[j+2], u=1/Math.sqrt(1+s*s);
      return {x,y:y+row[j+1],u,v:u*s};
    }
    const th=i===m?Math.PI/4:Math.atan(slope);
    const k=(n-1)*(x/Y)**(n-2)/(Y**(n+1)*(1+slope*slope)**1.5);
    return {x,y,th,k,u:Math.cos(th),v:Math.sin(th)};
  });
  const N=2*m, handles=new Float64Array(N);
  const spans=Array.from({length:m},(_,i)=>{
    const a=pts[i], b=pts[i+1], x=b.x-a.x, y=b.y-a.y;
    if(row){
      const j=1+3*(m-1)+2*i, chord=Math.hypot(x,y);
      handles[2*i]=row[j]*chord;
      handles[2*i+1]=row[j+1]*chord;
    } else handles.set(solveG2HandlesXY(a,b),2*i);
    return {s:a.u*b.v-a.v*b.u, c:a.u*b.u+a.v*b.v,
      dx:x*a.u+y*a.v, dy:y*a.u-x*a.v, ex:x*b.u+y*b.v, ey:x*b.v-y*b.u};
  });
  // 局部坐标下的端点曲率和弧长导数，分别略去公共常数 2/3、2/9。
  const A=Array.from({length:N},()=>new Float64Array(N+1));
  for(let it=0;it<12;it++){
    for(const row of A)row.fill(0);
    for(let j=0;j<N;j++){
      const end=j&1, {s,c,dx,dy,ex,ey}=spans[j>>1];
      const h=handles[j], r=handles[j^1], x=(end?ex:dx)-c*r, y=end?ey:dy;
      const v=y-s*r, k=v/(h*h), d=(h*(y+9*v)-6*v*x)/h**4;
      // 对角线处向曲率上升侧保留约 2e-10 的舍入余量。
      const row=end?j:j-1;
      if(j!==N-1){
        const eq=A[Math.max(row,0)], sign=end?-1:1;
        eq[j]=-2*sign*k/h; eq[j^1]=-sign*s/(h*h);
        eq[N]-=sign*k;
      }
      if(j!==0){
        const eq=A[Math.min(row+1,N-1)];
        eq[j]=(y+9*v)/h**4-4*d/h; eq[j^1]=(-9*s*h+6*(s*x+c*v))/h**4;
        eq[N]-=d+(j===N-1?1e-9:0);
      }
    }
    // 雅可比矩阵的行只涉及相邻两段。带状消元，末列原位保存控制柄修正量。
    for(let i=0;i<N;i++){
      const stop=Math.min(N,i+3), right=Math.min(N,i+5);
      let p=i;
      for(let r=i+1;r<stop;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;
      const swap=A[i]; A[i]=A[p]; A[p]=swap;
      const row=A[i], pivot=row[i];
      row[N]/=pivot;
      for(let j=i+1;j<right;j++)row[j]/=pivot;
      for(let r=i+1;r<stop;r++){
        const q=A[r], w=q[i];
        q[N]-=w*row[N];
        for(let j=i+1;j<right;j++)q[j]-=w*row[j];
      }
    }
    let max=0;
    for(let i=N-1;i>=0;i--){
      const row=A[i];
      for(let j=i+1;j<Math.min(N,i+5);j++)row[N]-=row[j]*A[j][N];
      max=Math.max(max,Math.abs(row[N]/handles[i]));
      handles[i]+=row[N];
    }
    if(max<1e-11)break;
  }
  return spans.map((_,i)=>{
    const a=pts[i], b=pts[i+1], h=handles[2*i], r=handles[2*i+1];
    return {p0:{x:a.x,y:a.y},p1:{x:a.x+h*a.u,y:a.y+h*a.v},
      p2:{x:b.x-r*b.u,y:i===0?0:b.y-r*b.v},p3:{x:b.x,y:b.y}};
  });
}

export function squircleQuadrant(n, count) {
  const short=shortSquircleQuadrant(count,n ?? 4);
  if (short) return short.map(withEndpointData);
  // 未指定指数的旧样本保留原路径。显式传 n 时，整个范围使用同一拟合方式。
  if (n == null) return fitRampSegsUnitR(sampleSquircleHalf(4, Math.PI / 2, 256), count);
  const half=fitSquircleHalf(n,Math.max(2,Math.round(count/2)));
  const flip=p=>({x:1-p.y,y:1-p.x});
  const other=half.slice().reverse().map(c=>({p0:flip(c.p3),p1:flip(c.p2),p2:flip(c.p1),p3:flip(c.p0)}));
  return half.concat(other).map(withEndpointData);
}

export function sampleSquircleHalf(n = 4, phiMax = Math.PI / 4, N = 256) {
  const pts = [];
  let sAcc = 0;
  for (let i = 0; i <= N; i++) {
    const phi = phiMax * (i / N);
    const s = Math.sin(phi), c = Math.cos(phi);
    const x = Math.pow(s, 2 / n), y = 1 - Math.pow(c, 2 / n);
    const dx = i === 0 ? 1 : (phi >= Math.PI / 2 - 1e-9 ? 0 : (2 / n) * Math.pow(s, 2 / n - 1) * c);
    const dy = i === 0 ? 0 : (phi >= Math.PI / 2 - 1e-9 ? 1 : (2 / n) * Math.pow(c, 2 / n - 1) * s);
    const th = i === 0 ? 0 : (Math.abs(phi - Math.PI / 4) < 1e-9 ? Math.PI / 4 : (phi >= Math.PI / 2 - 1e-9 ? Math.PI / 2 : Math.atan2(dy, dx)));
    const X = x, Y = 1 - y;
    const k = (i === 0 || phi >= Math.PI / 2 - 1e-9)
      ? 0
      : ((n - 1) * Math.pow(X * Y, n - 2) / Math.pow(Math.pow(X, 2 * n - 2) + Math.pow(Y, 2 * n - 2), 1.5));
    if (i > 0) sAcc += Math.hypot(x - pts[i - 1].x, y - pts[i - 1].y);
    pts.push({ x, y, th, k, s: sAcc });
  }
  return pts;
}
