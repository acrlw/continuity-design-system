import { DEFAULT_CORNER_PROFILE } from './geometry/defaults.js';
import { alignCornerOrigin } from './surfaces/placement.js';
import { findHighOrderFit, highOrderControls, resolveHighOrderCapsule } from './geometry/high-order.js';
import { createCornerGPU } from './batch/gpu.js';
import { createCornerArea } from './batch/area.js';
export { measureCornerFit } from './batch/measure.js';

function writeCornerColor(out, i, color) {
  const [r,g,b,a=1]=color;
  if (![r,g,b,a].every(v=>Number.isFinite(v) && v>=0 && v<=1))
    throw new RangeError('Expected an RGB or RGBA tuple with components in [0, 1]');
  out[i]=r*a; out[i+1]=g*a; out[i+2]=b*a; out[i+3]=a;
}

const transparentCornerInk=[0,0,0,0];
const blackCornerInk=[0,0,0,1];

// Transfer the same visible instances, in paint order, to either backend.
// An invalid item rejects this frame before modifying the displayed image.
function packCornerFrame(items, fit, out, width, height, ratio, strict, degree, pieces, pixelAlign) {
  let count=0, run;
  const runs=[];
  const [cx,cy]=fit.circleCenter;
  for (const item of items) {
    const {w,h,capsule=false,strokeWidth=0,gap=0}=item;
    let {x=0,y=0}=item;
    const short=Math.min(w,h), long=Math.max(w,h), d=item.d??Math.min(short/2,12);
    if (![x,y,w,h,d,strokeWidth,gap].every(Number.isFinite) ||
        short<=0 || strokeWidth<0 || gap<0 || (!capsule && (!(d>0) || d>short/2))) {
      throw new RangeError('Invalid control dimensions, corner extent, stroke or gap');
    }
    if (!capsule && (fit.alpha<4 || fit.alpha>45))
      throw new RangeError('Rectangular corners require an angle from 4° to 45°');
    let R=capsule?short/(2*cy):d/(cx+cy), profile=fit;
    if (capsule && 2*R*(1+cx)>long+1e-7) {
      const cap=!strict && resolveHighOrderCapsule(w,h,{law:fit.law,alpha:fit.alpha,degree:degree===3?7:degree,pieces:degree===3?2:pieces});
      if (!cap) throw new RangeError('Capsule too short for '+fit.alpha+'°');
      profile=findHighOrderFit(fit.law,cap.alpha);
      R=cap.R;
    }
    if (strokeWidth+gap>=R) throw new RangeError('Stroke and gap must fit inside the arc radius');
    // Work on the canvas grid. The stroke and inset share this one origin.
    if (pixelAlign) ({x,y}=alignCornerOrigin(x,y,{dpr:ratio}));
    if (x+w<=0 || y+h<=0 || x>=width || y>=height) continue;
    // Bound temporary area allocations even when a device loses its context.
    if ((Math.ceil(w*ratio)+2)*(Math.ceil(h*ratio)+2)>4*1024*1024)
      throw new RangeError('A control exceeds the 4 megapixel fallback limit');
    // Never sort translucent controls. Adjacent instances at the same
    // angle share coefficients; the ordinary frame is still one draw.
    if (run?.fit!==profile) {
      run={first:count,size:0,fit:profile};
      runs.push(run);
    }
    run.size++;
    const i=16*count++;
    out[i]=x*ratio; out[i+1]=y*ratio; out[i+2]=w*ratio; out[i+3]=h*ratio;
    out[i+4]=R*ratio; out[i+5]=strokeWidth*ratio; out[i+6]=gap*ratio;
    out[i+7]=(capsule?(h>w?6:3):0)+(gap?2:strokeWidth?1:0);
    writeCornerColor(out,i+8,item.stroke??blackCornerInk);
    writeCornerColor(out,i+12,item.fill??(strokeWidth?transparentCornerInk:blackCornerInk));
  }
  return {count,runs};
}

/**
 * A decorative layer for a single stacking and clipping context. The host
 * is a positioned element. Keep real inputs, focus and text in HTML. Call
 * draw after changes to layout, DPR or colours. There is no idle render loop.
 */
export function createCornerLayer(host, {
  law=DEFAULT_CORNER_PROFILE.law, alpha=DEFAULT_CORNER_PROFILE.alpha, degree=DEFAULT_CORNER_PROFILE.degree, pieces=DEFAULT_CORNER_PROFILE.pieces, segs=DEFAULT_CORNER_PROFILE.segs, backend='auto', strict=false, cacheBytes=16*1024*1024
}={}) {
  if (!host?.ownerDocument || typeof host.prepend!=='function') throw new TypeError('Expected a layer host');
  if (![3,4,5,6,7].includes(degree) || ![1,2,3].includes(pieces) || ![4,8,16].includes(segs) ||
      !['auto','webgl2','area'].includes(backend) || (degree===3 && backend==='webgl2') ||
      typeof strict!=='boolean' || !Number.isSafeInteger(cacheBytes) || cacheBytes<0) throw new RangeError('Invalid corner layer options');
  const fit=findHighOrderFit(law,alpha);
  if (!fit || (degree!==3 && !highOrderControls(fit,degree,pieces))) throw new RangeError('No installed corner profile for '+law+' at '+alpha+'°');
  const doc=host.ownerDocument;
  let mounted=null, gpuCanvas=null, areaCanvas=null, gpu=null, area=null;
  let backendName=null, reason=null, disposed=false, lost=false, failedFrame=null;
  let current=new Float32Array(0), next=new Float32Array(0), count=0, W=0, H=0, runs=[];
  const wantsGPU=degree!==3 && backend!=='area';
  function canvas() {
    const el=doc.createElement('canvas');
    el.setAttribute('aria-hidden','true');
    el.style.cssText='display:block;position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    return el;
  }
  function size(el) {
    if (el.width!==W) el.width=W;
    if (el.height!==H) el.height=H;
  }
  function place(el,name) {
    if (mounted!==el) {
      if (mounted?.parentNode===host) mounted.replaceWith(el); else host.prepend(el);
      mounted=el;
      el.dataset.cornerBackend=name;
      backendName=name;
    }
  }
  function onLost(event) {
    event.preventDefault();
    if (disposed) return;
    gpu=null;failedFrame=null;lost=true;reason='WebGL context lost';
    if (W && H) paint();
  }
  function onRestored() {
    if (disposed) return;
    lost=false;reason=null;
    if (W && H) paint();
  }
  function paint() {
    // An unavailable backend stays off. A failed frame gets one retry on
    // the next draw at this size. Resizing starts a fresh budget.
    const sameSize=failedFrame?.width===W && failedFrame.height===H;
    if (wantsGPU && !lost && (!reason || gpu) && !(sameSize && failedFrame.retried)) {
      try {
        if (!gpu) {
          gpuCanvas??=canvas();
          gpu=createCornerGPU(gpuCanvas,degree,pieces);
          gpuCanvas.addEventListener('webglcontextlost',onLost);
          gpuCanvas.addEventListener('webglcontextrestored',onRestored);
        }
        size(gpuCanvas);
        gpu.draw(current,count,runs);
        place(gpuCanvas,'webgl2');
        reason=failedFrame=null;
        if (area) {
          area.dispose();area=null;
          areaCanvas.width=areaCanvas.height=0;
          areaCanvas=null;
        }
        return;
      } catch (error) {
        reason=error?.message || String(error) || 'WebGL draw failed';
        if (gpu) failedFrame={width:W,height:H,retried:sameSize};
        if (gpuCanvas) gpuCanvas.width=gpuCanvas.height=0;
      }
    }
    areaCanvas??=canvas();
    area??=createCornerArea(areaCanvas,degree,segs,cacheBytes,pieces);
    size(areaCanvas);
    place(areaCanvas,'area');
    area.draw(current,count,runs);
  }
  return Object.freeze({
    draw(items, {width=host.clientWidth,height=host.clientHeight,dpr=doc.defaultView?.devicePixelRatio||1,pixelAlign=false}={}) {
      if (disposed) throw new Error('Corner layer has been destroyed');
      if (!Array.isArray(items)) throw new TypeError('Expected an array of controls');
      if (typeof pixelAlign!=='boolean') throw new TypeError('Expected a boolean pixelAlign');
      if (![width,height,dpr].every(v=>Number.isFinite(v)&&v>0) ||
          width*dpr>8192 || height*dpr>8192 || width*height*dpr*dpr>16*1024*1024)
        throw new RangeError('Invalid size or layer exceeds the drawing budget');
      if (next.length<items.length*16) next=new Float32Array(Math.max(512,items.length*16));
      ({count,runs}=packCornerFrame(items,fit,next,width,height,dpr,strict,degree,pieces,pixelAlign));
      [current,next]=[next,current];
      W=Math.max(1,Math.round(width*dpr));H=Math.max(1,Math.round(height*dpr));
      paint();
      return count;
    },
    info() {
      return Object.freeze({backend:backendName,reason,law,alpha,degree,pieces:degree===3?segs:pieces,count,angles:runs.map(r=>r.fit.alpha),
        ...area?.info()??{bytes:0,tiles:0,hits:0,misses:0}});
    },
    destroy() {
      if (disposed) return;
      disposed=true;
      gpuCanvas?.removeEventListener('webglcontextlost',onLost);
      gpuCanvas?.removeEventListener('webglcontextrestored',onRestored);
      // This canvas belongs exclusively to this layer. A scrolled-out or
      // reconfigured preview should not compete with the next GL context.
      gpu?.dispose(true);area?.dispose();
      mounted?.remove();
      if (gpuCanvas) gpuCanvas.width=gpuCanvas.height=0;
      if (areaCanvas) areaCanvas.width=areaCanvas.height=0;
      gpu=area=mounted=gpuCanvas=areaCanvas=backendName=null;
      current=next=new Float32Array(0);count=0;runs=[];
    }
  });
}
