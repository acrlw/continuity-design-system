import { DEFAULT_CORNER_PROFILE } from '../geometry/defaults.js';
import { findHighOrderFit, highOrderControls } from '../geometry/high-order.js';
import { resolveSmoothLaw } from '../geometry/laws.js';
import { getUnitCapsuleData } from '../geometry/unit.js';
import { sampleRamp } from '../geometry/integrate.js';

// Independent of rasterization and the Python solver. Arc length and position
// are measured in arc radii, curvature in multiples of the arc curvature.
function cornerEvaluator(points) {
  const n=points.length-1;
  let c=1;
  const row=points.map(([x,y],i)=>{
    const term=[c*x,c*y];
    c*=(n-i)/(i+1);
    return term;
  });
  return t=>{
    let [x,y]=row[0], power=t;
    for (let j=1; j<=n; j++) {
      x=(1-t)*x+row[j][0]*power;
      y=(1-t)*y+row[j][1]*power;
      power*=t;
    }
    return [x,y];
  };
}

export function measureCornerFit({law=DEFAULT_CORNER_PROFILE.law,alpha=DEFAULT_CORNER_PROFILE.alpha,degree=DEFAULT_CORNER_PROFILE.degree,pieces=DEFAULT_CORNER_PROFILE.pieces,segs=DEFAULT_CORNER_PROFILE.segs,steps=512}={}) {
  const fit=findHighOrderFit(law,alpha);
  let curves=highOrderControls(fit,degree,pieces);
  if (!fit || (!curves && degree!==3) || ![4,8,16].includes(segs))
    throw new RangeError('Unknown fitted profile');
  if (!Number.isInteger(steps) || steps<32 || steps>16384) throw new RangeError('Expected 32–16384 intervals per piece');
  const target=resolveSmoothLaw(law);
  const length=sampleRamp(target,alpha,4096,88).ell1;
  if (degree===3) {
    // Unit cap controls are already in radii and cover the full 0.5°–88°
    // range. A rectangular corner is limited to 4°–45°.
    curves=getUnitCapsuleData(law,alpha,segs).cubics.map(c=>[c.p0,c.p1,c.p2,c.p3].map(p=>[p.x,p.y]));
  }
  const derivative=p=>p.slice(1).map(([x,y],i)=>[(x-p[i][0])*(p.length-1),(y-p[i][1])*(p.length-1)]);
  const points=[];
  let s=0, peak=0, at=0, sum=0, previous=0;
  for (const [piece,c] of curves.entries()) {
    const v=derivative(c), pAt=cornerEvaluator(c), vAt=cornerEvaluator(v), aAt=cornerEvaluator(derivative(v));
    let startSpeed=0;
    for (let i=0; i<=steps; i++) {
      const t=i/steps, [x,y]=pAt(t), [vx,vy]=vAt(t), [ax,ay]=aAt(t);
      const speed=Math.hypot(vx,vy);
      const ds=i?(startSpeed+4*Math.hypot(...vAt((i-.5)/steps))+speed)/(6*steps):0;
      startSpeed=speed;
      s+=ds;
      const k=(vx*ay-vy*ax)/speed**3;
      const reference=target.F(Math.min(1,s/length));
      const delta=k-reference;
      if (Math.abs(delta)>peak) {peak=Math.abs(delta);at=s;}
      sum+=ds*(previous**2+delta**2)/2;
      previous=delta;
      points.push({s,x,y,k,reference,delta,piece,angle:Math.atan2(vy,vx)});
    }
  }
  return {law,alpha,degree,segments:curves.length,length,actualLength:s,peak,at,rms:Math.sqrt(sum/s),points};
}
