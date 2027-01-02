import { highOrderControls } from '../geometry/high-order.js';

// One instanced quad per shape, in physical pixels. Mirror into a single
// transition, classify the spans by their endpoint normals, then project
// onto the actual high-degree polynomial. The circular part is analytic.
export function cornerShaders(n,count=2) {
  const v=`#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec4 rect;
layout(location=1) in vec4 metrics;
layout(location=2) in vec4 tint;
layout(location=3) in vec4 interior;
uniform vec2 screen;
out vec2 p;
flat out vec2 sizePx;
flat out float radiusPx, linePx, gapPx;
flat out int form, mode;
flat out vec4 ink, fillInk;
void main(){
  int i=gl_VertexID;
  vec2 edge=vec2(i==1||i==2||i==4?1.:-1.,i==2||i==4||i==5?1.:-1.);
  vec2 delta=edge*(rect.zw*.5+vec2(1.5));
  vec2 xy=(rect.xy+.5*rect.zw+delta)/screen;
  gl_Position=vec4(2.*xy.x-1.,1.-2.*xy.y,0.,1.);
  int code=int(metrics.w);
  form=code/3;mode=code%3;
  p=form==2?delta.yx:delta;
  sizePx=form==2?rect.wz:rect.zw;
  radiusPx=metrics.x;linePx=metrics.y;gapPx=metrics.z;ink=tint;fillInk=interior;
}`;
  const f=`#version 300 es
precision highp float;
precision highp int;
in vec2 p;
out vec4 fragColor;
flat in vec2 sizePx;
flat in float radiusPx, linePx, gapPx;
flat in int form, mode;
flat in vec4 ink, fillInk;
#define capsule (form!=0)
const int N=${count}, DEG=${n};
uniform vec2 center;
uniform vec4 edge[N+1]; // knot.xy, unit tangent.zw
uniform vec2 power[N*(DEG+1)]; // ascending powers
float proj(int i,vec2 q){
  return dot(q-edge[i].xy,edge[i].zw);
}
void sampleCurve(int i,float t,out vec2 b,out vec2 v,out vec2 acc){
  int j=i*(DEG+1);
  b=power[j+DEG];v=vec2(0.);acc=vec2(0.);
  for(int k=DEG-1;k>=0;--k){
    acc=acc*t+2.*v;
    v=v*t+b;
    b=b*t+power[j+k];
  }
}
float signedDistance(out vec2 norm){
  vec2 h=(sizePx*.5-abs(p))/radiusPx;
  float x=capsule?1.+center.x-h.x:center.x+center.y-max(h.x,h.y);
  float y=capsule?h.y:min(h.x,h.y);
  norm=vec2(0.,1.);
  if(x<=0.)return y*radiusPx;
  vec2 q=vec2(x,y);
  if(proj(N,q)>=0.){
    vec2 r=center-q;
    float len=length(r);
    norm=r/max(len,1.e-7);
    return (1.-len)*radiusPx;
  }
  int lo=0,hi=N;
  for(int j=0;j<${Math.ceil(Math.log2(count))};++j){
    if(hi-lo==1)break;
    int mid=(lo+hi)/2;
    if(proj(mid,q)>0.)lo=mid;else hi=mid;
  }
  float a=proj(lo,q),b=proj(hi,q);
  float t=clamp(a/max(a-b,1.e-8),0.,1.);
  float lower=0.,upper=1.;
  vec2 z,v,acc;
  for(int k=0;k<4;++k){
    sampleCurve(lo,t,z,v,acc);
    vec2 r=q-z;
    // A thick inset can approach the centre of curvature. Bracket the
    // projection and bisect if Newton would overshoot or reverse direction.
    float residual=dot(r,v),denom=dot(v,v)-dot(r,acc);
    if(residual>0.)lower=t;else upper=t;
    float stepT=denom>1.e-8?t+residual/denom:-1.;
    t=stepT>=lower&&stepT<=upper?stepT:.5*(lower+upper);
  }
  sampleCurve(lo,t,z,v,acc);
  norm=normalize(vec2(-v.y,v.x));
  return dot(q-z,norm)*radiusPx;
}
// Integrate the tangent half-plane over a unit square, once per boundary.
float coverage(float d,vec2 norm){
  vec2 n=abs(norm);
  float a=max(max(n.x,n.y),1.e-7), b=min(n.x,n.y);
  float z=max(.5*(a+b)-abs(d),0.);
  float tail=z<b?.5*z*z/(a*max(b,1.e-7)):(z-.5*b)/a;
  return d>=0.?1.-tail:tail;
}
void main(){
  vec2 n;
  float d=signedDistance(n);
  float a=coverage(d,n);
  float b=mode==0?a:coverage(d-linePx,n);
  float c=mode==2?coverage(d-linePx-gapPx,n):b;
  // Disjoint coverage intervals. No second antialiasing of the same edge.
  fragColor=ink*max(0.,a-b)+fillInk*c;
}`;
  return {vertex:v,fragment:f};
}

// A new angle only changes coefficients. In particular, resizing a short
// capsule must never compile a new shader or allocate another GL context.
export function cornerCoefficients(n,fit,pieces=2) {
  const controls=highOrderControls(fit,n,pieces), count=controls.length;
  const edge=[],power=[];
  const knot=(p,i,j,dir)=>{
    const x=(p[j][0]-p[i][0])*dir,y=(p[j][1]-p[i][1])*dir,l=Math.hypot(x,y);
    edge.push(...p[i],x/l,y/l);
  };
  for(const [i,p] of controls.entries()){
    knot(p,0,1,1);
    if(i===count-1)knot(p,n,n-1,-1);
    let c=p,comb=1;
    for(let j=0;j<=n;j++){
      power.push(c[0][0]*comb,c[0][1]*comb);
      comb*=(n-j)/(j+1);
      c=c.slice(1).map(([x,y],i)=>[x-c[i][0],y-c[i][1]]);
    }
  }
  return {edge:new Float32Array(edge),power:new Float32Array(power)};
}
