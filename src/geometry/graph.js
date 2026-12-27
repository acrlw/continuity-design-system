// Numerical reconstruction shared by the offline optimizer and the runtime.
// 只插值自由参数。指数商 a = √3/2的 27° 保留原控制点，左右分别插值。
export function rampParameters(rows, angle, splitAt, linear = false) {
  let lo=0, hi=rows.length-1;
  if (angle<=rows[lo][0]) return rows[lo][1];
  if (angle>=rows[hi][0]) return rows[hi][1];
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(rows[mid][0]<angle)lo=mid+1; else hi=mid;
  }
  if(rows[lo][0]===angle)return rows[lo][1];
  if(linear){
    const [a,p]=rows[lo-1], [b,q]=rows[lo], t=(angle-a)/(b-a);
    return p.map((v,i)=>v+t*(q[i]-v));
  }
  const pivot=splitAt == null ? -1 : rows.findIndex(row=>row[0]===splitAt);
  const first=pivot>=0&&angle>splitAt?pivot:0, last=pivot>=0&&angle<splitAt?pivot:rows.length-1;
  const left=Math.max(first, Math.min(lo-2,last-3));
  const p=Array(rows[0][1].length).fill(0);
  for(let j=left;j<left+4;j++){
    const [x, values]=rows[j];
    let weight=1;
    for(let k=left;k<left+4;k++){
      if(j!==k)weight=weight*(angle-rows[k][0])/(x-rows[k][0]);
    }
    for(let k=0;k<p.length;k++)p[k]+=weight*values[k];
  }
  return p;
}

// 以端点切向的角平分线作局部横轴，避开接近竖直的切线。
// 每段依次存左右控制柄的横向投影和右接点的横坐标，均除以组宽。
// 末点的横坐标已知，省去这一项。四段组末尾另存中间接点的二阶导数。
export function fitGraphBlock(start, end, p) {
  const axis=(start.th+end.th)/2, c=Math.cos(axis), s=Math.sin(axis);
  const dx=end.x-start.x, dy=end.y-start.y, X=c*dx+s*dy, Y=c*dy-s*dx;
  const half=(end.th-start.th)/2, m=Math.tan(half), sec=1/Math.cos(half);
  const n=p.length===8?3:4;
  const q=n===3?[start.k*sec**3,0,0,end.k*sec**3]:[start.k*sec**3,0,p[11],0,end.k*sec**3];
  const slope=[0,0,0,0,0], height=[0,0,0,0,0];
  // q 是接点处 y 对 x 的二阶导数。对给定的控制边横向投影，
  // 终点斜率和高度都对 q 线性，联立两个方程即可补齐首末两个内部接点的 q。
  let x=0;
  for(let i=0;i<n;i++){
    const l=p[3*i]*X, r=p[3*i+1]*X, next=i===n-1?X:p[3*i+2]*X;
    const h=1.5/(next-x-l-r), a=h*l*l, b=h*r*r;
    slope[i]+=a; slope[i+1]+=b;
    height[i]+=a*(X-x-l); height[i+1]+=b*(X-next+r);
    x=next;
  }
  const last=n-1;
  let dm=2*m-slope[0]*q[0], dy1=Y+m*X-height[0]*q[0];
  if(n===4){ dm-=slope[2]*q[2]; dy1-=height[2]*q[2]; }
  dm-=slope[n]*q[n]; dy1-=height[n]*q[n];
  const det=slope[1]*height[last]-slope[last]*height[1];
  q[1]=(dm*height[last]-dy1*slope[last])/det;
  q[last]=(dy1*slope[1]-dm*height[1])/det;
  const point=(u,v)=>({x:start.x+c*u-s*v,y:start.y+s*u+c*v});
  const out=[];
  let p0={x:start.x,y:start.y}, y=0, tangent=-m;
  x=0;
  for(let i=0;i<n;i++){
    const l=p[3*i]*X, r=p[3*i+1]*X, next=i===n-1?X:p[3*i+2]*X;
    const p1=point(x+l,y+l*tangent);
    const change=1.5*(l*l*q[i]+r*r*q[i+1])/(next-x-l-r);
    y+=(next-x)*tangent+1.5*l*l*q[i]+r*change;
    x=next; tangent+=change;
    const p2=point(x-r,y-r*tangent);
    const p3=i===n-1?{x:end.x,y:end.y}:point(x,y);
    out.push({p0,p1,p2,p3});
    p0=p3;
  }
  return out;
}

export function pureParams(rows, angle){
 if (rows[0].length===2) return rampParameters(rows,angle,null,true);
 const center=Math.max(0,Math.min(rows.length-4,Math.floor(angle-4)-1));
 const t=angle-4-center;
 const w=[(1-t)*(2-t)*(3-t)/6,t*(2-t)*(3-t)/2,t*(t-1)*(3-t)/2,t*(t-1)*(t-2)/6];
 return rows[center].map((_,i)=>w.reduce((v,b,j)=>v+b*rows[center+j][i],0));
}

// 两条三次曲线拟合带平台的半角。角度、接点曲率、左右控制边长和终点曲率
// 确定后，从终点高度反解最后一条控制边。接点位置、切向和曲率两侧一致。
export function pureDouble(end, alpha, p) {
  const phi = p[0]*alpha, k = p[1], l = p[2]*alpha, r = p[3]*end.s;
  const u=Math.sin(phi), v=Math.cos(phi), s=Math.sin(end.th), c=Math.cos(end.th);
  const j=1.5/Math.sin(end.th-phi), a=j*p[4], b=j*k*r*r;
  const h=end.y-(l+r)*u-b*s;
  const tail=2*h/(s+Math.sqrt(s*s+4*h*a*u));
  const x=end.x-(l+r+a*tail*tail)*v-(b+tail)*c;
  const knot={x:x+l*v, y:l*u};
  return [
    {p0:{x:0,y:0}, p1:{x:x-1.5*k*l*l/u,y:0}, p2:{x,y:0}, p3:knot},
    {p0:knot, p1:{x:x+(l+r)*v,y:(l+r)*u},
      p2:{x:end.x-tail*c,y:end.y-tail*s}, p3:{x:end.x,y:end.y}}
  ];
}
