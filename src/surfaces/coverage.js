import { smoothPixelArea, smoothInnerPolygon } from './area.js';
import { resolveSmoothCapsule, buildSmoothCapsulePath, buildSmoothRectPath } from '../geometry/path.js';
import { buildExactOffsetCapsulePath, buildExactOffsetRectPath } from '../geometry/offset.js';
import { toolbarPath } from '../geometry/toolbar.js';
import { resolveHighOrderCorner, eachHighOrderPoint, highOrderClip, fitHighOrderCap, highOrderQuarter } from '../geometry/high-order.js';
import { eachSmoothPoint } from './flatten.js';
import { coverageWithinLimit } from './stretch.js';

// 分数倍率下尽量让外延在 CSS 和设备网格上都为整数，避免蒙版平移到视口边界以外。
function smoothCoveragePad(ratio,strokeWidth) {
  // Transform resampling needs an opaque neighbour beyond the stroke.
  // Let the outer mask supply the only antialiased edge. At integer DPR
  // one CSS pixel also keeps the border-image outset on both grids.
  if(Number.isInteger(ratio))return strokeWidth?ratio:0;
  let pad=0,error=Infinity;
  for(let css=4;css<=12;css++){
    const exact=css*ratio,rounded=Math.round(exact),delta=Math.abs(exact-rounded);
    if(delta<error){pad=rounded;error=delta;}
    if(error<1e-5)break;
  }
  return pad;
}

// All lengths here are device pixels except W and H (the sampled CSS box).
// Keep the cut in a straight run, with room for interpolation on both sides.
export function smoothCoverageGrid(w,h,ratio,span,keepSize,strokeWidth,bold,stretch=false) {
  const iw=Math.round(w*ratio),ih=Math.round(h*ratio);
  const pad=smoothCoveragePad(ratio,strokeWidth);
  const depth=(Math.ceil(Math.max(span,strokeWidth,bold?1.5:0))+3)*Math.ceil(ratio);
  const iw2=Math.min(iw,2*depth),ih2=Math.min(ih,2*depth);
  const fullW=iw+2*pad,fullH=ih+2*pad;
  const controlLimit=Math.max(strokeWidth?32000:16000,(bold?16000:10000)*ratio*ratio);
  const cachePixels=!Number.isInteger(ratio)?512000:strokeWidth===2?128000:Math.min(128000,controlLimit);
  const limit=strokeWidth?8*1024*1024:cachePixels;
  if(iw2*ih2>220000 || !coverageWithinLimit(iw,ih,pad,limit))return null;
  const cut=stretch && Number.isInteger(ratio) ? depth-ratio+pad : 0;
  const sliceX=iw>=2*depth?cut:0,sliceY=ih>=2*depth?cut:0;
  const imageW=sliceX?iw2+2*pad:fullW,imageH=sliceY?ih2+2*pad:fullH;
  // Preserve fractional cap dimensions. For rectangles, rounding a nearly
  // full corner down past the two contacts would reverse the straight edge
  // and its inward normal. Remove only whole pixel rows of the straight run.
  const W=!sliceX&&(keepSize||iw2<2*span*ratio) ? w-(iw-iw2)/ratio : iw2/ratio;
  const H=!sliceY&&(keepSize||ih2<2*span*ratio) ? h-(ih-ih2)/ratio : ih2/ratio;
  return {W,H,iw2,ih2,pad,ratio,sliceX,sliceY,imageW,imageH,limit,cacheable:imageW*imageH<=cachePixels};
}

// 沿外轮廓画两倍宽的线。父元素只裁一次，保留内半边，直边和曲线共用同一条边界。
function smoothOutlineLayer(el, path, className) {
  let svg=el.querySelector(':scope > svg[data-smooth-outline]');
  if (!svg) {
    svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('class',className);
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('focusable','false');
    svg.setAttribute('data-smooth-outline','');
    svg.setAttribute('preserveAspectRatio','none');
    const line=document.createElementNS(svg.namespaceURI,'path');
    line.setAttribute('stroke-linejoin','round');
    line.setAttribute('fill','none');
    svg.append(line);
    el.append(svg);
  }
  // 使用元素自身的 CSS 像素坐标，避免非整数倍率下视口取整后再次缩放。
  svg.firstElementChild.setAttribute('d',path);
  return svg;
}

// 保留四角的覆盖率，只复制直边中间的一行和一列，省去对平直区域的面积积分。
function expandSmoothCoverage(src,dst){
  const a=new Uint32Array(src.data.buffer),b=new Uint32Array(dst.data.buffer);
  const w=src.width,h=src.height,W=dst.width,H=dst.height;
  const midX=w>>1,midY=h>>1,dx=W-w,dy=H-h;
  for(let y=0;y<h;y++){
    const i=y*w,j=(y<midY?y:y+dy)*W;
    b.set(a.subarray(i,i+midX),j);
    if(dx)b.fill(a[i+midX],j+midX,j+midX+dx);
    b.set(a.subarray(i+midX,i+w),j+midX+dx);
  }
  for(let y=midY;y<midY+dy;y++)b.copyWithin(y*W,(midY-1)*W,midY*W);
}

function smoothCoverageImage(path,grid,strokeWidth,bold,flat,gap,trimLeft,refine=false) {
  const {ratio,pad,sliceX,sliceY,imageW:W,imageH:H}=grid;
  const iw2=grid.iw2+2*pad,ih2=grid.ih2+2*pad;
  // mask-box-image slices are source pixels. Its destination widths are CSS
  // lengths. Both masks, including their outsets, use exactly the same cuts.
  const sizing=sliceX||sliceY
    ? sliceY+' '+sliceX+' fill / '+sliceY/ratio+'px '+sliceX/ratio+'px'
    : '0 fill / 0';
  const points=[];
  const tolerance=.00125/ratio/(refine?16:1);
  const width=(iw2-2*pad)/ratio,height=(ih2-2*pad)/ratio;
  const point=(u,v)=>{
    // 组合控件只保留外侧圆角，直接把另一端的采样点收至分隔线。
    u-=trimLeft;
    if(((flat&1)&&u<=0)||((flat&2)&&u>=width)){
      u=u<=0?0:width;
      v=v<height/2?0:height;
    }
    const x=u*ratio+pad,y=v*ratio+pad,last=points[points.length-1];
    if(!last||Math.hypot(x-last[0],y-last[1])>1e-7)points.push([x,y]);
  };
  const valid=typeof path==='string'?eachSmoothPoint(path,tolerance,point):eachHighOrderPoint(path,tolerance,point);
  if(!valid||points.length<3)return null;
  const [x,y]=points[0],last=points[points.length-1];
  if(Math.hypot(x-last[0],y-last[1])<1e-7)points.pop();
  const area=smoothPixelArea(points,iw2,ih2);
  const out=document.createElement('canvas');
  out.width=W;out.height=H;
  const dest=out.getContext('2d',{willReadFrequently:true});
  const pixels=dest.createImageData(iw2,ih2);
  const frame=W===iw2&&H===ih2?pixels:dest.createImageData(W,H);
  function render(sw){
    let inner=null;
    if(sw){
      const q=smoothInnerPolygon(points,(sw+gap)*ratio);
      // 检查内缩后是否有边反向，避免描边自交。
      for(let i=0;i<q.length;i++){
        const j=(i+1)%q.length;
        if ((points[j][0]-points[i][0])*(q[j][0]-q[i][0])+(points[j][1]-points[i][1])*(q[j][1]-q[i][1])<0)return null;
      }
      inner=smoothPixelArea(q,iw2,ih2);
    }
    // 焦点与边界之间可以留出空隙。两条内缩线都按同一张外框的覆盖率归一化。
    const limit=inner&&gap?smoothPixelArea(smoothInnerPolygon(points,gap*ratio),iw2,ih2):area;
    // 外框会在四周裁剪。让焦点线延伸到这层裁剪范围以外，避免对同一个
    // 边缘像素重复抗锯齿。只在相邻控件的分隔线处自行截断。
    const x0=flat&1?pad:0, x1=flat&2?iw2-pad:iw2;
    for(let i=0;i<area.length;i++){
      let alpha=area[i];
      if(inner) {
        if(alpha>1e-8)alpha=(limit[i]-inner[i])/alpha;
        else alpha=gap||i%iw2<x0||i%iw2>=x1?0:1;
      }
      pixels.data[i*4+3]=255*alpha;
    }
    if(frame!==pixels)expandSmoothCoverage(pixels,frame);
    dest.putImageData(frame,0,0);
    return 'url("'+out.toDataURL()+'") '+sizing+' / '+pad/ratio+'px stretch';
  }
  const line=strokeWidth?render(strokeWidth):'',active=bold&&line!==null?render(1.5):'';
  if(line===null||active===null){
    // 小接入角的短弦可能先于真实曲线发生内缩翻转。加密一次，仍退化则交给矢量描边。
    return refine?null:smoothCoverageImage(path,grid,strokeWidth,bold,flat,gap,trimLeft,true);
  }
  const shape=typeof path!=='string' && !bold && path.radius>strokeWidth ? path : null;
  const stretch=sliceX||sliceY ? {...grid,shape,strokeWidth} : null;
  return {outer:render(0),line,bold:active,outset:pad/ratio,stretch};
}

// Cache the source images. A longer straight edge does not change their key.
const smoothTileCache=new Map();
const smoothCanSlice=typeof CSS!=='undefined' && CSS.supports('-webkit-mask-box-image','url("x") 1 fill / 1px / 0 stretch');
// WebKit aliases mask-box-image to mask-border. Chromium also accepts
// crisp-edges, but on its prefixed path a fractional area stroke is more even.
const smoothMaskBorder=smoothCanSlice && CSS.supports('mask-border-source','none');
// 位图覆盖率与矢量裁剪共用这条路径。d 为局部起弯距离，t 为从最外层累计的内缩量。
export function controlSurfacePath(w,h,d,opts,cap,t) {
  if (opts.quarter) return toolbarPath(w,h,opts.quarter,t);
  const shape=highOrderSurface(w,h,d,opts,cap,t);
  if (shape) return highOrderClip(shape);
  if (cap) return t ? buildExactOffsetCapsulePath(w,h,t,h+2*t,opts) : buildSmoothCapsulePath(w,h,opts);
  if (t) return buildExactOffsetRectPath(w+2*t,h+2*t,t,d+t,opts.law,opts.alpha,opts.segs,opts.fitMode,opts.optimize,opts.n);
  return buildSmoothRectPath(w,h,{d,...opts});
}
export function highOrderSurface(w,h,d,opts,cap,inset) {
  if (opts.quarter) return highOrderQuarter(w,h,opts.quarter,inset);
  if (!(opts.degree>3)) return null;
  return cap ? fitHighOrderCap(w,h,opts,inset) : resolveHighOrderCorner(w,h,{...opts,d,capsule:false,inset});
}
export function smoothCoverageTile(w,h,d,opts,cap,inset,strokeWidth,bold=false,flat=0,gap=0,ratio=window.devicePixelRatio||1) {
  if (!smoothCanSlice || ratio>4 || ratio<.5 || (!Number.isInteger(ratio)&&!strokeWidth&&!opts.quarter) || w<4 || h<4 || strokeWidth*2>=Math.min(w,h))return null;
  // At fractional zoom a resampled 1.5 px selection can gain a partial row
  // on the bottom edge of a mask-border.
  // Draw both selection states on the same vector grid in that case.
  const selection=bold||strokeWidth===1.5;
  if(smoothMaskBorder && !Number.isInteger(ratio) && selection && !opts.quarter && !gap && !flat && !opts.forceCoverage)return null;
  const shape=highOrderSurface(w,h,d,opts,cap,inset);
  const svgCap=cap && !shape && !opts.quarter ? resolveSmoothCapsule(w+2*inset,h+2*inset,opts) : null;
  const span=shape ? Math.max(shape.span,shape.rise||0) : opts.quarter ? Math.max(opts.quarter.D,opts.quarter.V)-inset :
    svgCap ? svgCap.Dcap-inset : d;
  // For a wrapped toolbar the item and the outer frame share a quarter.
  // Only the texture has integer dimensions. The paths retain their layout
  // dimensions, including the fraction left over at either tip.
  // A shorter cap can change its angle. Keep its full mask until both ends
  // fit at the requested angle and only stretch along the long axis.
  const stretch=opts.stretch && !opts.quarter && !flat && !gap && !(shape||svgCap)?.adjusted;
  const depth=stretch && cap ? Math.max(span,Math.min(w,h)/2) : span;
  const grid=smoothCoverageGrid(w,h,ratio,depth,cap||!!opts.quarter,strokeWidth,selection,stretch);
  if(!grid)return null;
  const {W,H,sliceX,sliceY,imageW,imageH,cacheable}=grid;
  const key=[imageW,imageH,sliceX,sliceY,W,H,ratio,cap?1:0,d,inset,opts.law,shape?.alpha??opts.alpha,opts.n,opts.fitMode,opts.segs,opts.optimize,shape?.degree,shape?.pieces,strokeWidth,+bold,flat,gap,opts.quarter?.key].join(':');
  if(smoothTileCache.has(key)){
    const tile=smoothTileCache.get(key);
    smoothTileCache.delete(key);
    smoothTileCache.set(key,tile);
    return tile;
  }
  // 组合控件的中间分隔线为直线。沿水平方向延伸，再把两侧裁到分隔线。
  const a=(flat&1)?span+1:0, b=(flat&2)?span+1:0;
  // Trim straight portions only. Retain R and the original inset for both
  // the full-size and compressed shapes, including fractional cap heights.
  const original=shape?{...shape,w:W+a+b,h:H}:controlSurfacePath(W+a+b,H,d,opts,cap,inset);
  const value=smoothCoverageImage(original,grid,strokeWidth,bold,flat,gap,a);
  // 大图由元素本身复用，不在共享缓存中累积每个窗口尺寸。
  if(!cacheable)return value;
  // 1×、2× 的小图多保留一组常用角度。切换显示器后立即收回超出新上限的缓存。
  const cacheLimit=Number.isInteger(ratio)&&ratio<=2?320:256;
  while(smoothTileCache.size>=cacheLimit)smoothTileCache.delete(smoothTileCache.keys().next().value);
  smoothTileCache.set(key,value);
  return value;
}

export function applySmoothCoverage(el,texture,className){
  el.style.clipPath='none';
  el.style.webkitMaskBoxImage=texture.outer;
  let line=el.querySelector(':scope > [data-smooth-outline]');
  if(!texture.line){line?.remove();return null;}
  if(!line?.hasAttribute('data-area-line')){
    line?.remove();
    line=document.createElement('span');
    line.setAttribute('data-smooth-outline','');
    line.setAttribute('data-area-line','');
    line.setAttribute('aria-hidden','true');
    line.className=className;
    el.append(line);
  }
  // 将两种宽度写到不同变量中，交由选中、聚焦等状态决定具体值。
  // 一次铺满包含外延的着色区。背景与阴影分别光栅化会在分数像素处留下缝隙。
  line.toggleAttribute('data-sc-grid',!!texture.outset);
  if(texture.outset){
    line.style.setProperty('color','var(--sc-ink,currentColor)');
    line.style.setProperty('background','transparent','important');
    line.style.setProperty('border-image','linear-gradient(currentColor,currentColor) 0 fill / 0 / '+texture.outset+'px stretch','important');
  }else{
    for(const prop of ['border-image','background','color'])line.style.removeProperty(prop);
  }
  line.style.setProperty('--sc-mask-regular',texture.line);
  if(texture.bold)line.style.setProperty('--sc-mask-bold',texture.bold);
  else line.style.removeProperty('--sc-mask-bold');
  return line;
}

export function applySmoothVector(el,path,ring,className){
  el.style.webkitMaskBoxImage='';
  el.style.clipPath='path("'+path+'")';
  el.querySelector(':scope > [data-area-line]')?.remove();
  if(ring)return smoothOutlineLayer(el,path,className);
  el.querySelector(':scope > svg[data-smooth-outline]')?.remove();
  return null;
}
