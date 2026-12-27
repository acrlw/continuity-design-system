import { registeredFits } from './registered-fits.js';
import { withEndpointData } from './bezier.js';
import WHOLE_PEAK from './data/whole-peak.json' with { type: 'json' };

const wholeData = key => key==='bump' ? WHOLE_PEAK : registeredFits[key]?.whole;
export const hasWholeFit = (segments,key='bump') => !!wholeData(key)?.[segments];

// 峰值曲率取 1。表内保存 0° 到 45° 的前半角，后半角由镜像得到。
export function fitWholePeak(n,key='bump'){
  let p0={x:0,y:0};
  return wholeData(key)[n].map(([x1,y1,x2,y2,x3,y3])=>{
    const c={p0,p1:{x:x1,y:y1},p2:{x:x2,y:y2},p3:{x:x3,y:y3}};
    p0=c.p3;
    return c;
  });
}

// 端帽每个象限各有一个峰。围绕对角线精确镜像，避免在峰两侧独立拟合。
export function wholeQuadrant(n,D,half=fitWholePeak(n/2)) {
  const xy=p=>({x:p.x/D,y:p.y/D});
  const flip=p=>({x:1-p.y/D,y:1-p.x/D});
  const first=half.map(c=>({p0:xy(c.p0),p1:xy(c.p1),p2:xy(c.p2),p3:xy(c.p3)}));
  const second=half.reverse().map(c=>({p0:flip(c.p3),p1:flip(c.p2),p2:flip(c.p1),p3:flip(c.p0)}));
  return first.concat(second).map(withEndpointData);
}
