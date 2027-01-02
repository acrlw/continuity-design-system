import { DEFAULT_CORNER_PROFILE } from './defaults.js';
import { checkCornerBox, finiteCornerValue } from './inputs.js';
import { getCapsuleAngleLimit } from './capsule-angle.js';
import { curveKey, resolveSmoothLaw } from './laws.js';
import { smoothCornerCubics } from './bezier.js';
import { getUnit4C1A4C, getUnitCapsuleData } from './unit.js';

// 三位小数会把很短的控制边抹平，破坏接点处曲率。去掉尾零以控制路径长度。
const smoothCoord = n => +n.toFixed(10);
export const smoothXY = (x, y) => `${smoothCoord(x)},${smoothCoord(y)}`;
export const smoothArc = (r, xy) => `A ${smoothXY(r, r)} 0 0 1 ${xy}`;

export function smoothRoundRect(w, h, r) {
  if (!(w > 0 && h > 0)) return '';
  if (!(r > 0)) return `M 0,0 L ${smoothXY(w,0)} L ${smoothXY(w,h)} L ${smoothXY(0,h)} Z`;
  r = Math.min(r, w/2, h/2);
  return [
    `M ${smoothXY(w-r,0)}`, smoothArc(r, smoothXY(w,r)),
    `L ${smoothXY(w,h-r)}`, smoothArc(r, smoothXY(w-r,h)),
    `L ${smoothXY(r,h)}`, smoothArc(r, smoothXY(0,h-r)),
    `L ${smoothXY(0,r)}`, smoothArc(r, smoothXY(r,0)), 'Z'
  ].join(' ');
}

export function smoothCubicCommands(cs, xy, reverse = false) {
  const pt = p => xy(p.x, p.y);
  return (reverse ? [...cs].reverse() : cs).map(c => reverse
    ? `C ${pt(c.p2)} ${pt(c.p1)} ${pt(c.p0)}`
    : `C ${pt(c.p1)} ${pt(c.p2)} ${pt(c.p3)}`).join(' ');
}

// 高段数超椭圆在 n 接近 2 时首段很短。保留浮点坐标，避免在 SVG 接缝处放大舍入误差。
const preciseXY = (x,y) => x+','+y;

export function emitSmoothRect(w,h,D,r,cs,fullCorner=false,precise=false) {
  const pair=precise?preciseXY:smoothXY;
  // 正数保留 10 位小数后，整数部分至多 5 位，且无需去尾零或指数表示时，
  // 该字符串已经是 String(+s) 的形式。其他数值仍按原先规则序列化。
  const fmt = precise ? String : n => {
    const s=n.toFixed(10);
    return n>=1e-6 && n<1e5 && !s.endsWith('0') ? s : String(+s);
  };
  // 前四项是各角缓入的坐标，后四项是同一点交换 x/y 后用于缓出的坐标。
  const point = p => {
    const x=D-p.x, y=p.y, X=fmt(x), Y=fmt(y);
    const wx=fmt(w-x), wy=fmt(w-y), hx=fmt(h-x), hy=fmt(h-y);
    return [wx+','+Y, wy+','+hx, X+','+hy, Y+','+X,
            wy+','+X, wx+','+hy, Y+','+hx, X+','+Y];
  };
  const head=['M '+pair(w-D,0),'L '+pair(w,h-D),'L '+pair(D,h),'L '+pair(0,D)];
  const tail=['','','',''];
  let end, last;
  for(const c of cs) {
    const start=last && c.p0.x===last.x && c.p0.y===last.y ? end : point(c.p0);
    const a=point(c.p1), b=point(c.p2);
    end=point(c.p3); last=c.p3;
    for(let i=0;i<4;i++) {
      head[i]+=' C '+a[i]+' '+b[i]+' '+end[i];
      if(!fullCorner)tail[i]=' C '+b[i+4]+' '+a[i+4]+' '+start[i+4]+tail[i];
    }
  }
  const arc=r>0?' A '+pair(r,r)+' 0 0 1 ':'';
  for(let i=0;i<4;i++) head[i]+=(arc?arc+end[i+4]:'')+tail[i];
  return head.join(' ')+' Z';
}

// d 从矩形的直角顶点量到起弯点。d 取上限时，短边上的直线恰好消失。
export function smoothRectExtent(w,h,d,strict=false) {
  finiteCornerValue(d, 'd');
  const limit=Math.min(w,h)/2;
  if(strict && (!(limit>0) || !(d>=0&&d<=limit)))throw new RangeError('起弯距离须在 0 到 '+limit+' px 之间。');
  return Math.max(0,Math.min(d,limit));
}

// 短边固定后，先按指定的曲线计算两个端帽至少需要的长边。
// minimumLength 始终对应原来请求的角形，Dcap、R、aEff 则对应实际采用的端帽。
export function resolveSmoothCapsule(w, h, { law = DEFAULT_CORNER_PROFILE.law, alpha = DEFAULT_CORNER_PROFILE.alpha, n, params, segs = DEFAULT_CORNER_PROFILE.segs, fitMode = 'arc', optimize = true, strict = false } = {}) {
  if (params) law = curveKey({law, params});
  checkCornerBox(w,h);
  finiteCornerValue(alpha, 'alpha');
  const W = Math.max(w,h), H = Math.min(w,h);
  if (!(H>0&&Number.isFinite(W)))throw new RangeError('宽和高应为正的有限数。');
  const kind = resolveSmoothLaw(law)?.kind;
  const limit = kind==='cubic_g3'?60:88;
  const make = angle => {
    const u = getUnitCapsuleData(law,angle,segs,fitMode,optimize,n), R=H/(2*u.denom);
    return { u,R,Dcap:R*u.spanPerR,aEff:u.kind==='circle'?0:angle };
  };
  const fixed=kind==='circle'||kind==='micro',hasAngle=!fixed&&kind!=='whole'&&kind!=='squircle';
  const a=fixed?0:Math.max(.5,Math.min(limit,alpha));
  if(strict&&hasAngle&&a!==alpha)throw new RangeError('端帽接入角须在 0.5° 到 '+limit+'° 之间。');
  const wanted=make(a),minimumLength=2*wanted.Dcap;
  if(W+1e-10>=minimumLength)return {...wanted,minimumLength,adjusted:hasAngle&&a!==alpha};
  if(strict)throw new RangeError('两端至少需要 '+(Math.ceil(minimumLength*1000)/1000)+' px。');
  // Fit the independent SVG transition at the same geometric limit as
  // the screen. Avoid quantizing short capsules to a half-degree grid.
  const best=make(getCapsuleAngleLimit(w,h,{law}));
  return {...best,minimumLength,adjusted:true};
}

export function emitSmoothCapsule(w, h, D, r, cs, precise = false) {
  const W = Math.max(w,h), H = Math.min(w,h);
  const pair=precise?preciseXY:smoothXY;
  const xy = w >= h ? pair : (x,y) => pair(w-y,x);
  const end = cs[cs.length-1].p3;
  return [
    `M ${xy(D,0)} L ${xy(W-D,0)}`,
    smoothCubicCommands(cs, (x,y) => xy(W-D+x,y)),
    r > 0 ? smoothArc(r, xy(W-D+end.x,H-end.y)) : '',
    smoothCubicCommands(cs, (x,y) => xy(W-D+x,H-y), true),
    `L ${xy(D,H)}`,
    smoothCubicCommands(cs, (x,y) => xy(D-x,H-y)),
    r > 0 ? smoothArc(r, xy(D-end.x,end.y)) : '',
    smoothCubicCommands(cs, (x,y) => xy(D-x,y), true), 'Z'
  ].filter(Boolean).join(' ');
}

// 两条半圆各用一条 A。也适用于直边长度恰为零的正圆。
export function smoothCircleCapsule(w,h) {
  const W=Math.max(w,h), r=Math.min(w,h)/2;
  const xy=w>=h?smoothXY:(x,y)=>smoothXY(w-y,x);
  return ['M',xy(r,0),'L',xy(W-r,0),smoothArc(r,xy(W-r,2*r)),
    'L',xy(r,2*r),smoothArc(r,xy(r,0)),'Z'].join(' ');
}

export function smoothCapCubics({ u, R }) {
  const pt = p => ({ x: p.x*R, y: p.y*R });
  return u.cubics.map(c => ({ p0: pt(c.p0), p1: pt(c.p1), p2: pt(c.p2), p3: pt(c.p3) }));
}

export function buildSmoothCapsulePath(w, h, opts = {}) {
  checkCornerBox(w,h);
  if (!(w > 0 && h > 0) && !opts.strict) return '';
  const cap = resolveSmoothCapsule(w,h,opts);
  if (cap.u.kind === 'circle') {
    if (opts.law === 'squircle-4') return smoothCircleCapsule(w,h);
    return smoothRoundRect(w, h, cap.R);
  }
  const precise=opts.law==='squircle-4' && opts.n!=null && cap.u.cubics.length>=8;
  return emitSmoothCapsule(w, h, cap.Dcap, cap.u.betaFull > 1e-10 ? cap.R : 0, smoothCapCubics(cap), precise);
}

export function buildSmoothRectPath(w, h, { law = DEFAULT_CORNER_PROFILE.law, d = law === 'micro' ? 5 : 32, alpha = DEFAULT_CORNER_PROFILE.alpha, n, params, segs = DEFAULT_CORNER_PROFILE.segs, fitMode = 'arc', optimize = true, strict = false } = {}) {
  if (params) law = curveKey({law, params});
  checkCornerBox(w,h);
  if(strict&&!(w>0&&h>0&&Number.isFinite(w+h)))throw new RangeError('宽和高应为正的有限数。');
  if (!(w > 0 && h > 0)) return '';
  if(strict&& !['whole','squircle','micro'].includes(resolveSmoothLaw(law)?.kind) && !(alpha>=4 && alpha<=45))throw new RangeError('矩形接入角须在 4° 到 45° 之间。');
  const D = smoothRectExtent(w,h,d,strict);
  const u = getUnit4C1A4C(law, alpha, segs, fitMode, optimize, n);
  if (!u.cubics.length || !D) return smoothRoundRect(w, h, D * u.R);
  if (u.quadrant) return emitSmoothRect(w, h, D, 0, smoothCornerCubics(u.quadrant, D), true);
  const precise=law==='squircle-4' && n!=null && u.cubics.length>=4;
  return emitSmoothRect(w, h, D, u.betaRad > 1e-10 ? u.R*D : 0, smoothCornerCubics(u.cubics, D), false, precise);
}
