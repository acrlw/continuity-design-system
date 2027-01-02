// 运行 node tests/outline-width.cjs，WEBKIT=1 切换浏览器。用浏览器自身解码截图。
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');
const file = pathToFileURL(path.join(__dirname, '../specimen.html')).href;

async function measure(page, card, dpr, profile=false) {
  // WebKit 在截图边界处会截断外延蒙版。先截取视口，再按元素在设备像素网格中的位置取样。
  const box = await card.boundingBox();
  const png = await page.screenshot({ animations: 'disabled' });
  return page.evaluate(async ({ data, dpr, box, profile }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    const x = Math.round((box.x-2)*dpr), y = Math.round((box.y-2)*dpr);
    const w = canvas.width = Math.round((box.x+box.width+2)*dpr)-x;
    const h = canvas.height = Math.round((box.y+box.height+2)*dpr)-y;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, -x, -y);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    // 分数倍率下可能没有一个像素被完全覆盖。固定黑线白底，按像素覆盖量积分。
    const scan = (x, y, dx, dy) => Array.from({ length: Math.ceil(6*dpr) },
      (_, i) => pixels[4 * ((y + i*dy)*w + x + i*dx)]);
    const edges = [scan(w>>1, 0, 0, 1), scan(w>>1, h-1, 0, -1),
      scan(0, h>>1, 1, 0), scan(w-1, h>>1, -1, 0)];
    if (profile) return edges.map(line => line.map(red => 255-red));
    return edges.map(line => line.reduce((sum, red) => sum + (255-red)/255, 0));
  }, { data: png.toString('base64'), dpr, box, profile });
}

// The same amount of ink can be spread over an extra pixel. Check its
// distribution on the actual specimen as well as the sum of each scan.
async function checkRestingEdges(page,dpr) {
  await page.locator('#surface-proof').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await page.addStyleTag({content:`
    #surface-proof .proof-stage {background:white!important}
    #surface-proof .proof-box > [data-smooth-outline] {--sc-ink:black!important;transition:none!important}
    #surface-proof .proof-interior {opacity:0!important}
  `});
  await page.locator('[data-proof-shift="0.5"]').click();
  await page.waitForFunction(()=>document.getElementById('proof-after').textContent.startsWith('1.00'));
  for(const id of ['proof-dom','proof-aligned']){
    const box=page.locator('#'+id+' .proof-box').first();
    for(const edge of await measure(page,box,dpr,true)){
      const ink=edge.filter(v=>v>2);
      const expected=id==='proof-dom' ? [128,...Array(dpr-1).fill(255),128] : Array(dpr).fill(255);
      assert.ok(ink.length===expected.length && ink.every((v,i)=>Math.abs(v-expected[i])<=2),
        [id,dpr+'×',...edge].join(' '));
    }
  }
  await page.locator('[data-proof-shift="0"]').click();
}

// 短边取整后像素数相同的胶囊仍有不同的端帽半径。积分横截面，核对实际的短边和缓存复用。
async function checkFractionalCaps(page, dpr) {
  const errors = await page.evaluate(async () => {
    const opts = { law:'cubic-g3', alpha:27, segs:4, fitMode:'arc', optimize:true };
    const errors = [];
    for (const vertical of [false, true]) for (const size of [41, 41.0625]) {
      const w = vertical ? size : 144, h = vertical ? 144 : size;
      const tile = smoothCoverageTile(w, h, 12, opts, true, 2, 1);
      if (!tile) throw new Error('胶囊蒙版缺失');
      const image = new Image();
      image.src = tile.outer.match(/url\("([^"]+)"\)/)[1];
      await image.decode();
      const canvas = document.createElement('canvas');
      const W = canvas.width = image.width, H = canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const line = vertical ? ctx.getImageData(0, H>>1, W, 1) : ctx.getImageData(W>>1, 0, 1, H);
      let width = 0;
      for (let i = 3; i < line.data.length; i += 4) width += line.data[i]/255;
      errors.push(Math.abs(width - size*devicePixelRatio));
    }
    return errors;
  });
  assert.ok(errors.every(v => v < .01), '胶囊短边误差 ' + dpr+'× '+errors.join(' '));
}

async function checkFractionalEdges(page, dpr) {
  await page.setViewportSize({ width: 1440, height: 980 });
  // 只增强对比度，保留实际位置、裁切、蒙版和玻璃模糊。黑白覆盖量可直接换算为线宽。
  await page.addStyleTag({ content: `
    .sc-canvas-shell, .sc-float-bar, .glass-stage, .glass-tile, .export-preview, .export-code-shell,
    .palette-strip > :not([data-smooth-outline]) {background:white!important; box-shadow:none!important}
    :is(.sc-canvas-shell,.sc-float-bar,.glass-tile,.export-preview,.export-code-shell,.palette-strip)
       > [data-smooth-outline] {--sc-ink:black!important}
  ` });
  for (const selector of ['.palette-strip', '#sc-canvas-shell', '.sc-float-bar',
    '.glass-tile.is-thin', '.glass-tile.is-control', '.export-preview', '.export-code-shell']) {
    const item = page.locator(selector).first();
    await item.evaluate(el => el.scrollIntoView({ block:'center', behavior:'instant' }));
    // The layout box moves synchronously. Wait for the compositor to paint
    // the new viewport as well, so we don't measure a preceding scroll tile.
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const edges = await measure(page, item, dpr);
    const detail = [selector, dpr+'×', ...edges.map(v => v.toFixed(3))].join(' ');
    assert.ok(edges.every(value => Math.abs(value-dpr) < 0.2), detail);
  }
}

async function checkCornerCoverage(page, card, dpr) {
  if (dpr!==1 && dpr!==2) return;
  const caps = await page.evaluate(() => {
    const opts={law:'exp-default',alpha:.5,segs:16,fitMode:'arc',optimize:true};
    return [16,24].map(h=>{
      const tile=smoothCoverageTile(44,h,h/2,opts,true,0,1,true);
      return !!(tile?.outer && tile.line && tile.bold);
    });
  });
  assert.deepEqual(caps,[true,true],dpr+'× 小角度胶囊内缩丢失');
  if(dpr!==2)return;

  // 只放大颜色对比。将 194×65 配色卡对齐到整像素，测转角本身，避免把平移误差计入。
  await page.addStyleTag({content:`
    .palette-card.active > :not([data-smooth-outline]) {opacity:0}
  `});
  await card.evaluate(el=>{
    const r=el.getBoundingClientRect();
    el.style.left=(Math.ceil(r.x)-r.x)+'px';
    el.style.top=(parseFloat(el.style.top)+Math.ceil(r.y)-r.y)+'px';
  });
  const r=await card.boundingBox();
  const png=await page.screenshot({clip:{x:r.x-4,y:r.y-4,width:r.width+8,height:r.height+8},animations:'disabled'});
  const error=await card.evaluate(async(el,data)=>{
    const img=new Image();
    img.src='data:image/png;base64,'+data;
    await img.decode();
    const canvas=document.createElement('canvas');
    const w=canvas.width=img.width,h=canvas.height=img.height;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(img,0,0);
    const rgba=ctx.getImageData(0,0,w,h).data;
    // 参考值由完整外框和内缩轮廓的像素面积之差计算，绕过缩图拼接和浏览器的蒙版合成。
    const g=el._scGeometry, pts=[];
    eachSmoothPoint(controlSurfacePath(g.w,g.h,g.d,g,g.cap,g.t),.00002,
      (x,y)=>pts.push([2*x+8,2*y+8]));
    const outer=smoothPixelArea(pts,w,h),inner=smoothPixelArea(smoothInnerPolygon(pts,3),w,h);
    let diff=0,total=0;
    for(let y=8;y<h-8;y++)for(let x=8;x<w-8;x++){
      if(Math.max(Math.min(x,w-1-x),Math.min(y,h-1-y))>2*g.d+8)continue;
      const i=y*w+x,ref=outer[i]-inner[i];
      diff+=Math.abs(1-rgba[4*i]/255-ref);
      total+=ref;
    }
    return diff/total;
  },png.toString('base64'));
  assert.ok(error<.01,'2× 配色卡四角描边的覆盖率误差 '+error);
}

// 独立组件的 1 px 内描边必须在大面板上保持连续，不能只验证小控件的蒙版。
async function checkPanel(page, dpr) {
  await page.goto('about:blank');
  await page.setContent(`
    <style>body {margin:0;background:white} #panel {width:600px;height:480px;--ct-stroke:black}</style>
    <div id="panel" data-continuous="25.6" data-continuous-stroke="1"></div>
  `);
  await page.addScriptTag({ path: path.join(__dirname, '../src/continuous-ui.global.js') });
  const { width, height } = await page.locator('#panel').boundingBox();
  for (const law of ['cubic-g3', 'cubic-g2', 'exp-default']) {
    await page.evaluate(law => { ContinuityUI.bindContinuousUI(document, { law }); }, law);
    // 左上角紧贴视口，右下角留出抗锯齿像素，避免截图裁掉部分描边。
    const png = await page.screenshot({ clip:{ x:0, y:0, width:width+20, height:height+20 } });
    const widths = await page.evaluate(async ({data, width, height}) => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
      const w = Math.round(width*devicePixelRatio), h = Math.round(height*devicePixelRatio);
      const result = [];
      for (const right of [false, true]) for (const bottom of [false, true]) {
        const ink = (x, y) => {
          if (right) x = w-1-x;
          if (bottom) y = h-1-y;
          return x<0 || y<0 ? 0 : 1-pixels[4*(y*image.width+x)]/255;
        };
        // 两条相邻对角线的像素中心沿法线相隔 1/√2 个设备像素。
        let diagonal = 0, edge = 0;
        for (let i = -2; i < Math.ceil(26*devicePixelRatio); i++) {
          diagonal += ink(i, i) + ink(i, i+1);
          edge += right === bottom ? ink(i, h>>1) : ink(w>>1, i);
        }
        result.push(edge, diagonal/Math.SQRT2);
      }
      return result;
    }, {data:png.toString('base64'), width, height});
    assert.ok(widths.every(v => Math.abs(v-dpr) < .08), [law, dpr+'×', ...widths.map(v => v.toFixed(3))].join(' '));
  }
}

// Regression for a 620 × 78 two-row toolbar. A fractional device height
// used to bypass coverage masks. A straight-edge test alone missed it.
async function checkWrappedToolbar(page,dpr) {
  const bar=page.locator('#demo-adaptive-bar');
  await page.locator('[data-tb-w="wrap"]').click();
  await bar.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await page.waitForFunction(()=>{
    const el=document.getElementById('demo-adaptive-bar');
    return el._scGeometry?.quarter && el._scGeometry.h===78;
  },null,{timeout:4000});
  await page.addStyleTag({content:`
    .ui-tb-stage,#demo-tb-host,#demo-adaptive-bar{background:white!important}
    #demo-adaptive-bar>:not([data-smooth-outline]){visibility:hidden!important}
    #demo-adaptive-bar>[data-smooth-outline]{--sc-ink:black!important;transition:none!important}
  `});
  for(const phase of [0,.5]){
    const box=await bar.evaluate(async(el,px)=>{
      el.style.transform='translate('+px+'px,'+px+'px)';
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      if(!el.querySelector(':scope > [data-area-line]'))throw Error('Missing wrapped toolbar coverage');
      const {x,y,width,height}=el.getBoundingClientRect();
      return {x,y,width,height};
    },phase/dpr);
    const png=await page.screenshot({animations:'disabled'});
    const widths=await bar.evaluate(async(el,{data,box,dpr})=>{
      const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
      const c=document.createElement('canvas'),pad=5;
      c.width=Math.round((box.width+2*pad)*dpr);
      c.height=Math.round((box.height+2*pad)*dpr);
      const ctx=c.getContext('2d');
      ctx.drawImage(img,-Math.round((box.x-pad)*dpr),-Math.round((box.y-pad)*dpr));
      const {width:w,height:h}=c, rgba=ctx.getImageData(0,0,w,h).data;
      const g=el._scGeometry, opts=highOrderSurface(g.w,g.h,g.d,g,g.cap,g.t);
      // Independent reference. Offset the polynomial analytically along its
      // normal. The DOM instead offsets a polygon and composites two masks.
      const quarter=t=>{
        const points=[];
        const shape=highOrderQuarter(g.w-2*t,g.h-2*t,g.quarter,t);
        eachHighOrderPoint(shape,.00004,(x,y)=>points.push([shape.w-x+t,y+t]));
        return points.slice(0,points.length/4);
      };
      const outer=quarter(0),inner=quarter(1),result=[];
      for(const right of [false,true])for(const bottom of [false,true]) {
        const ink=(x,y)=>1-rgba[4*((bottom?h-1-y:y)*w+(right?w-1-x:x))]/255;
        // Locate the raster grid by the first moment of each straight edge.
        // Layout coordinates can differ from the composited origin by a pixel.
        function origin(horizontal) {
          let area=0,moment=0;
          for(let i=0;i<(pad+4)*dpr;i++) {
            const coverage=horizontal?ink(w>>1,i):ink(i,h>>1);
            area+=coverage;moment+=(i+.5)*coverage;
          }
          result.push(area/dpr);
          return moment/area-.5*dpr;
        }
        const offsets=[origin(false),origin(true)];
        for(const axis of [0,1]){
          const edge=points=>points.map(p=>[p[axis],p[1-axis]]).sort((a,b)=>a[0]-b[0]);
          const a=edge(outer),b=edge(inner);
          const sample=(p,x)=>{
            let l=0,r=p.length-1;
            if(x>=p[r][0])return p[r][1];
            while(r-l>1){const m=(l+r)>>1;if(p[m][0]>x)r=m;else l=m;}
            return p[l][1]+(x-p[l][0])*(p[r][1]-p[l][1])/(p[r][0]-p[l][0]);
          };
          // Scan along the more nearly normal axis. Integrate the projected
          // width of a 1 px ring over the entire pixel, including oblique arcs.
          for(let i=0;i<offsets[axis]+(axis?opts.rise:opts.span)*dpr;i++){
            const x=(i+.5-offsets[axis])/dpr;
            if(x<1||sample(a,x-.01)-sample(a,x+.01)>.0201)continue;
            let projected=0,actual=0;
            for(let k=0;k<16;k++){
              const u=x+((k+.5)/16-.5)/dpr;
              projected+=dpr*(sample(b,u)-sample(a,u))/16;
            }
            const stop=offsets[1-axis]+(sample(b,x)+5)*dpr;
            for(let j=0;j<stop;j++)actual+=axis?ink(j,i):ink(i,j);
            result.push(actual/projected);
          }
        }
      }
      return [result.length,Math.min(...result),Math.max(...result)];
    },{data:png.toString('base64'),box,dpr});
    const [n,min,max]=widths;
    assert.ok(n>40 && min>.88 && max<1.12,'toolbar '+dpr+'× shift '+phase+' '+JSON.stringify(widths));
  }
}

// The studio puts the rail and native input on separate layers. Disabled
// opacity on the input used to reveal a line through the left half of the knob.
async function checkDisabledThumb(page,dpr) {
  const comb=page.locator('#sc-tb-comb');
  assert.equal(await comb.getAttribute('aria-pressed'),'false');
  await page.locator('#sc-tb-settings').click();
  const input=page.locator('#sc-comb-gain');
  assert.ok(await input.isDisabled());
  await input.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  const png=await page.screenshot({animations:'disabled'});
  const result=await input.evaluate(async (el,data)=>{
    const img=new Image();
    img.src='data:image/png;base64,'+data;
    await img.decode();
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    canvas.width=img.width;canvas.height=img.height;
    ctx.drawImage(img,0,0);
    const r=el.getBoundingClientRect(),t=(el.valueAsNumber-el.min)/(el.max-el.min);
    const x=r.x+7.5+t*(r.width-15),y=r.y+r.height/2;
    const pixel=dx=>ctx.getImageData(Math.floor((x+dx)*devicePixelRatio),Math.floor(y*devicePixelRatio),1,1).data[0];
    return {center:[-3,-1,1,3].map(pixel),rail:pixel(-15)};
  },png.toString('base64'));
  assert.ok(result.center.every(v=>v>=252)&&result.rail<225,
    'disabled thumb must fully cover the tinted rail at '+dpr+'× '+JSON.stringify(result));
  await page.locator('#sc-fp-close').click();
  await comb.click();
  assert.ok(await input.isEnabled());
  await comb.click();
  assert.ok(await input.isDisabled());
}

async function check(browser, dpr) {
  const page = await browser.newPage({
    viewport: { width: 1142, height: 840 }, deviceScaleFactor: dpr, reducedMotion: 'reduce'
  });
  try {
    await page.route(/^https?:/, route => route.abort());
    await page.goto(file + '#sec-color');
    await page.waitForSelector('html[data-page-ready]');
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: `
      .palette-card {width:194px;height:65px;background:white!important;transition:none!important}
      .palette-card:is(.active,:hover) > [data-smooth-outline] {--sc-ink:black!important;transition:none!important}
    ` });
    if(dpr===1||dpr===2)await checkDisabledThumb(page,dpr);
    const cards = page.locator('#palette-gallery .palette-card');
    const active = page.locator('#palette-gallery .palette-card.active');
    const hover = cards.nth(4);
    await hover.hover();
    for (const shift of [0.25, 0.5]) {
      await cards.evaluateAll((items, shift) => {
        for (const el of items) {
          el.style.top = '0px';
          const y = el.getBoundingClientRect().top;
          el.style.top = (Math.ceil(y)-y+shift) + 'px';
        }
      }, shift);
      for (const [card, state, width] of [[active, '选中', 1.5], [hover, '悬停', 1]]) {
        const edges = await measure(page, card, dpr);
        const detail = [state, dpr+'×', shift+'px', ...edges.map(v => v.toFixed(3))].join(' ');
        assert.ok(edges.every(value => Math.abs(value-width*dpr) < 0.25), detail);
        assert.ok(Math.max(...edges)-Math.min(...edges) < 0.2, detail);
      }
    }
    await checkCornerCoverage(page, active, dpr);
    if(dpr===1 || dpr===2)await checkRestingEdges(page,dpr);
    if (!Number.isInteger(dpr)) {
      await checkFractionalCaps(page, dpr);
      await checkFractionalEdges(page, dpr);
    }
    if([1,1.25,1.5,2].includes(dpr))await checkWrappedToolbar(page,dpr);
    await checkPanel(page, dpr);
    console.log(browser.browserType().name(), dpr+'× 描边通过');
  } finally {
    await page.close();
  }
}

// A button's inline overflow:hidden can trim the fraction of the last
// pixel column outside its snapped box. Measure both sides during a drag.
async function checkResizeEdges(browser,dpr) {
  const page=await browser.newPage({viewport:{width:384,height:100},deviceScaleFactor:dpr});
  try {
    await page.setContent('<!doctype html><style>button{position:absolute!important;top:24px;height:40px;--ct-stroke:black;background:white!important}</style>'+
      '<button class="ds-btn" data-continuous="12" data-continuous-stroke="1" style="left:6.17px;width:152.25px;overflow:hidden"></button>'+
      '<button class="ds-btn" data-continuous="capsule" data-continuous-stroke="1" style="left:182px;width:175.333px;overflow:hidden"></button>');
    await page.addStyleTag({path:path.join(__dirname,'../templates/base.css')});
    await page.addScriptTag({path:path.join(__dirname,'../src/continuous-ui.global.js')});
    await page.evaluate(()=>{
      const ui=ContinuityUI.bindContinuousUI(document);
      ui.refresh();
      // Hold only the idle timeout while the two screenshots are read.
      const timer=window.setTimeout;
      window.setTimeout=(fn,ms,...args)=>ms===100?-1:timer(fn,ms,...args);
      dispatchEvent(new Event('resize'));
      dispatchEvent(new Event('resize'));
    });
    const buttons=page.locator('button[data-sc-resize]');
    assert.equal(await buttons.count(),2);
    for(const button of await buttons.all()){
      const widths=await measure(page,button,dpr);
      assert.ok(widths.every(w=>Math.abs(w-dpr)<.08),'Fractional resize stroke at '+dpr+'×: '+widths.join(', '));
    }
  } finally {await page.close()}
}

async function run(browser, scales) {
  try {
    for (const dpr of scales) {
      if(dpr===1 || dpr===2)await checkResizeEdges(browser,dpr);
      await check(browser, dpr);
    }
  } finally {
    await browser.close();
  }
}

(async () => {
  const scales=[.75, 1, 1.1, 1.25, 1.5, 1.75, 2, 3];
  if (process.env.WEBKIT) return run(await webkit.launch(),scales);
  // In Chromium, emulating only the page DPR can resample a composited
  // outline at the host scale. Match the raster grid to the page, one at a time.
  for (const dpr of scales) {
    await run(await chromium.launch({
      channel: process.env.CHANNEL || 'chrome',
      args: ['--force-device-scale-factor='+dpr]
    }),[dpr]);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
