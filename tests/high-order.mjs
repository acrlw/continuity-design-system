import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_CORNER_PROFILE, HIGH_ORDER_FITS, resolveHighOrderCorner, resolveHighOrderCapsule, getCapsuleAngleLimit, resolveSmoothCapsule } from '../src/smooth-corner.js';
import { measureCornerFit } from 'continuity-design-system/batch';
import { findHighOrderFit, highOrderControls, eachHighOrderPoint, fitHighOrderCap, highOrderQuarter } from '../src/geometry/high-order.js';
import { toolbarPair, toolbarPath } from '../src/geometry/toolbar.js';
import { highOrderSurface, smoothCoverageGrid } from '../src/surfaces/coverage.js';
import { smoothInnerPolygon, smoothOffsetReverses } from '../src/surfaces/area.js';
import { resolveSmoothLaw } from '../src/geometry/laws.js';
import { sampleRamp } from '../src/geometry/integrate.js';
import { readHighOrderTarget, validateHighOrderFits } from '../scripts/lib/high-order.mjs';

const table=JSON.parse(readFileSync(new URL('../src/geometry/data/high-order.json',import.meta.url)));
validateHighOrderFits(table);
for (const [profile,kind] of [[DEFAULT_CORNER_PROFILE,'default'],[{law:'exp-default',alpha:27},'reference']]) {
  const profiles=table.profiles.filter(f=>f.law!==profile.law || f.alpha!==profile.alpha);
  assert.throws(()=>validateHighOrderFits({profiles}),new RegExp('Missing '+kind+' high-order profile '+profile.law+'@'+profile.alpha));
}
assert.equal(table.profiles.length,HIGH_ORDER_FITS.length);
assert.ok(Object.isFrozen(HIGH_ORDER_FITS));
const broken=structuredClone(table);
broken.profiles[0].hash='old';
assert.throws(()=>validateHighOrderFits(broken),/Changed target/);
assert.throws(()=>readHighOrderTarget('poly-g2',27),/endpoint slope/);
assert.throws(()=>readHighOrderTarget('bump',27),/ramp/);
assert.throws(()=>readHighOrderTarget('poly-g3',45),/angle/);
assert.throws(()=>readHighOrderTarget('poly-g3',26.000000001),/decimal/);
assert.throws(()=>measureCornerFit({degree:8}),/Unknown/);
assert.throws(()=>measureCornerFit({degree:4,pieces:4}),/Unknown/);
assert.throws(()=>measureCornerFit({degree:4,pieces:1,law:'exp-steep'}),/Unknown/);
assert.throws(()=>measureCornerFit({steps:0}),/interval/);
const baseline=resolveHighOrderCorner(120,40);
assert.deepEqual([baseline.law,baseline.alpha,baseline.degree],['poly-g3',27,7]);
assert.deepEqual(measureCornerFit(),measureCornerFit(DEFAULT_CORNER_PROFILE));
assert.equal(measureCornerFit().segments,2);
assert.equal(findHighOrderFit().controls[7].length,2);
// Chord intersections can reverse even when the exact offset is regular.
const square=resolveHighOrderCorner(100,100,{d:20});
const chords=[];
eachHighOrderPoint(square,.00125,(x,y)=>chords.push([x,y]));
assert.equal(smoothOffsetReverses(chords,smoothInnerPolygon(chords,1)),false);
assert.equal(smoothOffsetReverses(chords,smoothInnerPolygon(chords,.9*square.R)),true);
assert.equal(resolveHighOrderCorner(80,64,{capsule:true}),null);
const compact=resolveHighOrderCapsule(80,64);
assert.ok(Math.abs(compact.alpha-14.8179195388)<1e-8);
assert.ok(Math.abs(compact.straight)<1e-8);
assert.deepEqual([compact.degree,compact.adjusted,compact.source],[7,true,'hermite']);
assert.equal(fitHighOrderCap(80,64,{degree:7,alpha:26}).alpha,compact.alpha);
assert.equal(resolveHighOrderCapsule(80,64,{law:'exp-default'}).alpha,12);
assert.equal(resolveHighOrderCapsule(80,64,{alpha:12}).source,'preset');
assert.equal(resolveHighOrderCapsule(80,64,{alpha:12}).adjusted,false);
assert.equal(resolveHighOrderCapsule(80,64,{straight:16}),null);
assert.equal(resolveHighOrderCapsule(80,64,{degree:3}),null);
assert.equal(resolveHighOrderCapsule(80,64,{optimize:false}),null);
assert.equal(resolveHighOrderCapsule(80,64,{law:'poly-g2'}),null);
assert.equal(getCapsuleAngleLimit(64,64),0);
assert.throws(()=>getCapsuleAngleLimit(0,34),RangeError);
assert.throws(()=>getCapsuleAngleLimit(80,64,{straight:17}),RangeError);
assert.throws(()=>resolveSmoothCapsule(80,64,{strict:true}),RangeError);
assert.equal(fitHighOrderCap(64,64,{degree:7,alpha:27}),null);
assert.equal(resolveHighOrderCorner(120,40,{alpha:23.456789}).source,'hermite');
assert.equal(resolveHighOrderCorner(120,40,{alpha:23.456789,law:'poly-g4'}),null);
assert.equal(resolveHighOrderCorner(120,40,{alpha:58}),null);
for(const patch of [{w:0},{degree:3},{inset:41},{optimize:false},{law:'poly-g2'},{fitMode:'pure'},{d:22},{d:NaN}])
  assert.equal(resolveHighOrderCorner(patch.w??120,40,patch),null);

function endpoint(points, i) {
  const diff=p=>p.slice(1).map(([x,y],j)=>[(x-p[j][0])*(p.length-1),(y-p[j][1])*(p.length-1)]);
  const v=diff(points),a=diff(v),j=diff(a),[vx,vy]=v.at(i),[ax,ay]=a.at(i),[jx,jy]=j.at(i);
  const speed=Math.hypot(vx,vy), w=speed**2, cross=vx*ay-vy*ax;
  return [...points.at(i),vx/speed,vy/speed,cross/speed**3,
    ((vx*jy-vy*jx)*w-3*cross*(vx*ax+vy*ay))/w**3];
}
const close=(a,b,e=2e-8)=>assert.ok(Math.abs(a-b)<=e,`${a} != ${b} ± ${e}`);
let worst=0;
function join(a,b) {
  a.forEach((x,i)=>{close(x,b[i]);worst=Math.max(worst,Math.abs(x-b[i]));});
}
const points=shape=>{
  const p=[];
  eachHighOrderPoint(shape,.002,(x,y)=>{
    assert.ok(x>=-1e-9 && x<=shape.w+1e-9 && y>=-1e-9 && y<=shape.h+1e-9);
    p.push([x,y]);
  });
  return p;
};
// Check actual one-sided derivatives at all three contacts. This catches
// apparent continuity caused by plotting a coarse polyline or smoothing κ.
for (const degree of [6,7]) {
  for (const straight of [0, .25, 4, 8, 12, 15]) {
    const opts={degree,straight};
    const shape=resolveHighOrderCapsule(80,64,opts);
    const inner=resolveHighOrderCapsule(72,56,{...opts,inset:4});
    close(shape.straight,straight,1e-8);
    close(shape.span-inner.span,4,1e-8);
    close(shape.radius-inner.radius,4,1e-8);
    assert.equal(resolveHighOrderCapsule(64,80,opts).vertical,true);
    assert.equal(resolveHighOrderCapsule(160,128,{degree,straight:2*straight}).alpha,shape.alpha);
    const max=getCapsuleAngleLimit(80,64,{straight});
    close(shape.alpha,max,1e-8);
    assert.equal(resolveHighOrderCorner(80-straight,64,{degree,alpha:max+.0001,capsule:true}),null);
    for (const segs of [4,8,16]) close(resolveSmoothCapsule(80-straight,64,{segs}).aEff,max,1e-8);
    points(shape); points(inner);
  }
  for (const alpha of [.5, .8, 2.5, 4, 10.99994831, 11.999, 12.001, compact.alpha, 26.999, 27.001, 45, 64, 88]) {
    const fit=findHighOrderFit('poly-g3',alpha);
    const [first,last]=fit.controls[degree], angle=alpha*Math.PI/180;
    const target=sampleRamp(resolveSmoothLaw('poly-g3'),alpha,4096,88);
    join(endpoint(first,0),[0,0,1,0,0,0]);
    join(endpoint(first,-1),endpoint(last,0));
    join(endpoint(last,-1),[target.X1,target.Y1,Math.cos(angle),Math.sin(angle),1,0]);
    const test=measureCornerFit({degree,alpha,steps:256});
    assert.ok(test.peak < (degree===7 ? 6e-5 : 6e-4));
    assert.ok(test.points.every(({k},i,a)=>!i || k>=a[i-1].k-1e-9));
    if (alpha===compact.alpha && degree===7) assert.ok(test.peak<2.4e-7);
  }
}

// A limited model on a long capsule should reach its angle ceiling, not
// silently fall back to the next entry in the 12° / 27° preset table.
assert.equal(resolveHighOrderCapsule(320,64,{degree:4,pieces:3,alpha:70}).alpha,45);
assert.equal(resolveHighOrderCapsule(320,64,{degree:7,pieces:2,alpha:70}).alpha,70);

// Exercise all direct constructions, including a compact cap and the lower
// numerical limit. Recheck both ends of every piece from its control net.
for (const alpha of [.5,4,compact.alpha,20.1,39.4,45]) {
  const fit=findHighOrderFit('poly-g3',alpha);
  for(const degree of [4,5,6,7])for(const pieces of [1,2,3]) {
    const curves=highOrderControls(fit,degree,pieces);
    assert.equal(curves?.length,pieces);
    const target=sampleRamp(resolveSmoothLaw('poly-g3'),alpha,4096,88);
    let prev=[0,0,1,0,0,0];
    for(const c of curves){
      join(prev,endpoint(c,0));
      prev=endpoint(c,-1);
    }
    join(prev,[target.X1,target.Y1,Math.cos(target.aRad),Math.sin(target.aRad),1,0]);
    const audit=measureCornerFit({degree,pieces,alpha,steps:128});
    assert.equal(audit.segments,pieces);
    assert.ok(audit.points.every(({k},i,a)=>!i || k>=a[i-1].k-1e-9));
    if(alpha===compact.alpha){
      const shape=resolveHighOrderCapsule(80,64,{degree,pieces});
      assert.deepEqual([shape.source,shape.degree,shape.pieces],['hermite',degree,pieces]);
      close(shape.alpha,alpha);
      points(shape);
    }
  }
}
let validated=0;
for (const {law,alpha} of HIGH_ORDER_FITS){
  const target=sampleRamp(resolveSmoothLaw(law),alpha,4096);
  const fit=findHighOrderFit(law,alpha);
  const angle=alpha*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const [cx,cy]=fit.circleCenter;
  close(cx+s,target.X1,1e-8); close(cy-c,target.Y1,1e-8);
  for(const degree of [4,5,6,7])for(const pieces of [1,2,3]) {
    const curves=highOrderControls(fit,degree,pieces);
    if(!curves && resolveSmoothLaw(law).custom)continue;
    if(law==='exp-steep' && degree===4 && pieces===1) {
      assert.equal(curves,null);
      continue;
    }
    assert.equal(curves.length,pieces);
    validated++;
    let previous=[0,0,1,0,0,0];
    for(const curve of curves){
      join(previous,endpoint(curve,0));
      previous=endpoint(curve,-1);
    }
    join(previous,[cx+s,cy-c,c,s,1,0]);
    const options={degree,pieces,law,alpha,d:18}, metrics=measureCornerFit({...options,steps:1024});
    const saved=pieces===2&&degree>=6?fit.metrics[degree]:fit.variants[pieces+'x'+degree].metrics;
    close(metrics.length,target.ell1,1e-10);
    close(metrics.peak,saved.maxK,Math.max(2e-11,saved.maxK*.001));
    close(metrics.rms,saved.rms,Math.max(2e-11,saved.rms*.001));
    let prev=0;
    for(const p of metrics.points) {assert.ok(p.k+1e-8>=prev);prev=p.k;}
    for(const [w,h,capsule] of [[128,48,false],[128,40,true],[40,128,true]]){
      const shape=resolveHighOrderCorner(w,h,{...options,capsule});
      if(!shape && capsule)continue;
      const inner=resolveHighOrderCorner(w-8,h-8,{...options,d:14,inset:4,capsule});
      close(shape.R,inner.R);close(shape.radius,inner.radius+4);close(shape.span,inner.span+4);
      const p=points(shape),q=points(inner);
      // Check the actual internal knot and the endpoint against their unit
      // normals. No sample indices or arm lengths are assumed.
      for(const ctrl of curves){
        const [x,y,tx,ty]=endpoint(ctrl,-1);
        const u=Math.max(w,h)-shape.span+shape.R*x,v=shape.R*y;
        const near=(samples,a,b)=>samples.some(([X,Y])=>Math.hypot(X-a,Y-b)<1e-7);
        assert.ok(near(p,...(shape.vertical?[w-v,u]:[u,v])));
        const X=u-4*ty,Y=v+4*tx;
        assert.ok(near(q,...(shape.vertical?[w-Y-4,X-4]:[X-4,Y-4])));
      }
    }
  }
  if(law==='exp-default'||law==='poly-g3') {
    for(const segs of [4,8,16]){
      const result=measureCornerFit({degree:3,law,alpha,segs,steps:192});
      assert.equal(result.segments,segs);assert.ok(result.peak>0&&Number.isFinite(result.rms));
    }
  }
}
// With a 21 px inner frame and a 10.5 px setback there is no straight
// edge left to trim. At 1.25× the raster is 26 px but the shape is 26.25.
for(const [w,h] of [[176,21],[21,176]]) {
  const {W,H}=smoothCoverageGrid(w,h,1.25,10.5,false,1,false);
  close(Math.min(W,H),21);
  assert.ok(highOrderSurface(W,H,10.5,DEFAULT_CORNER_PROFILE,false,9));
}
// A stretched axis only needs enough space for the two corners and a
// straight strip. At 2x, the 1 CSS px bleed adds two pixels on each side.
const stretched=(w,h,span=12,ratio=2,cap=false)=>smoothCoverageGrid(w,h,ratio,span,cap,1,false,true);
const rect=stretched(120,40);
assert.deepEqual(rect,stretched(375.5,64));
assert.deepEqual([rect.imageW,rect.imageH,rect.sliceX,rect.sliceY],[64,64,30,30]);
assert.deepEqual(stretched(128,40,28.8,2,true),stretched(224,40,28.8,2,true));
assert.equal(stretched(128,40,28.8,2,true).sliceY,0);
assert.equal(stretched(40,128,28.8,2,true).sliceX,0);
assert.equal(stretched(80,64,40,2,true).sliceX,0);
assert.equal(stretched(160,40,12,1.25).sliceX,0);
assert.equal(stretched(4096,40),null);
for(const alpha of [4,14.81792,78,84,88]){
  const pair=toolbarPair([{w:344,h:144}],4,{...DEFAULT_CORNER_PROFILE,alpha});
  const {profile}=pair.inner;
  assert.equal(profile.alpha,alpha);
  assert.equal(profile.tailAlpha,Math.min(12,alpha,90-alpha));
  assert.ok(profile.alpha+profile.tailAlpha<=90);
  points(highOrderQuarter(344,144,pair.inner));
}
// The short ramp on the vertical side of a multi-line toolbar must have the
// same centre as the horizontal one. Probe support lines in all directions,
// including the join to the vertical extension of the outside frame.
for (const law of ['poly-g3','exp-default']) for (const degree of [4,5,6,7]) for (const pieces of [1,2,3]) {
  const opts=law==='poly-g3'&&degree===7&&pieces===2?DEFAULT_CORNER_PROFILE:{law,alpha:27,degree,pieces};
  const item={w:93.25,h:32}, gap=4, w=386.5,h=78;
  const {inner,outer}=toolbarPair([item],gap,opts);
  assert.equal(inner.profile.degree,degree);
  assert.equal(inner.profile.pieces,pieces);
  assert.equal(inner.profile.tailAlpha,12);
  assert.equal(inner.profile,outer.profile);
  const {R}=inner.profile, [x,y]=findHighOrderFit(law,27).circleCenter;
  const [u,v]=findHighOrderFit(law,12).circleCenter;
  close(R*x,inner.D-R*v);close(R*y,inner.V-R*u);
  const frame=highOrderQuarter(w,h,outer);
  const button=highOrderSurface(item.w,item.h,16,{...opts,quarter:inner},true,0);
  close(frame.radius-button.radius,gap,1e-12);
  assert.ok(toolbarPath(w,h,outer).startsWith('M'));
  assert.equal(toolbarPath(w,h,outer,gap),toolbarPath(w,h,inner));
  const a=points(frame),b=points(button);
  for (const sx of [-1,1]) for (const sy of [-1,1]) {
    const left=sx<0?gap:w-gap-item.w,top=sy<0?gap:h-gap-item.h;
    for (let j=0;j<=60;j++) {
      const nx=sx*Math.cos(j*Math.PI/120),ny=sy*Math.sin(j*Math.PI/120);
      const support=ps=>ps.reduce((p,[x,y])=>Math.max(p,x*nx+y*ny),-Infinity);
      close(support(a)-support(b)-left*nx-top*ny,gap,.0021);
    }
  }
}
console.log('Checked '+validated+' fitted models across '+HIGH_ORDER_FITS.length+' targets, derivatives, fit metrics and normal offsets. Max join residual',worst);
