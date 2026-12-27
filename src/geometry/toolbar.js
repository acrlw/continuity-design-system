import { smoothCubicPoint } from './bezier.js';
import { createGeometryCache } from './cache.js';
import { offsetSmoothCubics } from './offset.js';
import { resolveSmoothCapsule, smoothArc, smoothCubicCommands, smoothXY } from './path.js';
import { buildSingleCubicG3 } from './single-cubic.js';
import { findHighOrderFit, highOrderControls, fitHighOrderCap, highOrderQuarter, highOrderClip } from './high-order.js';

// One quarter starts on the horizontal edge and ends at the vertical tangent.
// Its horizontal reach D and vertical reach V are independent. Forcing D = V
// would turn a parallel offset into a fit of a different, symmetric corner.
const toolbarQuarters = createGeometryCache(48);
const terminalAngle = Math.PI / 180;
let terminalCurve;

function scaleQuarterCubics(cs, scale) {
  const pt = p => ({ x: scale*p.x, y: scale*p.y });
  return cs.map(c => ({ p0: pt(c.p0), p1: pt(c.p1), p2: pt(c.p2), p3: pt(c.p3) }));
}

// The all-cubic profile has no circular segment to shorten. Split at the
// required tangent by de Casteljau and match the curvature at that point.
function trimVerticalTip(cs) {
  const angle = Math.PI/2 - terminalAngle;
  const index = cs.findIndex(c => smoothCubicPoint(c, 1).th >= angle);
  if (index < 0) return null;
  const cubic = cs[index];
  let lo = 0, hi = 1;
  for (let j = 0; j < 45; j++) {
    const t = (lo + hi) / 2;
    if (smoothCubicPoint(cubic, t).th < angle) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2;
  const { x, y, k } = smoothCubicPoint(cubic, t);
  if (!(k > 0)) return null;
  const mix = (a,b) => ({ x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t });
  const p0 = cubic.p0, p1 = mix(p0, cubic.p1);
  const p2 = mix(p1, mix(cubic.p1, cubic.p2));
  const head = cs.slice(0, index);
  if (t > 1e-8) head.push({ p0, p1, p2, p3: { x, y } });
  return { head, x, y, radius: 1/k };
}

function makeToolbarQuarter(cap, height, mode) {
  const { u } = cap;
  let head = u.cubics, tail = [], width = u.spanPerR, rise = u.denom;
  const arc = u.betaFull > 1e-10;
  // At the tip of an ordinary capsule κ = 1/R. A parallel curve still has
  // κ = 1/(R+gap) there. To meet the vertical side at κ = 0, modify the
  // *inner* profile first. Reflect the same terminal cubic on the lower half.
  const needsTail = mode === 'continuous' && (u.kind === 'smooth' || u.kind === 'pure');
  if (needsTail) {
    const g = terminalCurve ??= buildSingleCubicG3(terminalAngle);
    let radius = 1;
    if (arc) {
      width += g.delta;
      rise += g.spanPerR - 1;
    } else {
      const cut = trimVerticalTip(head);
      if (!cut) return null;
      head = cut.head;
      radius = cut.radius;
      width = cut.x + radius*g.Y1;
      rise = cut.y + radius*g.X1;
    }
    const pt = p => ({ x:(g.D1-p.x)*radius, y:p.y*radius });
    tail = [{ p0:pt(g.P0), p1:pt(g.P1), p2:pt(g.P2), p3:pt(g.P3) }];
  }
  const V = height / 2, scale = V / rise;
  return {
    D: width * scale, V, R: arc ? scale : 0,
    head: scaleQuarterCubics(head, scale), tail: scaleQuarterCubics(tail, scale)
  };
}

// In the offset coordinates each straight edge is again at zero. The circular
// center stays fixed. Only the cubic parts require a numerical SVG approximation.
export function parallelQuarter(q, gap) {
  if (!gap) return q;
  const head = offsetSmoothCubics(q.head, -gap, 1e-6);
  const tail = offsetSmoothCubics(q.tail, -gap, 1e-6);
  if (!head || !tail || (q.R && q.R + gap <= 0)) return null;
  return { D:q.D+gap, V:q.V+gap, R:q.R ? q.R+gap : 0, head, tail };
}

// Aligned rows share the cap of the narrowest item. Width changes only extend
// straight edges. Explicit custom extents and mixed-height groups keep the
// independent-frame layout instead of claiming an exact common offset.
export function toolbarPair(items, gap, options, mode = 'continuous') {
  if (!items.length || mode === 'balanced' || gap < 0) return null;
  if (mode !== 'parallel') mode = 'continuous';
  const { w, h } = items.reduce((a,b) => a.w <= b.w ? a : b);
  if (w < h || items.some(item => Math.abs(item.h-h) > .001)) return null;
  if (w <= h + .001 && items.some(item => item.w > h + .001)) return null;
  const high=fitHighOrderCap(w,h,options);
  if (high) {
    const {degree,pieces,law,alpha}=high;
    // Keep the usual horizontal entry. On a vertical side a circular tip
    // would jump from 1/R to zero. Add a shorter reversed G³ ramp there.
    // Both turns share a 90° corner. At a large capsule angle, shorten
    // the tail so the intervening arc cannot reverse direction.
    const tailLimit=Math.min(12,90-alpha);
    const tailAlpha=mode==='parallel'?0:alpha>tailLimit&&highOrderControls(findHighOrderFit(law,tailLimit),degree,pieces)?tailLimit:alpha;
    const key=['high',mode,law,degree,pieces,alpha,tailAlpha,h,gap].join(':');
    const cached=toolbarQuarters.get(key);
    if (cached) return cached;
    const [x,y]=findHighOrderFit(law,alpha).circleCenter;
    const [u,v]=tailAlpha?findHighOrderFit(law,tailAlpha).circleCenter:[0,1];
    // The two expressions for the centre, (Rx,Ry) and (D-Rv,V-Ru),
    // must agree. V is fixed by the row height.
    const V=h/2,R=V/(y+u),D=R*(x+v);
    if (2*D<=w+1e-8) {
      const profile={law,degree,pieces,alpha,tailAlpha,R};
      const inner={D,V,R,profile,offset:0,key:key+':item'};
      const outer={D:D+gap,V:V+gap,R:R+gap,profile,offset:-gap,key:key+':frame'};
      return toolbarQuarters.set(key,{inner,outer});
    }
  }
  const cap = resolveSmoothCapsule(w, h, options);
  const key = [mode, options.law, cap.aEff, h, gap, options.segs, options.n,
    options.fitMode, options.optimize].join(':');
  const cached = toolbarQuarters.get(key);
  if (cached && cached.unit === cap.u) return cached;
  const inner = makeToolbarQuarter(cap, h, mode);
  if (!inner || 2*inner.D > w + 1e-8) return null;
  const outer = parallelQuarter(inner, gap);
  if (!outer) return null;
  inner.key = key + ':item';
  outer.key = key + ':frame';
  return toolbarQuarters.set(key, { inner, outer, unit:cap.u });
}

export function toolbarPath(w, h, quarter, inset = 0) {
  if (quarter.profile) {
    const shape=highOrderQuarter(w,h,quarter,inset);
    return shape?highOrderClip(shape):'';
  }
  const q = inset ? parallelQuarter(quarter, -inset) : quarter;
  if (!q || w < 2*q.D - 1e-7 || h < 2*q.V - 1e-7) return '';
  const { D, V, R, head, tail } = q;
  const end = head.at(-1)?.p3 ?? { x:0, y:0 };
  const tip = tail.at(-1)?.p3 ?? { x:0, y:0 };
  const commands = ['M ' + smoothXY(D, 0), 'L ' + smoothXY(w-D, 0)];
  function quarterPath(xy, reverse) {
    const side = (x,y) => xy(D-y, V-x);
    const first = smoothCubicCommands(head, xy, reverse);
    const last = smoothCubicCommands(tail, side, !reverse);
    const arc = R ? smoothArc(R, reverse ? xy(end.x,end.y) : side(tip.x,tip.y)) : '';
    commands.push(reverse ? last : first, arc, reverse ? first : last);
  }
  quarterPath((x,y) => smoothXY(w-D+x, y), false);
  if (h > 2*V) commands.push('L ' + smoothXY(w,h-V));
  quarterPath((x,y) => smoothXY(w-D+x, h-y), true);
  commands.push('L ' + smoothXY(D, h));
  quarterPath((x,y) => smoothXY(D-x, h-y), false);
  if (h > 2*V) commands.push('L ' + smoothXY(0,V));
  quarterPath((x,y) => smoothXY(D-x, y), true);
  return commands.filter(Boolean).join(' ') + ' Z';
}
