// Run sequentially. One browser, two small pages. Check the composited alpha,
// not the width of a thresholded screenshot or the input path's bounding box.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
import { classicBody } from '../scripts/lib/inline-geometry.mjs';
import { assembleCornerLayer } from '../scripts/lib/geometry-source.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const code=classicBody(read('standalone/smooth-corner.js'))+'\n'+assembleCornerLayer(read);
const browser=process.env.WEBKIT?await webkit.launch():await chromium.launch({
  channel:process.env.CHANNEL||'chrome',args:['--disable-background-networking','--renderer-process-limit=1']
});
const cell=136, row=56;
async function check(dpr) {
  const p=await browser.newPage({
    viewport:{width:6*cell,height:12*row},deviceScaleFactor:dpr,offline:true
  });
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(4000);
  try {
    await p.setContent('<!doctype html><style>*{margin:0;padding:0;box-sizing:border-box}</style>');
    await p.addScriptTag({content:code});
    const rows=await p.evaluate(({cell,row,dpr})=>{
      const make=(parent,css)=>{
        const el=document.createElement('div');el.style.cssText='position:absolute;'+css;
        parent.append(el);return el;
      };
      const rows=[];
      window.layers=[];
      for(const capsule of [false,true])for(const method of [4,8,16,6,7,'layer']){
        const gpu=method==='layer',degree=gpu?7:method===6||method===7?method:3;
        const law=degree>=6?'poly-g3':'exp-default',segs=degree===3?method:4;
        const h=capsule?40:48,w=128,d=18,opts={degree,segs,law,alpha:27};
        const {R,span}=resolveHighOrderCorner(w,h,{...opts,degree:7,d,capsule});
        const turn=capsule?Math.PI:Math.PI/2, corners=capsule?2:4;
        const P=2*(w-2*span)+(capsule?0:2*(h-2*span))+corners*R*(turn+2*27*Math.PI/180);
        const host=make(document.body,`left:0;top:${rows.length*row}px;width:${6*cell}px;height:${row}px`);
        const layer=gpu?createCornerLayer(host,opts):null,items=[];
        for(const [idx,kind] of ['ring','fill','nested'].entries())for(const f of [0,.5]) {
          const x=(idx*2+2*f)*cell+4, shift=f/dpr;
          const line=kind==='fill'?0:1, gap=kind==='nested'?4:0;
          if(layer) {
            items.push({x:x+shift,y:4+shift,w,h,d,capsule,strokeWidth:line,gap,
                        fill:[0,0,0,kind==='ring'?0:1]});
            continue;
          }
          const parent=make(host,`left:${x}px;top:4px;width:${w}px;height:${h}px;transform:translate(${shift}px,${shift}px)`);
          const box=make(parent,'inset:0;'+(line?'':'background:black'));
          applyAnalyticSmoothMask(box,{...opts,d,capsule,strokeWidth:line,stroke:'black'});
          if(degree>3&&box.dataset.scDegree!==String(degree))throw Error('Unexpected cubic fallback');
          if(gap){
            const child=make(box,'inset:5px;background:black');
            applyAnalyticSmoothMask(child,{...opts,d:d-5,capsule,inset:5});
          }
        }
        if(layer){
          layer.draw(items);layers.push(layer);
          if(host.firstChild.style.pointerEvents!=='none'||host.firstChild.getAttribute('aria-hidden')!=='true')
            throw Error('Decorative canvas intercepts input');
        }
        rows.push({P,capsule,method:layer?.info().backend||method});
      }
      return rows;
    },{cell,row,dpr});
    const png=await p.screenshot({omitBackground:true});
    const values=await p.evaluate(async ({src,rows,cell,row,dpr})=>{
      const img=new Image();img.src='data:image/png;base64,'+src;await img.decode();
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
      const g=c.getContext('2d',{willReadFrequently:true});
      g.drawImage(img,0,0);
      return rows.map(({P},j)=>{
        const a=[];
        for(let i=0;i<6;i++) {
          const pixels=g.getImageData(i*cell*dpr,j*row*dpr,cell*dpr,row*dpr).data;
          let sum=0;
          for(let k=3;k<pixels.length;k+=4)sum+=pixels[k];
          a.push(sum/(255*dpr*dpr));
        }
        return {line:[0,1].map(i=>a[i]/(P-Math.PI)),gap:[0,1].map(i=>(a[i+2]-a[i+4])/(P-6*Math.PI))};
      });
    },{src:png.toString('base64'),rows,cell,row,dpr});
    for(const [i,v] of values.entries()) {
      const msg=JSON.stringify({dpr,...rows[i],...v});
      if(process.env.VERBOSE) console.log(msg);
      assert.ok(v.line.every(t=>Math.abs(t-1)<.045),msg);
      assert.ok(v.gap.every(t=>Math.abs(t-4)<.06),msg);
    }
    const result=await p.evaluate(async ()=>{
      for(const layer of layers)layer.destroy();
      const host=document.createElement('div');
      host.style.cssText='position:relative;width:170px;height:128px';
      document.body.replaceChildren(host);
      const item={w:128,h:44,d:18,strokeWidth:1,stroke:[0,0,1]};
      const area=createCornerLayer(host,{degree:6,law:'poly-g3',backend:'area'});
      area.draw([item,{...item,x:200}]);
      area.draw([{...item,x:.25}]);
      const stat=area.info();
      if(stat.hits!==1||stat.misses!==1||stat.count!==1||stat.tiles!==1||stat.bytes<=0)
        throw Error('Bad tile cache '+JSON.stringify(stat));
      // Read a horizontal section across both edges of a nested frame.
      // The stationary frame must match an integer placement exactly. The
      // moving frame retains the half pixel and both have the same gap.
      function checkPlacement(target) {
        const dpr=devicePixelRatio;
        const frame=Object.freeze({...item,x:8+.5/dpr,y:8+.5/dpr,gap:4,fill:[1,0,0]});
        const scan=(box,options)=>{
          target.draw([box],options);
          const view=host.querySelector('canvas'),w=view.width,y=30*dpr;
          if(target.info().backend==='area')return view.getContext('2d').getImageData(0,y,w,1).data;
          const gl=view.getContext('webgl2'),row=new Uint8Array(w*4);
          gl.readPixels(0,view.height-1-y,w,1,gl.RGBA,gl.UNSIGNED_BYTE,row);
          return row;
        };
        const moving=scan(frame);
        const snapped=scan(frame,{pixelAlign:true});
        const reference=scan({...frame,x:8+1/dpr,y:8+1/dpr});
        const left=8*dpr*4;
        if(Math.abs(moving[left+3]-128)>2 || snapped[left+3]!==0 ||
           snapped[left+7]<254 || !snapped.every((v,i)=>v===reference[i]))
          throw Error('Incorrect placement '+target.info().backend+' at '+dpr+'×');
        for (const row of [moving,snapped]) {
          let stroke=0,all=0;
          for(let i=0;i<row.length;i+=4) {
            if(row[i+2])stroke+=row[i+3]/255;
            all+=row[i+3]/255;
          }
          if(Math.abs(stroke/dpr-2)>.03||Math.abs((frame.w-all/dpr)/2-4)>.03)
            throw Error('Placement changed stroke or inset');
        }
      }
      checkPlacement(area);
      const mixed=[
        {x:2,y:4,w:72,h:26,d:9,fill:[1,0,0]},
        {x:84,y:8,w:80,h:64,capsule:true,fill:[0,1,0]},
        {x:10,y:76,w:128,h:44,fill:[0,0,1]}
      ];
      function checkPixels(layer) {
        const canvas=host.querySelector('canvas');
        const gpu=layer.info().backend==='webgl2', scale=canvas.height/128;
        function pixel(x,y) {
          const u=Math.floor(x*scale),v=Math.floor(y*scale);
          if(!gpu)return canvas.getContext('2d').getImageData(u,v,1,1).data;
          const gl=canvas.getContext('webgl2'), out=new Uint8Array(4);
          gl.readPixels(u,canvas.height-1-v,1,1,gl.RGBA,gl.UNSIGNED_BYTE,out);
          return out;
        }
        const colors=[pixel(38,17),pixel(124,40),pixel(74,98)];
        if(colors.some((p,i)=>p[i]<250||p[3]<250)||pixel(85,9)[3]!==0||pixel(126,73)[3]!==0)
          throw Error('Failed to draw separate angle runs '+JSON.stringify(colors));
      }
      area.draw(mixed);
      checkPixels(area);
      const angles=area.info().angles;
      if(angles.length!==3||angles[0]!==27||Math.abs(angles[1]-14.817919539)>1e-7||angles[2]!==27)
        throw Error('Missing adaptive profile in area draw');
      area.draw([item]);
      for (const invalid of [{w:64,h:64,capsule:true},{gap:30},{fill:[1,2,1]},{x:NaN}]){
        let rejected=false;
        try{area.draw([{...item,...invalid}]);}catch(e){rejected=e instanceof RangeError;}
        if(!rejected||area.info().count!==1)throw Error('Invalid frame accepted');
      }
      area.destroy();area.destroy();
      // Use the same stroke and nested gap for the one-, two- and
      // three-piece shader programs. Compare premultiplied coverage
      // with the independently rasterized area tile, in drawing order.
      function coverage(profile,backend,thick=false) {
        const candidate=createCornerLayer(host,{...profile,backend});
        try {
          candidate.draw(mixed);
          checkPixels(candidate);
          const info=candidate.info();
          if(info.degree!==profile.degree||info.pieces!==profile.pieces||
              info.angles.join()!==angles.join())throw Error('Wrong polynomial profile');
          const el=host.querySelector('canvas'),w=el.width,h=el.height;
          const dpr=h/128;
          const frame=thick?[{w:100,h:100,d:20,x:5,y:8,strokeWidth:.9*resolveHighOrderCorner(100,100,{...profile,d:20}).R}]
            :[{...item,x:2+.5/dpr,y:3+.5/dpr},
            {x:5,y:55,w:80,h:64,capsule:true,strokeWidth:1,gap:4,fill:[0,0,1]}];
          candidate.draw(frame);
          if(backend==='area')return el.getContext('2d').getImageData(0,0,w,h).data;
          const gl=el.getContext('webgl2'),pixels=new Uint8Array(w*h*4),flipped=new Uint8Array(w*h*4);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          for(let y=0;y<h;y++)flipped.set(pixels.subarray(y*w*4,(y+1)*w*4),(h-1-y)*w*4);
          return flipped;
        } finally {candidate.destroy();}
      }
      if(devicePixelRatio===1){
        const gpu=!!document.createElement('canvas').getContext('webgl2');
        for(const [pieces,degree,thick] of [[1,4],[3,4],[2,5],[3,5],[3,6],[3,7],[2,7,true]]) {
          const profile={pieces,degree};
          const reference=coverage(profile,'area',thick);
          if(thick && (reference[4*(8*170+55)+3]!==255||reference[4*(58*170+55)+3]!==0))
            throw Error('Incorrect thick stroke in area fallback');
          if(!gpu)continue;
          const actual=coverage(profile,'webgl2',thick);
          let sum=0,error=0,mass=0;
          for(let i=3;i<actual.length;i+=4) {
            const row=i/(4*170);
            if(row<50)sum+=actual[i];
            error+=Math.abs(actual[i]-reference[i]);
            mass+=reference[i];
          }
          if(!sum||error/mass>(thick ? .003 : .035))throw Error('Coverage mismatch '+pieces+'×'+degree+': '+error/mass);
        }
      }
      for(const profile of [{strict:true},{alpha:53}]){
        const limited=createCornerLayer(host,{...profile,backend:'area'});
        let rejected=false;
        try { limited.draw(mixed); } catch(e){ rejected=e instanceof RangeError; }
        if(!rejected || limited.info().count)throw Error('Unsupported frame has been drawn');
        limited.destroy();
      }
      const layer=createCornerLayer(host);
      checkPlacement(layer);
      const defaults=layer.info();
      if(defaults.law!=='poly-g3'||defaults.alpha!==27||defaults.degree!==7)
        throw Error('Unexpected default corner layer '+JSON.stringify(defaults));
      layer.draw([item,{...item,w:36,h:116,x:130,capsule:true}]);
      const canvas=host.querySelector('canvas'),backend=layer.info().backend;
      layer.draw(mixed);
      checkPixels(layer);
      if(layer.info().backend!==backend||layer.info().angles.join()!==angles.join()||
          canvas!==host.querySelector('canvas')) throw Error('Adaptive draw replaced canvas');
      layer.draw([item,{...item,w:36,h:116,x:130,capsule:true}]);
      if(layer.info().angles.join()!=='27')throw Error('Profile was not restored');
      if(backend==='area'&&!layer.info().reason.includes('unavailable'))throw Error(layer.info().reason);
      if(backend==='webgl2') {
        const gl=canvas.getContext('webgl2'), draw=gl.drawArraysInstanced;
        let attempts=0;
        const fail=()=>{attempts++; throw new RangeError('Drawing buffer too small');};
        function fallback() {
          layer.draw(mixed);
          const state=layer.info();
          if(state.backend!=='area'||!state.tiles||state.reason!=='Drawing buffer too small'||
             host.childElementCount!==1||canvas.width||canvas.height)throw Error('Invalid failed frame fallback');
          checkPixels(layer);
        }
        function recovered() {
          const state=layer.info();
          if(state.backend!=='webgl2'||state.reason!==null||state.bytes||state.tiles||
             host.firstElementChild!==canvas||host.childElementCount!==1)throw Error('Failed frame not recovered');
        }
        gl.drawArraysInstanced=fail;
        try {fallback();} finally {gl.drawArraysInstanced=draw;}
        layer.draw(mixed);
        recovered();
        checkPixels(layer);
        gl.drawArraysInstanced=fail;
        try {fallback();fallback();fallback();} finally {gl.drawArraysInstanced=draw;}
        if(attempts!==3)throw Error('Unbounded WebGL draw retries');
        layer.draw([item],{width:140,height:96});
        recovered();
        layer.draw(mixed);
        checkPixels(layer);
      }
      const ext=backend==='webgl2'&&canvas.getContext('webgl2').getExtension('WEBGL_lose_context');
      if(ext){
        const wait=(event,action)=>new Promise((ok,fail)=>{
          const t=setTimeout(()=>fail(Error('No '+event)),3000);
          canvas.addEventListener(event,()=>{clearTimeout(t);ok();},{once:true});
          action();
        });
        await wait('webglcontextlost',()=>ext.loseContext());
        if(layer.info().backend!=='area'||!layer.info().tiles)throw Error('Missing fallback');
        layer.draw([{...item,x:2}]);
        await new Promise(r=>setTimeout(r,80));
        await wait('webglcontextrestored',()=>ext.restoreContext());
        if(layer.info().backend!=='webgl2'||layer.info().count!==1||host.childElementCount!==1)
          throw Error('Failed restore');
      }
      // The layer already owns the context. Destruction should neither ask
      // for another one nor dispatch a second loss while releasing the first.
      canvas.getContext=()=>{throw Error('Context re-opened during destroy');};
      layer.destroy();layer.destroy();
      if(host.children.length)throw Error('Leaked drawing surface');
      // A nested DOM mask must follow the parent's angle, even when its
      // own aspect ratio would allow a longer transition.
      const outer=document.createElement('div'),inner=document.createElement('div');
      outer.style.cssText='width:80px;height:64px';
      inner.style.cssText='width:72px;height:56px;margin:4px';
      host.append(outer);outer.append(inner);
      const style={capsule:true,strokeWidth:1};
      applyAnalyticSmoothMask(outer,style);
      applyAnalyticSmoothMask(inner,{...style,inset:4});
      for(const el of [outer,inner]) {
        if (el.dataset.scDegree!=='7'||!(Math.abs(Number(el.dataset.scAlpha)-angles[1])<1e-7))
          throw Error('Incorrect degree or angle for nested DOM capsule');
      }
      outer.style.width='93px';
      applyAnalyticSmoothMask(outer,style);
      if(outer.dataset.scAlpha!=='27')throw Error('DOM capsule did not restore 27°');
      applyAnalyticSmoothMask(outer,{...style,degree:3});
      if('scAlpha' in outer.dataset||'scDegree' in outer.dataset)throw Error('Stale high-order metadata');
      return {backend,recovered:!!ext};
    });
    assert.deepEqual(errors,[]);
    const summary=key=>{
      const a=values.flatMap(v=>v[key]);return [Math.min(...a),Math.max(...a)].map(t=>t.toFixed(4)).join('–');
    };
    console.log(browser.browserType().name(),dpr+'×','stroke',summary('line'),'gap',summary('gap'),result);
  } finally {await p.close();}
}
try {for(const ratio of [1,2])await check(ratio);} finally {await browser.close();}
