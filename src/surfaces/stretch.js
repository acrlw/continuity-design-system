import { eachHighOrderPoint } from '../geometry/high-order.js';

// Transformed slices can be antialiased separately, leaving a translucent
// seam. Check shared ancestors only once per measurement pass.
function stableTransform(el,cache) {
  if(!el)return true;
  if(cache?.has(el))return cache.get(el);
  const cs=getComputedStyle(el);
  const stable=cs.transform==='none' && cs.translate==='none' && cs.rotate==='none' && cs.scale==='none'
    && cs.animationName==='none' && !/transform|translate|rotate|scale/.test(cs.willChange+' '+cs.transitionProperty)
    && !(cs.transitionProperty==='all' && parseFloat(cs.transitionDuration)>0)
    && stableTransform(el.parentElement||el.getRootNode().host,cache);
  cache?.set(el,stable);
  return stable;
}

export function canStretchCoverage(el,cs,cache) {
  // Floating surfaces can start a slide after mounting, even if the current
  // motion preference suppresses their transition at measurement time.
  return Number.isInteger(window.devicePixelRatio) && cs.writingMode==='horizontal-tb'
    && cs.position!=='fixed'
    && !el.matches('[role="tab"],.ds-tab,[data-selection-motion] > *')
    && stableTransform(el,cache);
}

// Skipping offscreen text must not change an intrinsic button's dimensions.
// Read the declared units here, before any clips or layers are written.
export function hasSizedButtonBox(el,cs) {
  if(el.localName!=='button' || cs.contentVisibility!=='visible' || cs.display.startsWith('inline')
     || !['clip','hidden'].includes(cs.overflowX) || !['clip','hidden'].includes(cs.overflowY))return false;
  const style=el.computedStyleMap?.();
  return style?.get('height')?.unit==='px' && ['px','percent'].includes(style.get('width')?.unit);
}

export function coverageWithinLimit(w,h,pad,limit) {
  const W=w+2*pad,H=h+2*pad;
  return W<=8192 && H<=8192 && W*H<=limit;
}

// Anchor each point to its nearer edge. Only the horizontal and vertical
// runs cross the middle of a stretchable axis. Compute the inner edge on
// the same normals, preserving the original circle centre and entrance angle.
function resizeClip(shape,stroke,ratio) {
  const {w,h,span,radius,inset}=shape;
  const curve=stroke ? {...shape,w:w-2*stroke,h:h-2*stroke,span:span-stroke,
    radius:radius-stroke,inset:inset+stroke} : shape;
  const coord=(x,size)=>x<size/2 ? +x.toFixed(4)+'px' : 'calc(100% - '+ +(size-x).toFixed(4)+'px)';
  const points=[];
  // Only the moving preview uses this 1/16-device-pixel tolerance.
  eachHighOrderPoint(curve,1/(16*ratio),(x,y)=>{
    points.push(coord(x+stroke,w)+' '+coord(y+stroke,h));
  });
  if(stroke) {
    // The outside mask clips this ring. Leave one CSS pixel of bleed, as in
    // the raster stroke. Close the inner path before tracing the outer box.
    const end='calc(100% + 1px)';
    points.push(points[0],'-1px -1px','-1px '+end,end+' '+end,end+' -1px','-1px -1px');
  }
  return 'polygon(evenodd,'+points.join(',')+')';
}

// Compositing two masks per control is expensive while the whole grid moves.
// A temporary rule per distinct tile lets the browser reuse both clips across
// controls. Removing the rules reveals the original, untouched area masks.
let resizeRuleId=0;
export function createResizePreview(root) {
  const scope=root.getRootNode(),win=(root.ownerDocument||root).defaultView;
  const supported='adoptedStyleSheets' in scope && win?.CSSStyleSheet?.prototype?.replaceSync
    && win.CSS.supports('clip-path','polygon(evenodd,0 0,0 100%,100% 0)');
  const rules=new Map(),active=new Set();
  const idle=100;
  let sheet,timer=0,touched=false,windowActive=false,lastWindow=-Infinity;
  function show(el,grid) {
    if(!supported || !grid?.shape)return;
    touched=true;
    // Leave a single layout change on its sliced mask. Only a second batch
    // within the idle window needs a lighter clip for continuous motion.
    if((!timer && !windowActive) || active.has(el))return;
    if(!sheet) {
      sheet=new win.CSSStyleSheet();
      sheet.insertRule('[data-sc-resize~="sized"]{content-visibility:auto}');
      scope.adoptedStyleSheets=[...scope.adoptedStyleSheets,sheet];
    }
    if(!rules.has(grid)){
      const id=++resizeRuleId,selector='[data-sc-resize~="'+id+'"]';
      const add=(target,width)=>{
        const clip=resizeClip(grid.shape,width,grid.ratio);
        sheet.insertRule(target+'{-webkit-mask-box-image:none!important;clip-path:'+clip+'!important}');
      };
      add(selector,0);
      if(grid.strokeWidth){
        add(selector+' > [data-area-line]',grid.strokeWidth);
        // An inline overflow:hidden can round a fractional edge inward
        // before the polygon clips the stroke. Preserve its 1 px bleed on
        // buttons and explicitly non-scrolling hosts only.
        if(win.CSS.supports('overflow-clip-margin','1px')){
          sheet.insertRule(':is(button,[data-continuous-edge])'+selector+
            '{overflow:clip!important;overflow-clip-margin:1px}');
        }
      }
      rules.set(grid,id);
    }
    el.dataset.scResize=rules.get(grid)+(el._scMaskSig?.sized?' sized':'');
    active.add(el);
  }
  function clear(el) {
    if(active.delete(el))el.removeAttribute('data-sc-resize');
  }
  function finish() {
    win.clearTimeout(timer);
    timer=0;
    windowActive=touched=false;
    lastWindow=-Infinity;
    if(!sheet)return;
    for(const el of active)clear(el);
    scope.adoptedStyleSheets=scope.adoptedStyleSheets.filter(s=>s!==sheet);
    sheet=null;
    rules.clear();
  }
  function settle() {
    if(!touched)return;
    touched=false;
    win.clearTimeout(timer);
    timer=win.setTimeout(finish,idle);
  }
  function viewport(elements) {
    if(!supported)return;
    const now=win.performance.now(),repeated=now-lastWindow<idle;
    lastWindow=now;
    if(!repeated)return;
    // A fixed-width button can move with its column without resizing.
    // Visit these controls once per drag, never once per frame.
    if(!windowActive) {
      windowActive=true;
      for(const el of elements) {
        const paint=el._scMaskSig;
        if(paint && !paint.hidden)show(el,paint.stretch);
      }
    }
    touched=true;
    settle();
  }
  return {show,clear,settle,finish,viewport};
}
