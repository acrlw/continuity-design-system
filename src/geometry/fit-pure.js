import { registeredFits } from './registered-fits.js';
import { pureParams, pureDouble } from './graph.js';
import { resolveSmoothLaw } from './laws.js';
import { smoothCubicPoint, withEndpointData } from './bezier.js';
import { fitRampSegsUnitR } from './fit-ramp.js';
import PURE_DOUBLE from './data/pure-double.json' with { type: 'json' };

// pure 的三种单段构造直接保留原曲线。无剩余圆弧时按参数等分，
// 子段控制边为原导数乘以参数跨度的三分之一。
export function pureSplitCubic(c, n) {
  const point=t=>{
    const p=smoothCubicPoint(c,t), r=p.speed/(3*n);
    return { x:p.x, y:p.y, dx:r*Math.cos(p.th), dy:r*Math.sin(p.th) };
  };
  let a=point(0);
  return Array.from({length:n},(_,i)=>{
    const b=point((i+1)/n);
    const part={p0:{x:a.x,y:a.y},p1:{x:a.x+a.dx,y:a.y+a.dy},
      p2:{x:b.x-b.dx,y:b.y-b.dy},p3:{x:b.x,y:b.y}};
    a=b;
    return part;
  });
}

export function appendShoulderArc(out,rad,end,steps) {
  const beta=Math.max(0,end.th-rad);
  const delta=beta/steps, s=Math.sin(delta), v=2*Math.sin(delta/2)**2;
  // 单位圆上每段的两条控制边等长，解 1.5h² + h sinδ = 1−cosδ，使两端曲率为 1。
  const h=2*v/(s+Math.sqrt(s*s+6*v));
  let a=out.at(-1).p3;
  for(let i=1;i<=steps;i++){
    const th=rad+i*delta;
    const b=i===steps ? {x:end.x,y:end.y} : {
      x:end.x+Math.sin(th)-Math.sin(end.th), y:end.y+Math.cos(end.th)-Math.cos(th)};
    out.push({p0:a, p1:{x:a.x+h*Math.cos(th-delta),y:a.y+h*Math.sin(th-delta)},
      p2:{x:b.x-h*Math.cos(th),y:b.y-h*Math.sin(th)},p3:b});
    a=b;
  }
}

function fitPureShoulder(pts, n, lawKey, alpha, entry) {
  const end=pts[pts.length-1], rad=alpha*Math.PI/180;
  const beta=Math.max(0,end.th-rad), table=PURE_DOUBLE[lawKey] ?? registeredFits[lawKey]?.pure;
  let out;
  if(n===2 && table){
    out=pureDouble(end,rad,pureParams(table,alpha));
  }else if(beta<1e-6){
    // 末端圆弧缩到接近零时，避免新建数值不稳定的极短三次段。
    out=table ? entry(n) : pureSplitCubic(entry(1)[0],n);
  }else{
    const count=table ? (n===4 ? 3 : n/2) : 1;
    out=entry(count).slice();
    appendShoulderArc(out,rad,end,n-count);
  }
  return out.map(withEndpointData);
}

export function fitCompleteShoulder(pts,n,lawKey,alpha,optimize,ramp,single) {
  if(!optimize || ![2,4,8,16].includes(n) || !resolveSmoothLaw(lawKey) || (n===2 && pts.at(-1).th>Math.PI/4+1e-9)){
    return fitRampSegsUnitR(pts,n);
  }
  const entry=count=>single ? [{
    p0:{x:0,y:0}, p1:{x:single.D1-single.P1.x,y:0},
    p2:{x:single.D1-single.P2.x,y:0}, p3:{x:single.X1,y:single.Y1}
  }] : fitRampSegsUnitR(ramp,count,lawKey,alpha);
  return fitPureShoulder(pts,n,lawKey,alpha,entry);
}
