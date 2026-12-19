// Regenerate the README and handbook illustration directly from the shipped path.
import {writeFileSync} from 'node:fs';
import {buildSmoothRectPath,buildExactOffsetRectPath,getFittedCornerSamples} from '../src/smooth-corner.js';

const w=540,h=324,d=144,gap=32;
const fit=getFittedCornerSamples('exp-default',27,80);
const points=fit.pts.map(({dx,dy,th,k})=>{
  const x=w-d*dx,y=d*dy,size=75*k/fit.maxKPerD;
  return [x,y,x+size*Math.sin(th),y-size*Math.cos(th)].map(v=>v.toFixed(3));
});
const comb=points.filter((_,i)=>!(i%2)).map(([x,y,a,b])=>`M${x} ${y} L${a} ${b}`).join(' ');
const tip=points.map(p=>p.slice(2).join(' ')).join(' ');
const curve=fit.pts.map(({k},i)=>`${387+i*4.75},${(420-72*k/fit.maxKPerD).toFixed(2)}`).join(' ');
const title='Continuous Corners';
const image=`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="540" viewBox="0 0 1280 540" role="img" aria-labelledby="title desc">
 <title id="title">${title} · Continuity Design System</title>
 <desc id="desc">A curvature comb on the upper right corner, with a 32 unit inset. The fitted curvature rises from zero to a circular arc and falls smoothly to zero.</desc>
 <rect width="1280" height="540" fill="#f0f5fc"/>
 <defs><pattern id="grid" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#c9d6ec"/></pattern></defs>
 <rect x="555" width="725" height="540" fill="url(#grid)"/>
 <g font-family="Inter,Arial,sans-serif" fill="#142338">
  <text x="60" y="84" font-size="20" font-weight="600" letter-spacing="2.2" fill="#155aaf">CONTINUITY DESIGN SYSTEM</text>
  <g font-size="83" font-weight="700" letter-spacing="-4">
   <text x="55" y="204">Continuous</text><text x="55" y="292">Corners</text>
  </g>
  <text x="60" y="367" font-size="25">Curvature-continuous rectangles</text>
  <text x="60" y="451" font-family="monospace" font-size="21" fill="#145cae">4C + 1A + 4C   ·   27° / 36° / 27°</text>
 </g>
 <g transform="translate(594 128)">
  <path fill="#d7e7ff" stroke="#0962ce" stroke-width="3.5" d="${buildSmoothRectPath(w,h,{d})}"/>
  <path transform="translate(${gap} ${gap})" fill="#fff" stroke="#5784b9" stroke-width="2" d="${buildExactOffsetRectPath(w,h,gap,d)}"/>
  <path d="${comb}" stroke="#1676cf" stroke-width="1.3" opacity=".77"/>
  <polyline points="${tip}" stroke="#0057af" stroke-width="2.2" fill="none"/>
  <g transform="translate(-307 -210)">
   <path d="M387 348H767 M387 420H767" stroke="#c7d8ec" stroke-width="1.5" stroke-dasharray="5 6"/>
   <polygon points="387,420 ${curve} 767,420" fill="#e4f1ff" />
   <polyline points="${curve}" stroke="#0066cc" stroke-width="4" fill="none"/>
   <text x="387" y="318" font-family="monospace" font-size="18" fill="#2e507e">curvature / arc length</text>
  </g>
  <g fill="#0066cc"><circle cx="396" r="5"/><circle cx="540" cy="144" r="5"/></g>
 </g>
</svg>`;
writeFileSync(new URL('../docs/continuous-corners.svg',import.meta.url),image+'\n');
