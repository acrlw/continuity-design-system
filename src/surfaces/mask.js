import { DEFAULT_CORNER_PROFILE } from '../geometry/defaults.js';
import { curveKey } from '../geometry/laws.js';
import { smoothRectExtent } from '../geometry/path.js';
import { smoothDisplayPath } from './flatten.js';
import { controlSurfacePath, smoothCoverageTile, applySmoothCoverage, applySmoothVector, highOrderSurface } from './coverage.js';
import { canStretchCoverage, coverageWithinLimit, hasSizedButtonBox } from './stretch.js';

export function smoothBoxSize(el,cs,grouped=false,snapToPixels=true) {
  const n=name=>parseFloat(cs[name])||0;
  const extra=cs.boxSizing==='border-box'?0:1;
  const w=n('width')+extra*(n('paddingLeft')+n('paddingRight')+n('borderLeftWidth')+n('borderRightWidth'));
  const h=n('height')+extra*(n('paddingTop')+n('paddingBottom')+n('borderTopWidth')+n('borderBottomWidth'));
  // 在显示端将总宽高对齐到最近的设备像素，避免分数倍率把右边或下边裁掉一部分。
  // 这一步不改布局尺寸、起弯距离或导出路径。
  if(!snapToPixels)return {w,h};
  const dpr=window.devicePixelRatio||1;
  if(grouped&&(!Number.isInteger(dpr)||el.matches('.ds-toolbar,.ds-toolbar > *')))return {w,h};
  const snap=v=>Math.round(v*dpr)/dpr;
  return {w:snap(w||el.offsetWidth),h:snap(h||el.offsetHeight)};
}

/**
 * 在实际布局尺寸上裁剪轮廓。strokeWidth 是保留在内部的 CSS 像素数。
 * pixelCoverage 默认开启，适用时按像素覆盖面积绘制。设为 false 时用当前屏幕轮廓直接裁剪。
 * 改变尺寸后用相同参数再调用，或在 ResizeObserver 中调用。
 */
export function applyAnalyticSmoothMask(el,options={}) {
  applySmoothMasks([{el,options}]);
}

// Use the observer's border box directly. A sliced axis has a minimum length,
// an unsliced one must stay fixed (notably the short side of a capsule).
export function resizeSmoothMask(entry,ratio,preview) {
  const paint=entry.target._scMaskSig,grid=paint?.stretch,box=entry.borderBoxSize?.[0];
  if(!grid || paint.hidden || !box || grid.ratio!==ratio)return false;
  const w=Math.round(box.inlineSize*ratio),h=Math.round(box.blockSize*ratio);
  if((grid.sliceX?w<grid.iw2:w!==grid.iw2) || (grid.sliceY?h<grid.ih2:h!==grid.ih2)
      || !coverageWithinLimit(w,h,grid.pad,grid.limit))return false;
  if(w!==paint.w*ratio || h!==paint.h*ratio) {
    preview.show(entry.target,grid);
    paint.w=w/ratio;
    paint.h=h/ratio;
  }
  return true;
}

// 同一批控件先去掉备用边框，再一起测量。逐个插入描边会使下一次测量反复触发布局。
export function applySmoothMasks(entries) {
  if(!entries.length || !globalThis.CSS?.supports('clip-path','path("M0 0L1 0L0 1Z")'))return;
  const ready=[], initial=[];
  for(const entry of entries){
    const {el,options}=entry;
    if(!el)continue;
    if(!el.getClientRects().length || (el.checkVisibility && !el.checkVisibility())){
      // A hidden control may have changed profile since the last visible frame.
      if(el._scMaskSig)el._scMaskSig.hidden=true;
      continue;
    }
    if(!el.classList.contains('sc-active')||el.style.borderRadius!=='0px'||el.style.borderWidth!=='0px'){
      const {w,h}=smoothBoxSize(el,getComputedStyle(el),options.grouped);
      if(!(w>0 && h>0))continue;
      initial.push(el);
    }
    ready.push(entry);
  }
  for(const el of initial){
    el.classList.add('sc-active');
    el.style.borderRadius='0';
    el.style.borderWidth='0';
  }
  const stable=new Map();
  const measured=ready.map(({el,options})=>{
    const cs=getComputedStyle(el);
    const stretch=options.pixelCoverage!==false && !options.grouped && canStretchCoverage(el,cs,stable);
    const sized=stretch && hasSizedButtonBox(el,cs);
    return {el,options,position:cs.position,stretch,sized,...smoothBoxSize(el,cs,options.grouped)};
  });
  measured.forEach(paintSmoothMask);
}

function paintSmoothMask({el,options,w,h,position,stretch,sized}) {
  if(!(w>0 && h>0)){
    if(el._scMaskSig)el._scMaskSig.hidden=true;
    return;
  }
  let {
    law=DEFAULT_CORNER_PROFILE.law,d=law==='micro'?5:12,alpha=DEFAULT_CORNER_PROFILE.alpha,n,params,segs=DEFAULT_CORNER_PROFILE.segs,fitMode='arc',optimize=true,capsule=false,
    strokeWidth=0,strokeGap=0,stroke='currentColor',grouped=false,inset=0,pixelCoverage=true,quarter,degree=DEFAULT_CORNER_PROFILE.degree,pieces=DEFAULT_CORNER_PROFILE.pieces
  }=options;
  if(!Number.isFinite(strokeWidth))throw new RangeError('strokeWidth must be finite.');
  strokeGap=strokeGap>0 && strokeGap+strokeWidth<Math.min(w,h)/2 ? strokeGap : 0;
  if(params)law=curveKey({law,params});
  const key=[d,law,alpha,n,segs,fitMode,capsule,strokeWidth,strokeGap,stroke,window.devicePixelRatio||1,inset,grouped,optimize,pixelCoverage,quarter?.key,degree,pieces,stretch].join(':');
  const prev=el._scMaskSig;
  if(prev?.key===key && prev.w===w && prev.h===h && el.style.clipPath && (el.style.clipPath!=='none'||
    (el.style.webkitMaskBoxImageSource||el.style.webkitMaskBoxImage||'').includes('url(')) &&
    (!(strokeWidth>0)||el.querySelector(':scope > [data-smooth-outline]'))){
    prev.hidden=false;
    prev.sized=sized;
    return;
  }
  const opts={law,alpha,n,segs,fitMode,optimize,quarter,degree,pieces,stretch};
  d=smoothRectExtent(w,h,d);
  const shape=highOrderSurface(w,h,d,opts,capsule,inset);
  if(shape){
    el.dataset.scDegree=String(shape.degree);
    el.dataset.scPieces=String(shape.pieces);
    el.dataset.scAlpha=String(shape.alpha);
  }else{
    delete el.dataset.scDegree;
    delete el.dataset.scPieces;
    delete el.dataset.scAlpha;
  }
  strokeWidth=Math.max(0,+strokeWidth||0);
  if(strokeWidth && position==='static') el.style.position='relative';
  const tile=pixelCoverage&&smoothCoverageTile(w,h,d,opts,capsule,inset,strokeWidth,false,0,strokeGap);
  let layer;
  if(tile)layer=applySmoothCoverage(el,tile,'sc-outline');
  else {
    const path=controlSurfacePath(w,h,d,opts,capsule,inset);
    layer=applySmoothVector(el,pixelCoverage?smoothDisplayPath(path):path,strokeWidth>0,'sc-outline');
  }
  if(layer){
    Object.assign(layer.style,{position:'absolute',inset:'0',margin:'0',padding:'0',width:'100%',height:'100%',maxWidth:'none',maxHeight:'none',pointerEvents:'none',overflow:'visible',display:'block',zIndex:'4'});
    if(tile){
      layer.style.setProperty('--sc-ink',stroke);
      if(!tile.outset)layer.style.backgroundColor=stroke;
      layer.style.webkitMaskBoxImage='var(--sc-mask-regular)';
    }else{
      const line=layer.firstElementChild;
      // A light focus line on a solid button needs a strip of the button
      // colour on both sides. Use its normal offset, never a scaled copy.
      const mid=strokeGap+strokeWidth/2;
      const center=strokeGap&&controlSurfacePath(w-2*mid,h-2*mid,Math.max(0,d-mid),opts,capsule,inset+mid);
      if(center){
        line.setAttribute('d',center);
        line.setAttribute('transform','translate('+mid+' '+mid+')');
      }else line.removeAttribute('transform');
      line.style.fill='none';line.style.stroke=stroke;line.style.strokeWidth=String(center?strokeWidth:2*strokeWidth);
    }
  }
  el._scMaskSig={key,w,h,stretch:strokeGap?null:tile?.stretch,sized};
}
