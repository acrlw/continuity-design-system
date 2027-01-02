import { createGeometryCache } from '../geometry/cache.js';
import { resolveSmoothCapsule, buildSmoothCapsulePath, buildSmoothRectPath } from '../geometry/path.js';
import { eachSmoothPoint } from './flatten.js';
import { getSmoothInsetLimit } from '../geometry/offset.js';

// Unit setback scales linearly. Keep a small margin before a normal offset
// would form a cusp. Only a frame that owns its size may grow its setback.
export function fitInsetFrame(d, gap, maximum, options) {
  if (options.law === 'micro' || !(gap>0)) return d;
  const radius = getSmoothInsetLimit(2,2,{...options,d:1,capsule:false});
  return Math.min(maximum,Math.max(d,(gap+1)/radius));
}

// A short edge or a tight corner may not admit a regular parallel curve.
// In that case the caller retains the control's own profile.
export function concentricRectInset(outerD, inset, shortSide, options) {
  // Compare in the frame's coordinates. With 15.6 px padding, for
  // example, subtracting it from 29.6 yields just over 14 in JS.
  if (!(outerD>inset && inset>0 && outerD<=inset+shortSide/2)) return null;
  const radius = getSmoothInsetLimit(2,2,{...options,d:1,capsule:false});
  if (!(inset < radius*outerD*(1-1e-8))) return null;
  return {d:Math.min(outerD-inset,shortSide/2), inset};
}

const toolbarExtents = createGeometryCache(32);

// 仅用于旧版对称外框或无法共用端部的布局。以各方向平行切线的
// 间距为准，选取最大间距误差最小的外框接点跨度。
export function wrappedToolbarExtent(items,gap,frame,pill) {
  if(frame.law==='micro')return 5;
  const shortSide=item=>Math.min(item.w,item.h);
  const {w,h}=items.reduce((a,b)=>{
    const diff=shortSide(b)-shortSide(a);
    return diff<0||(diff===0&&b.w<a.w)?b:a;
  });
  if(Math.abs(w-h)<.001)pill={...pill,law:'circle'};
  const cap=resolveSmoothCapsule(w,h,pill);
  // 胶囊的直边长不影响端部，缩放窗口时只需在高度或实际接入角改变后重新计算。
  const key=['toolbar',frame.law,frame.alpha,frame.segs,frame.fitMode,frame.optimize,frame.n,
    pill.law,cap.aEff,w<h,Math.min(w,h),gap].join(':');
  const cached=toolbarExtents.get(key);
  if(cached!==undefined)return cached;
  const count=45;
  const normals=Array.from({length:count},(_,i)=>{
    const a=(i+1)*Math.PI/(2*(count+1));
    return {x:Math.cos(a),y:Math.sin(a),inner:Infinity,outer:Infinity};
  });
  function project(path,field,tolerance){
    eachSmoothPoint(path,tolerance,(x,y)=>{
      for(const n of normals)n[field]=Math.min(n[field],x*n.x+y*n.y);
    });
  }
  // 起弯距离为 1 的矩形只需测一次。任意 d 的外角投影就是 d × outer。
  project(buildSmoothRectPath(3,3,{...frame,d:1}),'outer',.00002);
  project(buildSmoothCapsulePath(w,h,pill),'inner',.0005);
  // 目标间距为 gap。d 增大时，各方向的误差同时减小，二分平衡正负两端。
  let lo=0,hi=Infinity;
  for(const n of normals){
    // 按钮的左上角在 (gap,gap)。投影到法线后再减去目标间距。
    n.base=n.inner+gap*(n.x+n.y-1);
    if(n.outer>0)hi=Math.min(hi,(n.base+gap)/n.outer);
  }
  if(!Number.isFinite(hi))return 0;
  for(let i=0;i<20;i++){
    const d=(lo+hi)/2;
    let min=Infinity,max=-Infinity;
    for(const n of normals){
      const error=n.base-d*n.outer;
      min=Math.min(min,error);max=Math.max(max,error);
    }
    if(min+max>0)lo=d;else hi=d;
  }
  const d=(lo+hi)/2;
  toolbarExtents.set(key,d);
  return d;
}

// 从浏览器所需的最少行数开始。8 项占两行时分为 4 + 4，7 项占三行时分为 3 + 2 + 2。
// 列数相同的行共用列宽。标签能等分就等分，否则先留出每一列最长标签所需的宽度。
function toolbarSlots(widths, lines, space, gap) {
  const n=widths.length;
  for(;lines<=Math.ceil(n/2);lines++){
    const rows=[],columns=new Map();
    for(let i=0;i<n;){
      const count=Math.ceil((n-i)/(lines-rows.length));
      if(!columns.has(count))columns.set(count,new Array(count).fill(0));
      const col=columns.get(count);
      for(let j=0;j<count;j++)col[j]=Math.max(col[j],widths[i++]);
      rows.push(col);
    }
    const fits=[...columns.values()].every(col=>{
      const room=space-(col.length-1)*gap;
      const extra=room-col.reduce((a,b)=>a+b,0);
      if(extra<0)return false;
      // 在浏览器决定断行前填满本行，防止短标签提前挤进上一行。
      if(Math.max(...col)*col.length<=room)col.fill(room/col.length);
      else for(let i=0;i<col.length;i++)col[i]+=extra/col.length;
      return true;
    });
    if(fits)return rows.flat();
  }
  // 个别长标签需要独占一行时，保留自然断行，短标签仍能并排。
  return null;
}

// 在测量轮廓之前恢复自然宽度，避免上次的分列影响本次测量。
export function balanceToolbarRows(bar) {
  const win=bar.ownerDocument.defaultView, css=win.getComputedStyle(bar);
  const previous=bar.hasAttribute('data-sc-balanced');
  const enabled=css.getPropertyValue('--sc-balance').trim()==='1' &&
    css.display.endsWith('flex') && css.flexWrap==='wrap' && css.flexDirection==='row';
  if(!enabled&&!previous)return;
  const buttons=[...bar.querySelectorAll(':scope > :is(button,[role=tab])')];
  if(previous){
    bar.removeAttribute('data-sc-balanced');
    for(const button of buttons)button.style.removeProperty('--sc-slot');
  }
  if(!enabled)return;
  const items=buttons.filter(b=>b.getClientRects().length);
  if(items.length<2||items[0].offsetTop===items.at(-1).offsetTop||
      items.some(b=>b.hasAttribute('data-icon')||!b.textContent.trim())||
      bar.querySelector(':scope > :not(button,[role=tab],[hidden],[data-smooth-outline],.ds-selection-paint)'))return;
  const px=key=>parseFloat(css[key])||0;
  const space=px('width')-(css.boxSizing==='border-box'?
    px('paddingLeft')+px('paddingRight')+px('borderLeftWidth')+px('borderRightWidth'):0);
  const widths=items.map(b=>parseFloat(win.getComputedStyle(b).width)||b.offsetWidth);
  const lines=new Set(items.map(b=>b.offsetTop)).size;
  const slots=toolbarSlots(widths,lines,space,px('columnGap'));
  if(!slots)return;
  // 向下取整，剩余空间由 flex-grow 均分，避免分数像素把末项挤出。
  items.forEach((b,i)=>b.style.setProperty('--sc-slot',Math.floor(slots[i])+'px'));
  bar.setAttribute('data-sc-balanced','');
}
