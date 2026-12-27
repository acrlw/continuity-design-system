import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_CORNER_PROFILE, HIGH_ORDER_FITS, resolveHighOrderCorner } from '../src/smooth-corner.js';
import { measureCornerFit } from 'continuity-design-system/batch';
import { findHighOrderFit, eachHighOrderPoint, fitHighOrderCap, highOrderQuarter } from '../src/geometry/high-order.js';
import { toolbarPair, toolbarPath } from '../src/geometry/toolbar.js';
import { highOrderSurface } from '../src/surfaces/coverage.js';
import { resolveSmoothLaw } from '../src/geometry/laws.js';
import { sampleRamp } from '../src/geometry/integrate.js';
import { readHighOrderTarget, validateHighOrderFits } from '../scripts/lib/high-order.mjs';

const table=JSON.parse(readFileSync(new URL('../src/geometry/data/high-order.json',import.meta.url)));
validateHighOrderFits(table);
assert.equal(table.profiles.length,HIGH_ORDER_FITS.length);
assert.ok(Object.isFrozen(HIGH_ORDER_FITS));
const broken=structuredClone(table);
broken.profiles[0].hash='old';
assert.throws(()=>validateHighOrderFits(broken),/Changed target/);
assert.throws(()=>readHighOrderTarget('poly-g2',27),/endpoint slope/);
assert.throws(()=>readHighOrderTarget('bump',27),/ramp/);
assert.throws(()=>readHighOrderTarget('poly-g3',45),/angle/);
assert.throws(()=>readHighOrderTarget('poly-g3',26.000000001),/decimal/);
assert.throws(()=>measureCornerFit({degree:5}),/Unknown/);
assert.throws(()=>measureCornerFit({steps:0}),/interval/);
const baseline=resolveHighOrderCorner(120,40);
assert.deepEqual([baseline.law,baseline.alpha,baseline.degree],['poly-g3',27,7]);
assert.deepEqual(measureCornerFit(),measureCornerFit(DEFAULT_CORNER_PROFILE));
assert.equal(measureCornerFit().segments,2);
assert.equal(findHighOrderFit().controls[7].length,2);
assert.equal(resolveHighOrderCorner(80,64,{capsule:true}),null);
assert.equal(fitHighOrderCap(80,64,{degree:7,law:'poly-g3',alpha:27}).alpha,12);
assert.equal(fitHighOrderCap(80,64,{degree:7,alpha:26}),null);
assert.equal(fitHighOrderCap(64,64,{degree:7,alpha:27}),null);
assert.equal(resolveHighOrderCorner(120,40,{alpha:23.456789}),null);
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
for (const {law,alpha} of HIGH_ORDER_FITS){
  const target=sampleRamp(resolveSmoothLaw(law),alpha,4096);
  const fit=findHighOrderFit(law,alpha);
  const angle=alpha*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const [cx,cy]=fit.circleCenter;
  close(cx+s,target.X1,1e-8); close(cy-c,target.Y1,1e-8);
  for(const degree of [6,7]) {
    const [first,last]=fit.controls[degree];
    join(endpoint(first,0),[0,0,1,0,0,0]);
    join(endpoint(first,-1),endpoint(last,0));
    join(endpoint(last,-1),[cx+s,cy-c,c,s,1,0]);
    const options={degree,law,alpha,d:18}, metrics=measureCornerFit({...options,steps:1024});
    const saved=fit.metrics[degree];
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
      for(const ctrl of [first,last]){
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
// The short ramp on the vertical side of a multi-line toolbar must have the
// same centre as the horizontal one. Probe support lines in all directions,
// including the join to the vertical extension of the outside frame.
for (const law of ['poly-g3','exp-default']) for (const degree of [6,7]) {
  const opts=law==='poly-g3'&&degree===7?DEFAULT_CORNER_PROFILE:{law,alpha:27,degree};
  const item={w:93.25,h:32}, gap=4, w=386.5,h=78;
  const {inner,outer}=toolbarPair([item],gap,opts);
  assert.equal(inner.profile.degree,degree);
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
console.log('Checked '+HIGH_ORDER_FITS.length+' high-order targets, derivatives, fit metrics and normal offsets. Max join residual',worst);
