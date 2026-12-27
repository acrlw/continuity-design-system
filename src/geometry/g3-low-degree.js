// Fixed end data in coordinates with R = 1. The end speeds are with
// respect to each piece's own t in [0,1], not the normalized arc length.
const jetDot = (a,b) => a[0]*b[0]+a[1]*b[1];
const jetOffset = (p,t,h) => [p[0]+h*t[0],p[1]+h*t[1]];

export function quinticControls(A,B,h) {
  const p=jetOffset(A.p,A.T,h/5), q=jetOffset(B.p,B.T,-h/5);
  const a=jetOffset(jetOffset(p,A.T,h/5),A.N,h*h*A.k/20);
  const b=jetOffset(jetOffset(q,B.T,-h/5),B.N,h*h*B.k/20);
  // κ fixes the normal component of P2 and P3. Project P''' onto
  // each normal. The two remaining tangential accelerations enter linearly.
  const left=h**3*A.rate/3-20*jetDot(A.N,b.map((x,i)=>x-3*a[i]+3*p[i]-A.p[i]));
  const right=h**3*B.rate/3-20*jetDot(B.N,a.map((x,i)=>B.p[i]-3*q[i]+3*b[i]-x));
  const g=jetDot(A.N,B.T), x=-h*A.k, y=-h*B.k, det=x*y-g*g;
  if (Math.abs(det)<1e-12*Math.max(g*g,x*y)) return null;
  return [A.p,p,jetOffset(a,A.T,(y*left-g*right)/(20*det)),
    jetOffset(b,B.T,(x*right-g*left)/(20*det)),q,B.p];
}

export function quarticControls(A,B,h) {
  // P1 and P3 lie on the endpoint tangents. For speeds v and w, the
  // projections of P2 onto the two normals are v²κ0/12 and w²κ1/12.
  // Eliminate P2, then solve N·P''' = v³ dκ/ds + 3κv T·P'' at each end.
  const gap=B.p.map((x,i)=>x-A.p[i]);
  const a=jetDot(A.N,gap), b=-jetDot(B.N,gap);
  const s=jetDot(A.N,B.T), c=jetDot(A.T,B.T);
  if (!(s>0)) return null;
  function equations(v,w) {
    const u=v*v*A.k/12, z=w*w*B.k/12;
    const x=(b+c*u-z)/s, y=(a+c*z-u)/s;
    const f=24*(a-w*s/4-3*u)-36*A.k*v*(x-v/2)-v**3*A.rate;
    const g=24*(3*z-b+v*s/4)-36*B.k*w*(w/2-y)-w**3*B.rate;
    return [f,g,x,u];
  }
  // A straight start fixes w immediately. At an internal join solve
  // the two scalar equations with a damped Newton step. Only accept a
  // positive-speed root, never a last iterate after a failed solve.
  const starts=A.k===0?[[1,4*a/(s*h)]]:[[1,1],[1.15,.85],[.85,1.15]];
  for (const [l,r] of starts) {
    let v=l*h,w=r*h;
    for(let i=0;i<18;i++) {
      const [f,g,x,u]=equations(v,w);
      if (Math.max(Math.abs(f),Math.abs(g))<2e-12*h*h) {
        return [A.p,jetOffset(A.p,A.T,v/4),jetOffset(jetOffset(A.p,A.T,x),A.N,u),
          jetOffset(B.p,B.T,-w/4),B.p];
      }
      const d=h*1e-5;
      const [a1,b1]=equations(v+d,w),[a0,b0]=equations(v-d,w);
      const [c1,d1]=equations(v,w+d),[c0,d0]=equations(v,w-d);
      const av=(a1-a0)/(2*d),bv=(b1-b0)/(2*d),aw=(c1-c0)/(2*d),bw=(d1-d0)/(2*d);
      const det=av*bw-aw*bv;
      if (!det) break;
      const dv=(aw*g-bw*f)/det, dw=(bv*f-av*g)/det;
      let scale=1;
      for(;scale>1/512;scale/=2) {
        const p=v+scale*dv,q=w+scale*dw;
        if (Math.min(p,q)<.12*h || Math.max(p,q)>2.5*h) continue;
        const [F,G]=equations(p,q);
        if (F*F+G*G<f*f+g*g) {v=p; w=q; break;}
      }
      if (scale<=1/512) break;
    }
  }
  return null;
}
