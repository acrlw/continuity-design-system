import { solveG2HandlesXY, withEndpointData, toRectCubics } from './bezier.js';
import { sampleRamp, sampleWholeCorner, sourceAtArc } from './integrate.js';
import { wholeQuadrant } from './fit-whole.js';
import { appendShoulderArc } from './fit-pure.js';

// 在端点切向基底下，三条控制边的系数是 (l,0)、(a,b)、(0,r)。
// 令 v=B′/3、C=det(v,v′)/sin(转角)、V=v·v。检验 (2C′V−3CV′)/4
// 的 Bernstein 系数全正，无需逐点采样即可判定整段曲率递增。
function risingHandles(l, r, a, b, cos) {
  const c0=2*l*b, c1=l*r, c2=2*a*r, d=c1-c0, e=c2-c1;
  const v0=l*l, v1=l*(a+b*cos), v2=(l*r*cos+2*(a*a+b*b+2*a*b*cos))/3;
  const v3=r*(b+a*cos), v4=r*r;
  const u0=v1-v0, u1=v2-v1, u2=v3-v2, u3=v4-v3;
  const eps=1e-10*c1*(v0+v4);
  return d*v0-3*c0*u0>eps && e*v4-3*c2*u3>eps &&
    4*d*v1+e*v0-3*(3*c0*u1+2*c1*u0)>eps &&
    d*v4+4*e*v3-3*(2*c1*u3+3*c2*u2)>eps &&
    6*d*v2+4*e*v1-3*(3*c0*u2+6*c1*u1+c2*u0)>eps &&
    4*d*v3+6*e*v2-3*(c0*u3+6*c1*u2+3*c2*u1)>eps;
}

// 同时按弧长和转角分段。长直段少分配控制点，转角集中的部分保留足够分辨率。
function fitProfile(points, n, end=points.at(-1)) {
  const cuts=[points[0]];
  const weight=p=>.43*p.s/end.s+.57*p.th/end.th;
  let j=0;
  for(let i=1;i<n;i++){
    const goal=i/n;
    while(j<points.length-2 && weight(points[j+1])<goal)j++;
    const a=points[j], b=points[j+1], t=(goal-weight(a))/(weight(b)-weight(a));
    cuts.push(sourceAtArc(points,a.s+Math.min(1,t)*(b.s-a.s)));
  }
  cuts.push(end);
  for(let i=n-1;i>=1;i--){
    const next=cuts[i+1], p=cuts[i];
    // 零曲率平台用极微弱的线性曲率和对应的二次转角避免奇异。
    // 三次曲线无法精确表示圆弧，在非零平台上按转角四次方预留曲率增量。
    const u=p.s/end.s, flat=1e-9;
    const th=Math.min(next.th-1e-14,Math.max(p.th,end.th*flat*u*u));
    const k=Math.max(p.k,2*end.th*flat*u/end.s);
    const floor=Math.max(1e-8,.12*(next.th-th)**4);
    cuts[i]={...p,th,k:Math.min(k,next.k*(1-floor))};
  }
  const curves=[];
  let p0={x:0,y:0};
  for(let i=0;i<n;i++){
    const A=cuts[i], B=cuts[i+1], turn=B.th-A.th;
    const s=Math.sin(turn), cos=Math.cos(turn), f=1.5*B.k/s, g=1.5*A.k/s;
    const ax=Math.cos(A.th), ay=Math.sin(A.th), bx=Math.cos(B.th), by=Math.sin(B.th);
    const chord=((B.x-A.x)*(ax+bx)+(B.y-A.y)*(ay+by))/(1+cos);
    const [l,r]=solveG2HandlesXY(A,B);
    let L=l,R=r;
    if(Math.abs(l+r+f*r*r+g*l*l-chord)>1e-9 || !risingHandles(l,r,f*r*r,g*l*l,cos)){
      // 首先固定弦长在角平分线上的投影，令两条控制边的长度比逐渐趋向 1。
      // 无可行解时，从平均曲率对应的等长控制边向原解插值。
      const v=2*Math.sin(turn/2)**2;
      const h=4*v/(s+Math.sqrt(s*s+6*v))/(A.k+B.k);
      L=R=h;
      for(let pass=0;pass<2;pass++){
        let lo=0,hi=1;
        for(let k=0;k<12;k++){
          const t=(lo+hi)/2, z=t*(l-r)/(l+r);
          const H=chord/(1+Math.sqrt(1+(g*(1+z)**2+f*(1-z)**2)*chord));
          const x=pass ? h+t*(l-h) : H*(1+z);
          const y=pass ? h+t*(r-h) : H*(1-z);
          if(risingHandles(x,y,f*y*y,g*x*x,cos)){L=x;R=y;lo=t;}else hi=t;
        }
        if(lo>0)break;
      }
    }
    // 首尾切向和控制边长度给定后，用两端曲率直接解出中间控制边。
    const a=f*R*R, b=g*L*L;
    const p1={x:p0.x+L*ax,y:p0.y+L*ay};
    const p2={x:p1.x+a*ax+b*bx,y:p1.y+a*ay+b*by};
    const p3={x:p2.x+R*bx,y:p2.y+R*by};
    curves.push({p0,p1,p2,p3});
    p0=p3;
  }
  return curves;
}

// 注册曲线不复用其他曲线的拟合表。施加单调约束后，接点位置可能稍有移动，
// 按实际控制点反求半径与镜像轴，保证圆弧接入和首尾闭合。
export function fitRegisteredCorner(law, angle, segs, mode, capsule) {
  const pure=mode==='pure', whole=law.kind==='whole';
  const halfCount=capsule ? whole : pure;
  const n=Math.max(1,Math.round(halfCount ? segs/2 : segs));
  if(whole){
    const curves=fitProfile(sampleWholeCorner(law).half,n);
    const tip=curves.at(-1).p3, D=tip.x+tip.y;
    return capsule
      ? {kind:'whole',aRad:Math.PI/2,betaFull:0,X1:1,Y1:1,denom:1,spanPerR:1,cubics:wholeQuadrant(2*n,D,curves)}
      : {kind:'whole',cubics:toRectCubics(curves,D),R:0,betaRad:0};
  }
  const {ramp,aRad}=sampleRamp(law,angle,256,capsule?88:45);
  const target=capsule?Math.PI/2:Math.PI/4, beta=target-aRad;
  const arcEnd=p=>({x:p.x+Math.sin(target)-Math.sin(aRad),y:p.y+Math.cos(aRad)-Math.cos(target),th:target});
  let curves;
  if(!pure){
    curves=fitProfile(ramp,n);
  }else if(n<=2 || beta<n*1e-4){
    // 半角只有两段，或圆弧过短以致二阶差分损失精度时，把圆弧纳入单调拟合。
    const last=ramp.at(-1);
    curves=fitProfile(ramp,n,{...arcEnd(last),s:last.s+beta,k:1});
  }else{
    const count=n===4 ? 3 : Math.floor(n/2);
    curves=fitProfile(ramp,count);
    appendShoulderArc(curves,aRad,arcEnd(curves.at(-1).p3),n-count);
  }
  const {x:X1,y:Y1}=curves.at(-1).p3;
  if(capsule){
    const denom=pure?Y1:Y1+Math.cos(aRad), spanPerR=pure?X1:X1+1-Math.sin(aRad);
    return {kind:pure?'pure':'smooth',aRad:pure?target:aRad,betaFull:pure?0:2*beta,
      X1,Y1,denom,spanPerR,cubics:curves.map(withEndpointData)};
  }
  const D=X1+Y1+(pure?0:Math.cos(aRad)-Math.sin(aRad));
  return {kind:pure?'pure':'4c1a4c',cubics:toRectCubics(curves,D),R:pure?0:1/D,betaRad:pure?0:2*beta};
}
