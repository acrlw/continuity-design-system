import { sampleRamp } from './integrate.js';
import { resolveSmoothLaw } from './laws.js';
import { createGeometryCache } from './cache.js';
import { quarticControls, quinticControls } from './g3-low-degree.js';

// Non-tabulated poly-g3 angles. Each segment interpolates the same integral
// at its ends. Sharing (position, tangent, curvature, dκ/ds) gives G³ even
// when neighbouring segments use different speeds. Coordinates use R = 1.
const constructedRamps = createGeometryCache(64);
function g3Endpoint(row, rate, length) {
  const x = Math.cos(row.th), y = Math.sin(row.th);
  const k = row.k, h = length;
  return {
    p:[row.x,row.y], T:[x,y], N:[-y,x], k,rate,
    // For the local parameter t, ds/dt = h. The Frenet equations give
    // P'' = h²κ N and P''' = h³(κ' N - κ² T).
    v:[h*x, h*y],
    a:[-h*h*k*y, h*h*k*x],
    j:[-(h**3)*(rate*y+k*k*x), h**3*(rate*x-k*k*y)]
  };
}

function boundaryControls({p,v,a,j}, degree, sign) {
  const r = degree, s = r*(r-1), t = s*(r-2);
  const q = p.map((x,i)=>x+sign*v[i]/r);
  const z = p.map((x,i)=>2*q[i]-x+a[i]/s);
  const b = p.map((x,i)=>3*z[i]-3*q[i]+x+sign*j[i]/t);
  return [p,q,z,b];
}

// Each end of a sextic fixes one projection of the same middle control.
// Intersect its two tangent lines. The free tangential jerk does not affect κ'.
function sexticControls(start,end) {
  const a=boundaryControls(start,6,1), b=boundaryControls(end,6,-1);
  const u=a.pop(), v=b.pop(), [x,y]=start.T, [nx,ny]=end.N;
  const distance=((v[0]-u[0])*nx+(v[1]-u[1])*ny)/(x*nx+y*ny);
  return [...a,[u[0]+distance*x,u[1]+distance*y],...b.reverse()];
}

// Move P3 and P4 only along the endpoint tangents. This leaves both G³
// conditions intact. Solve the two-variable least-squares problem for
// the normal position error at the quarter points of this integral span.
function septicControls(start,end,targets) {
  const c=[...boundaryControls(start,7,1),...boundaryControls(end,7,-1).reverse()];
  let aa=0, ab=0, bb=0, ax=0, bx=0;
  for (let i=0;i<3;i++) {
    const {x,y,th}=targets[i], t=(i+1)/4, u=1-t;
    const nx=-Math.sin(th), ny=Math.cos(th);
    let weight=u**7, error=0;
    for(let k=0;k<=7;k++) {
      error+=weight*((x-c[k][0])*nx+(y-c[k][1])*ny);
      weight*=((7-k)*t)/((k+1)*u);
    }
    const a=35*t**3*u**4*(nx*start.T[0]+ny*start.T[1]);
    const b=35*t**4*u**3*(nx*end.T[0]+ny*end.T[1]);
    aa+=a*a; ab+=a*b; bb+=b*b; ax+=a*error; bx+=b*error;
  }
  const det=aa*bb-ab*ab;
  if (det>1e-12*aa*bb) {
    const da=(ax*bb-bx*ab)/det, db=(bx*aa-ax*ab)/det;
    for (let i=0;i<2;i++) {
      c[3][i]+=da*start.T[i];
      c[4][i]+=db*end.T[i];
    }
  }
  return c;
}

export function constructG3Ramp(alpha) {
  if (!(alpha>=.5 && alpha<=88)) return null;
  const old=constructedRamps.get(alpha);
  if (old) return old;
  const {ramp,X1,Y1,ell1,aRad}=sampleRamp(resolveSmoothLaw('poly-g3'),alpha,256,88);
  // F(u) = u²(3-2u) gives dκ/ds = 6u(1-u)/ell in unit radius.
  const ends=[0,.5,1].map(u=>g3Endpoint(ramp[256*u],6*u*(1-u)/ell1,ell1/2));
  const controls={6:[],7:[]};
  for (let i=0;i<2;i++) {
    const a=ends[i], b=ends[i+1];
    controls[6].push(sexticControls(a,b));
    controls[7].push(septicControls(a,b,[1,2,3].map(j=>ramp[128*i+32*j])));
  }
  return constructedRamps.set(alpha,{
    law:'poly-g3',alpha,source:'hermite',controls,
    circleCenter:[X1-Math.sin(aRad),Y1+Math.cos(aRad)]
  });
}

// The 2×6 and 2×7 profiles above stay hot on the normal UI path. Other
// piece counts are constructed only when selected. 768 is divisible by
// 3 and by 4, so every knot and quarter point is an integration sample.
const constructedVariants=createGeometryCache(96);
// Wide caps can use angles beyond a single corner's 45° limit. Only
// extend the range for profiles checked for monotonicity up to 88°.
export function g3CapLimit(degree=7,pieces=2) {
  return pieces===2 && (degree===6 || degree===7) ? 88 : 45;
}
export function constructG3Variant(alpha,degree,pieces) {
  if (!(alpha>=.5 && alpha<=g3CapLimit(degree,pieces))) return null;
  const key=alpha+'/'+degree+'/'+pieces;
  const hit=constructedVariants.get(key);
  if (hit!==undefined) return hit;
  const steps=pieces===3?768:256;
  const {ramp,ell1}=sampleRamp(resolveSmoothLaw('poly-g3'),alpha,steps,88);
  const stride=steps/pieces, h=ell1/pieces;
  const nodes=Array.from({length:pieces+1},(_,i)=>{
    const u=i/pieces;
    return g3Endpoint(ramp[i*stride],6*u*(1-u)/ell1,h);
  });
  const controls=[];
  for(let i=0;i<pieces;i++) {
    const a=nodes[i],b=nodes[i+1];
    const c=degree===4 ? quarticControls(a,b,h) :
      degree===5 ? quinticControls(a,b,h) :
      degree===6 ? sexticControls(a,b) :
      septicControls(a,b,[1,2,3].map(j=>ramp[stride*(i+j/4)]));
    if (!c || !c.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)))
      return constructedVariants.set(key,null);
    controls.push(c);
  }
  return constructedVariants.set(key,controls);
}
