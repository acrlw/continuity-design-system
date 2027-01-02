// 面积来自多边形与每个像素格的交集。边按行截开，再累加各行的有向面积。
// 每行从左到右一次前缀和。同时适用于水平、竖直胶囊和直角。
export function smoothPixelArea(points,w,h) {
  const area = new Float64Array(w*h);
  const F=t=>t<0?0:t>=1?t-.5:t*t*.5;
  let [px,py]=points[points.length-1];
  for(const [x,y] of points) {
    if(Math.abs(y-py)>1e-10){
      const dir=y<py?1:-1, dx=(x-px)/(y-py), bottom=Math.min(h,Math.max(y,py));
      for(let top=Math.max(0,Math.min(y,py)); top<bottom;){
        const row=Math.floor(top),end=Math.min(row+1,bottom),delta=dir*(end-top);
        const a=px+dx*(top-py),b=px+dx*(end-py),lo=Math.min(a,b),hi=Math.max(a,b);
        let i=Math.max(0,Math.floor(lo)),previous=0;
        const stride=row*w;
        for(;i<Math.min(w,Math.ceil(hi));i++){
          const amount=hi-lo<1e-8?Math.max(0,Math.min(1,i+1-lo)):(F(i+1-lo)-F(i+1-hi))/(hi-lo);
          area[stride+i]+=delta*(amount-previous); previous=amount;
        }
        if(i<w)area[stride+i]+=delta*(1-previous);
        top=end;
      }
    }
    px=x;py=y;
  }
  for(let j=0;j<area.length;j+=w){
    let accum=0;
    for(let i=j;i<j+w;i++){accum+=area[i];area[i]=Math.min(1,Math.max(0,accum));}
  }
  return area;
}
// 把相邻弦各向内平移 r，再求交点。使用内外面积之比，避免重复衰减外沿。
export function smoothInnerPolygon(points,r) {
  const n=points.length;
  const normals=points.map(([x,y],i)=>{
    const [u,v]=points[(i+1)%n],len=Math.hypot(x-u,y-v);
    return [(y-v)/len,(u-x)/len];
  });
  return points.map(([x,y],i)=>{
    const [a,b]=normals[(i+n-1)%n],[c,d]=normals[i],k=r/Math.max(1e-8,1+a*c+b*d);
    return [x+k*(a+c),y+k*(b+d)];
  });
}

// 相邻弦的平移交点可能越过彼此，尤其是在接近曲率半径的内缩下。
export function smoothOffsetReverses(points,inner) {
  for (let i=0;i<inner.length;i++) {
    const j=(i+1)%inner.length;
    if ((points[j][0]-points[i][0])*(inner[j][0]-inner[i][0])+
        (points[j][1]-points[i][1])*(inner[j][1]-inner[i][1])<0) return true;
  }
  return false;
}
