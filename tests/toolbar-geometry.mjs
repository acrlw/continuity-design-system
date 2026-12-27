import assert from 'node:assert/strict';
import { smoothCubicPoint as at } from '../src/geometry/bezier.js';
import { toolbarPair, toolbarPath } from '../src/geometry/toolbar.js';
import { eachSmoothPoint } from '../src/surfaces/flatten.js';

const close = (a,b,tol,label) => assert.ok(Math.abs(a-b) <= tol, label + ' ' + a + ' vs ' + b);
let worst = 0, count = 0;

// Solve (B(t)-P) · tangent(P) = 0 on the actual outer segments. Comparing
// equal Bézier parameters, or distances along a diagonal, would give a different test.
function measureNormal(inner, outer, gap, label) {
  for (const segment of inner) for (let j=0; j<=24; j++) {
    const p=at(segment,j/24), cos=Math.cos(p.th), sin=Math.sin(p.th);
    const project=q => (q.x-p.x)*cos+(q.y-p.y-gap)*sin;
    const curve=outer.find(c=>project(c.p3)>=-1e-10);
    assert.ok(curve, label+' has no normal intersection');
    let lo=0,hi=1;
    for (let i=0; i<42; i++) {
      const t=(lo+hi)/2;
      if(project(at(curve,t))<0)lo=t;
      else hi=t;
    }
    const q=at(curve,(lo+hi)/2);
    close(project(q),0,1e-8,label+' tangent residual');
    const distance=(q.x-p.x)*sin-(q.y-p.y-gap)*cos;
    worst=Math.max(worst,Math.abs(distance-gap));
    close(distance,gap,2e-6,label+' normal distance');
    count++;
  }
}

function checkJoins(q,label) {
  for (const cs of [q.head,q.tail]) {
    if(!cs.length)continue;
    close(at(cs[0],0).th,0,1e-8,label+' edge tangent');
    close(at(cs[0],0).k,0,1e-6,label+' edge curvature');
    for (let j=1;j<cs.length;j++) {
      const a=at(cs[j-1],1), b=at(cs[j],0);
      for(const field of ['x','y','th','k'])close(a[field],b[field],1e-6,label+' '+field);
    }
  }
  const a=at(q.head.at(-1),1), b=at(q.tail.at(-1),1);
  close(a.k,b.k,1e-6,label+' curvature');
  if(q.R)close(a.k,1/q.R,1e-6,label+' arc curvature');
  // Both ends must infer the same circle center. For all-cubic output
  // the same equations reduce to coincidence of the two endpoints.
  close(a.x-q.R*Math.sin(a.th), q.D-b.y-q.R*Math.cos(b.th),1e-7,label+' center x');
  close(a.y+q.R*Math.cos(a.th), q.V-b.x+q.R*Math.sin(b.th),1e-7,label+' center y');
  if(!q.R)close(a.th+b.th,Math.PI/2,1e-8,label+' tangent');
}

const item={w:178.5,h:32}, gap=4;
for(const law of ['poly-g3','exp-default','cubic-g3','poly-g4']) {
  for(const fitMode of ['arc','pure']) for(const segs of [4,8,16]) {
    const label=[law,fitMode,segs].join(' ');
    const pair=toolbarPair([item],gap,{law,fitMode,segs});
    const {inner,outer}=pair;
    assert.equal(outer.D,inner.D+gap);
    assert.equal(outer.V,inner.V+gap);
    if(outer.R)assert.equal(outer.R,inner.R+gap);
    checkJoins(inner,label);
    checkJoins(outer,label);
    measureNormal(inner.head,outer.head,gap,label);
    measureNormal(inner.tail,outer.tail,gap,label);
    assert.equal(toolbarPair([{...item,w:200}],gap,{law,fitMode,segs}), pair);
  }
}
// Preserve the reference value measured for the original exponential fit.
const direct=toolbarPair([item],gap,{law:'exp-default',degree:3},'parallel');
assert.equal(direct.inner.tail.length,0);
close(1/direct.outer.R,.05056839856,1e-10,'direct tip curvature');
measureNormal(direct.inner.head,direct.outer.head,gap,'parallel');
assert.equal(toolbarPair([item],gap,{},'balanced'),null);
assert.equal(toolbarPair([item,{...item,h:27}],gap,{}),null);
assert.equal(toolbarPair([item,{w:32,h:32}],gap,{}),null);
assert.equal(toolbarPair([item],gap,{},'typo'),toolbarPair([item],gap,{}));

// Verify all four mirrored corners after SVG serialization. Measure distances
// between support lines of the end items and the frame in world coordinates.
const points=(w,h,q) => {
  const pts=[];
  assert.ok(eachSmoothPoint(toolbarPath(w,h,q),.00001,(x,y)=>pts.push([x,y])));
  return pts;
};
for(const [w,h,padding] of [[740,78,4],[204.25,122,5],[390,76,3]]) {
  const {inner,outer}=toolbarPair([item],padding,{});
  const frame=points(w,h,outer), pill=points(item.w,item.h,inner);
  for (const sx of [-1,1]) for (const sy of [-1,1]) {
    const left=sx<0?padding:w-padding-item.w, top=sy<0?padding:h-padding-item.h;
    for(let i=0;i<=32;i++){
      const a=i*Math.PI/64, nx=sx*Math.cos(a), ny=sy*Math.sin(a);
      const support=ps=>ps.reduce((p,[x,y])=>Math.max(p,x*nx+y*ny),-Infinity);
      const distance=support(frame)-support(pill)-left*nx-top*ny;
      close(distance,padding,.00003,'serialized corner clearance');
    }
  }
}
console.log('Wrapped toolbar normal samples:', count, 'maximum absolute error (CSS px):', worst);
