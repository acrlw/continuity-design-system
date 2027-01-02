import { smoothPixelArea, smoothInnerPolygon, smoothOffsetReverses } from '../surfaces/area.js';
import { eachSmoothPoint } from '../surfaces/flatten.js';
import { buildSmoothCapsulePath, buildSmoothRectPath } from '../geometry/path.js';
import { buildExactOffsetCapsulePath, buildExactOffsetRectPath } from '../geometry/offset.js';
import { eachHighOrderPoint } from '../geometry/high-order.js';

// Bake the *result* of the outer, stroke and inset masks in one pass. A
// transparent pixel on either side leaves room for translation filtering.
// No DOM mounts, PNG round trips, GPU readbacks or independent mask layers.
function bakeCornerTile(doc, fit, degree, segs, data, i, pieces) {
  const w=data[i+2], h=data[i+3], R=data[i+4], line=data[i+5], gap=data[i+6];
  const capsule=data[i+7]>=3, vertical=data[i+7]>=6;
  const [cx,cy]=fit.circleCenter, span=R*(cx+(capsule?1:cy));
  const points=[];
  function add(x,y) {
    const last=points.at(-1);
    if (!last || Math.hypot(x+1-last[0],y+1-last[1])>1e-6) points.push([x+1,y+1]);
  }
  if (degree===3) {
    const options={segs,d:span,alpha:fit.alpha,law:fit.law,fitMode:'arc'};
    const path=capsule?buildSmoothCapsulePath(w,h,options):buildSmoothRectPath(w,h,options);
    if (!eachSmoothPoint(path,.00125,add)) throw new Error('Unexpected surface path');
  } else {
    eachHighOrderPoint({w,h,law:fit.law,alpha:fit.alpha,capsule,vertical,degree,pieces,span,R,radius:R,inset:0},.00125,add);
  }
  const [x,y]=points[0], last=points.at(-1);
  if (Math.hypot(x-last[0],y-last[1])<1e-6) points.pop();
  const canvas=doc.createElement('canvas');
  const W=canvas.width=Math.ceil(w)+2, H=canvas.height=Math.ceil(h)+2;
  const ctx=canvas.getContext('2d');
  const image=ctx.createImageData(W,H);
  const outer=smoothPixelArea(points,W,H);
  function offset(t) {
    const inner=smoothInnerPolygon(points,t);
    if (!smoothOffsetReverses(points,inner)) return smoothPixelArea(inner,W,H);
    // A short flattened chord folded back. Sample the actual parallel
    // curve and move its inset coordinate system back into this same tile.
    const wi=w-2*t, hi=h-2*t;
    const outline=[];
    const point=(x,y)=>outline.push([x+1+t,y+1+t]);
    if (degree===3) {
      const path=capsule
        ?buildExactOffsetCapsulePath(wi,hi,t,h,{law:fit.law,alpha:fit.alpha,segs})
        :buildExactOffsetRectPath(w,h,t,span,fit.law,fit.alpha,segs);
      if (!eachSmoothPoint(path,.00125,point)) throw new Error('Unexpected inset path');
    } else {
      eachHighOrderPoint({w:wi,h:hi,law:fit.law,alpha:fit.alpha,capsule,vertical,degree,pieces,
        span:span-t,R,radius:R-t,inset:t},.00125,point);
    }
    return smoothPixelArea(outline,W,H);
  }
  const inside=line?offset(line):outer;
  const center=gap?offset(line+gap):inside;
  const pixels=image.data;
  for (let p=0; p<W*H; p++) {
    const edge=Math.max(0,outer[p]-inside[p]), fill=center[p];
    const a=data[i+11]*edge+data[i+15]*fill;
    if (a<=0) continue;
    pixels[4*p+3]=255*a;
    for (let k=0; k<3; k++) pixels[4*p+k]=255*(data[i+8+k]*edge+data[i+12+k]*fill)/a;
  }
  ctx.putImageData(image,0,0);
  return canvas;
}

export function createCornerArea(canvas, degree, segs, limit, pieces=2) {
  const ctx=canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  const entries=new Map();
  let bytes=0, hits=0, misses=0;
  function getTile(data,i,fit) {
    // Position is deliberately excluded. A moving layer only translates the
    // final bitmap and the cached brush never survives a colour change by mistake.
    const key=fit.alpha+'/'+data.subarray(i+2,i+16).join('/');
    let tile=entries.get(key);
    if (tile) {
      hits++;
      entries.delete(key);
      entries.set(key,tile);
      return tile;
    }
    misses++;
    tile=bakeCornerTile(canvas.ownerDocument,fit,degree,segs,data,i,pieces);
    const size=tile.width*tile.height*4;
    if (size<=limit) {
      while (entries.size && (bytes+size>limit || entries.size>=256)) {
        const oldest=entries.keys().next().value, old=entries.get(oldest);
        entries.delete(oldest);
        bytes-=old.width*old.height*4;
        old.width=old.height=0;
      }
      entries.set(key,tile);
      bytes+=size;
    }
    return tile;
  }
  return {
    draw(data,count,runs) {
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.imageSmoothingEnabled=true;
      for (const {first,size,fit} of runs) for (let n=first; n<first+size; n++) {
        const i=n*16;
        ctx.drawImage(getTile(data,i,fit),data[i]-1,data[i+1]-1);
      }
    },
    info:()=>({bytes,tiles:entries.size,hits,misses}),
    dispose() {
      for (const tile of entries.values()) tile.width=tile.height=0;
      entries.clear();bytes=0;
    }
  };
}
