import { DEFAULT_CORNER_PROFILE } from './defaults.js';
import { getCapsuleAngleLimit } from './capsule-angle.js';
import { constructG3Ramp, constructG3Variant, g3CapLimit } from './g3-hermite.js';
import highOrderData from './data/high-order.json' with { type: 'json' };
import { resolveSmoothLaw, curveKey } from './laws.js';
import { createGeometryCache } from './cache.js';

// The same fitted profiles are shared by surface masks, the area
// renderer and WebGL. Keep degree separate from the SVG segment count.
const highOrderRamps = createGeometryCache(64);

// Size and colour never change a unit profile. Both law and angle do.
const highOrderIndex = new Map(highOrderData.profiles.map(p=>[p.law+'@'+p.alpha,p]));
export function findHighOrderFit(law=DEFAULT_CORNER_PROFILE.law, alpha=DEFAULT_CORNER_PROFILE.alpha) {
  if (typeof law !== 'string' || !Number.isFinite(alpha)) return null;
  return highOrderIndex.get(law+'@'+alpha) ?? (law==='poly-g3' ? constructG3Ramp(alpha) : null);
}
export function highOrderControls(fit,degree,pieces=2) {
  if (!fit || ![4,5,6,7].includes(degree) || ![1,2,3].includes(pieces)) return null;
  if (pieces===2 && degree>=6) return fit.controls[degree];
  return fit.source==='hermite' ? constructG3Variant(fit.alpha,degree,pieces)
    : fit.variants?.[pieces+'x'+degree]?.controls??null;
}
export const HIGH_ORDER_FITS = Object.freeze(highOrderData.profiles.map(p=>Object.freeze({
  law:p.law, alpha:p.alpha, label:resolveSmoothLaw(p.law).label
})));

/**
 * w and h describe the visible box. d is its tangent distance. inset is
 * cumulative and refers to the original outer curve, never to a refitted one.
 * Return null rather than changing the requested angle or clipping a short cap.
 */
export function resolveHighOrderCorner(w, h, options = {}) {
  const { degree = DEFAULT_CORNER_PROFILE.degree, pieces = DEFAULT_CORNER_PROFILE.pieces, d = 12, capsule = false, inset = 0, law = DEFAULT_CORNER_PROFILE.law,
    alpha = DEFAULT_CORNER_PROFILE.alpha, fitMode = 'arc', optimize = true, quarter } = options;
  if (fitMode !== 'arc' || !optimize || quarter ||
      (options.params && curveKey({law,params:options.params}) !== law)) return null;
  const fit = findHighOrderFit(law, alpha);
  if (!highOrderControls(fit,degree,pieces) || (!capsule && (alpha<4 || alpha>45))) return null;
  if (![w,h,inset].every(Number.isFinite) || w <= 0 || h <= 0 || inset < 0 ||
      (!capsule && !Number.isFinite(d))) return null;
  const [cx, cy] = fit.circleCenter;
  const short = Math.min(w,h), long = Math.max(w,h);
  const R = capsule ? (short/2 + inset)/cy : (d + inset)/(cx + cy);
  const span = capsule ? (1 + cx)*R - inset : d;
  if (!Number.isFinite(R) || R - inset <= 1e-6 || !(span > 0) ||
      2*span > (capsule ? long : short) + 1e-7) return null;
  return { w,h,degree,pieces,law,alpha:fit.alpha,source:fit.source??'preset',capsule,vertical:capsule && h>w,inset,span,R,radius:R-inset };
}

// The strict query above never changes a requested angle. This adapter solves
// the original outer box first, including any requested straight run. An inset
// retains the same circle centre and tangent contacts as the outer capsule.
export function resolveHighOrderCapsule(w,h,options={}) {
  const {law=DEFAULT_CORNER_PROFILE.law, alpha=DEFAULT_CORNER_PROFILE.alpha, inset=0, straight=0}=options;
  if (![w,h,straight,inset].every(Number.isFinite) || Math.min(w,h)<=0 || inset<0 ||
      straight<0 || straight>Math.abs(w-h) || !findHighOrderFit(law,alpha)) return null;
  const limits={...options,capsule:true,inset};
  let best=resolveHighOrderCorner(w,h,limits);
  const long=Math.max(w,h);
  if (!best || 2*best.span+straight>long+1e-9) {
    const max=getCapsuleAngleLimit(w+2*inset,h+2*inset,{law,straight});
    const actual=Math.min(alpha,max,law==='poly-g3'?g3CapLimit(options.degree,options.pieces):Infinity);
    best=actual ? resolveHighOrderCorner(w,h,{...limits,alpha:actual}) : null;
    // Other curvature laws have discrete optimized fits. Do not relabel
    // a polynomial, or a pair of unvalidated controls, as one of those laws.
    if (!best) for (const item of HIGH_ORDER_FITS) {
      if (item.law!==law || item.alpha>actual || item.alpha<=(best?.alpha??0)) continue;
      best=resolveHighOrderCorner(w,h,{...limits,alpha:item.alpha})??best;
    }
  }
  return best && {...best,requestedAlpha:alpha,adjusted:best.alpha!==alpha,
    straight:Math.max(0,long-2*best.span)};
}

export function fitHighOrderCap(w,h,options,inset=0) {
  if (!(options.degree>3)) return null;
  return resolveHighOrderCapsule(w,h,{...options,inset});
}

// A wrapped toolbar and its buttons share *one* asymmetric corner. The
// signed offset is measured from the button. Negative moves outwards.
export function highOrderQuarter(w,h,q,t=0) {
  if (!q?.profile) return null;
  const {law,degree,pieces,alpha,tailAlpha,R}=q.profile;
  const inset=q.offset+t, span=q.D-t, rise=q.V-t, radius=R-inset;
  if (w<2*span-1e-6||h<2*rise-1e-6||Math.min(span,rise,radius)<=0) return null;
  return {w,h,law,degree,pieces,alpha,tailAlpha,R,inset,span,rise,radius};
}

// Recursively split the actual polynomial. At a parallel offset, the endpoint
// normal follows from the final two controls of each subarc. A convex inward
// offset below the curvature radius has a shorter projection on every chord.
function highOrderRamp(shape, tolerance) {
  const {degree,R,inset} = shape;
  const key = [shape.law,shape.alpha,degree,shape.pieces,R,inset,tolerance].join('/');
  const old = highOrderRamps.get(key);
  if (old) return old;
  const out = [[0,0]];
  // A parallel curve outside the original can magnify the sagitta.
  const eps = tolerance/Math.max(R,R-inset);
  function visit(p, depth) {
    const [x,y] = p[0], [u,v] = p[degree];
    const dx = u-x, dy = v-y, limit = eps*Math.hypot(dx,dy);
    for (let j=1; depth<18 && j<degree; j++) {
      const [a,b] = p[j];
      if (Math.abs((a-x)*dy - (b-y)*dx) <= limit) continue;
      const left = [p[0]], right = [p[degree]];
      let row = p;
      for (let k=degree; k>0; k--) {
        const next = new Array(k);
        for (let i=0; i<k; i++) {
          next[i] = [(row[i][0]+row[i+1][0])/2, (row[i][1]+row[i+1][1])/2];
        }
        left.push(next[0]);
        right.push(next[k-1]);
        row = next;
      }
      visit(left, depth+1);
      visit(right.reverse(), depth+1);
      return;
    }
    const [a,b] = p[degree-1];
    const t = inset ? inset/Math.hypot(u-a,v-b) : 0;
    out.push([R*u - t*(v-b), R*v + t*(u-a) - inset]);
  }
  for (const p of highOrderControls(findHighOrderFit(shape.law,shape.alpha),degree,shape.pieces)) visit(p,0);
  return highOrderRamps.set(key,out);
}

function eachToolbarPoint(shape,tolerance,add) {
  const {w,h,span:D,rise:V,alpha,tailAlpha,R,radius,inset,law}=shape;
  const [cx,cy]=findHighOrderFit(law,alpha).circleCenter;
  const path=highOrderRamp(shape,tolerance).slice();
  const a=alpha*Math.PI/180,b=(90-tailAlpha)*Math.PI/180;
  const n=Math.max(1,Math.ceil((b-a)/Math.sqrt(8*tolerance/radius)));
  for (let i=1;i<n;i++) {
    const theta=a+(b-a)*i/n;
    path.push([R*cx+radius*Math.sin(theta),R*cy-inset-radius*Math.cos(theta)]);
  }
  if (tailAlpha) {
    const tail=highOrderRamp({...shape,alpha:tailAlpha},tolerance);
    for (let i=tail.length-1;i>=0;i--) path.push([D-tail[i][1],V-tail[i][0]]);
  } else path.push([D,V]);
  for (const [x,y] of path) add(w-D+x,y);
  for (let i=path.length-1;i>=0;i--) add(w-D+path[i][0],h-path[i][1]);
  for (const [x,y] of path) add(D-x,h-y);
  for (let i=path.length-1;i>=0;i--) add(D-path[i][0],path[i][1]);
  return true;
}

// Walk clockwise once. The first transition starts along the horizontal side.
// Sample the circle from its exact centre and radius, independently of degree.
export function eachHighOrderPoint(shape, tolerance, add) {
  if (shape.rise!==undefined) return eachToolbarPoint(shape,tolerance,add);
  const { w,h,capsule,vertical,R,span,inset,radius } = shape;
  const ramp = highOrderRamp(shape,tolerance);
  const fit = findHighOrderFit(shape.law,shape.alpha);
  const [cx,cy] = fit.circleCenter;
  const start = fit.alpha*Math.PI/180;
  const sweep = (capsule ? Math.PI : Math.PI/2) - 2*start;
  const n = Math.max(1,Math.ceil(sweep/Math.sqrt(8*tolerance/radius)));
  const long = Math.max(w,h), short = Math.min(w,h);
  for (let corner=0; corner<(capsule?2:4); corner++) {
    const point = (x,y) => {
      if (capsule) {
        const u = corner ? span-x : long-span+x, v = corner ? short-y : y;
        if (vertical) add(short-v,u); else add(u,v);
      } else if (corner===0) add(w-span+x,y);
      else if (corner===1) add(w-y,h-span+x);
      else if (corner===2) add(span-x,h-y);
      else add(y,span-x);
    };
    for (const [x,y] of ramp) point(x,y);
    for (let i=1; i<n; i++) {
      const t = start+sweep*i/n;
      point(R*cx + radius*Math.sin(t), R*cy-inset - radius*Math.cos(t));
    }
    for (let i=ramp.length-1; i>=0; i--) {
      const [x,y] = ramp[i];
      if (capsule) point(x,short-y);
      else point(span-y,span-x);
    }
  }
  return true;
}

// A screen-only clip for browsers without coverage masks or very large panels.
// Never exposed as a cubic SVG export or as an exact polynomial path.
export function highOrderClip(shape, tolerance = .002) {
  const pairs = [];
  eachHighOrderPoint(shape,tolerance,(x,y)=>pairs.push(+x.toFixed(6)+','+(+y.toFixed(6))));
  return 'M'+pairs.join('L')+'Z';
}
