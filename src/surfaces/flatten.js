// 仅改变屏幕绘制。原始 C / A 保留给导出、曲率计算和几何量测。
// 对每个三次段递归二分，直至控制多边形到弦的法向距离小于容差。
// 圆弧按弦高选择步数。这里只接收本模块生成的 M、L、C、小圆弧 A 和 Z。
export function smoothDisplayPath(path, tolerance = 0.004) {
  const out = [];
  const add = (x,y) => out.push(+(x.toFixed(4))+','+(+y.toFixed(4)));
  if(!eachSmoothPoint(path,tolerance,add))return path;
  return 'M'+out.join(' ')+'Z';
}

// 屏幕绘制和像素覆盖率共用同一套细分。内缩前保留双精度，极短弦的方向对舍入很敏感。
export function eachSmoothPoint(path,tolerance,add) {
  const a = path.match(/[MLCAZ]|[-+]?(?:\d*\.)?\d+(?:e[+-]?\d+)?/gi);
  if(!a)return false;
  function cubic(x,y,bx,by,cx,cy,ex,ey,depth=0) {
    const dx=ex-x,dy=ey-y;
    const d=Math.max(Math.abs((bx-x)*dy-(by-y)*dx),Math.abs((cx-x)*dy-(cy-y)*dx));
    if (depth>=13 || d*d <= tolerance*tolerance*(dx*dx+dy*dy)) { add(ex,ey);return; }
    const x1=(x+bx)/2, y1=(y+by)/2, x2=(bx+cx)/2, y2=(by+cy)/2, x3=(cx+ex)/2, y3=(cy+ey)/2;
    const x4=(x1+x2)/2, y4=(y1+y2)/2, x5=(x2+x3)/2, y5=(y2+y3)/2;
    const mx=(x4+x5)/2, my=(y4+y5)/2;
    cubic(x,y,x1,y1,x4,y4,mx,my,depth+1);
    cubic(mx,my,x5,y5,x3,y3,ex,ey,depth+1);
  }
  let i=0,x=0,y=0;
  while(i<a.length){
    const command=a[i++];
    if(command==='M'||command==='L') {x=+a[i++];y=+a[i++];add(x,y);}
    else if(command==='C') {
      const bx=+a[i++],by=+a[i++],cx=+a[i++],cy=+a[i++],u=+a[i++],v=+a[i++];
      cubic(x,y,bx,by,cx,cy,u,v); x=u;y=v;
    } else if(command==='A') {
      const rx=+a[i++],ry=+a[i++],rot=+a[i++],large=+a[i++],sweep=+a[i++],u=+a[i++],v=+a[i++];
      if (rx!==ry || rot || large || !sweep) return false;
      const dx=u-x,dy=v-y,chord=Math.hypot(dx,dy);
      if(chord>0 && rx>0) {
        const r=Math.max(chord/2,rx);
        const h=Math.sqrt(Math.max(0,r*r-chord*chord/4))/chord;
        const cx=(x+u)/2-dy*h,cy=(y+v)/2+dx*h;
        const start=Math.atan2(y-cy,x-cx),turn=2*Math.asin(Math.min(1,chord/(2*r)));
        const n=Math.max(1,Math.ceil(turn/Math.sqrt(8*tolerance/r)));
        for(let j=1;j<n;j++) {
          const t=start+turn*j/n; add(cx+r*Math.cos(t),cy+r*Math.sin(t));
        }
      }
      x=u;y=v;add(x,y);
    } else if(command!=='Z') return false;
  }
  return true;
}
