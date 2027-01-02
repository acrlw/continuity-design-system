// node tests/angle-drag.cjs 或 WEBKIT=1 node tests/angle-drag.cjs
// 实际按住、停留和换滑杆。记录帧间隔，不按运行机器的速度判定通过与否。
// 默认约每 17 ms 发送一次鼠标事件。BURST=1 按浏览器支持的最快速度连续发送。
// FULL_RECT=1 同时重画四个角与各自的曲率梳。
// SQUIRCLE=1 改测整角 8C、16C 的全局指数滑杆，同时打开拟合偏差面板。
// ONLY_16C=1 从新页面直接进入 16C，另测首次拖动。
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium, webkit} = require('playwright');
const file = pathToFileURL(path.join(__dirname, '../specimen.html')).href;
const squircle=!!process.env.SQUIRCLE;

async function check(page, segs) {
  const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(done)));
  const settled = () => page.waitForFunction(() => !(_globalCornerRaf || _offscreenCornerRaf ||
    _finishCorners || scFinishTimer || scDrawFrame || scDeferred), null, {timeout: 5000});
  await page.evaluate(cfg=>setPageCorner(cfg),squircle?
    {law:'squircle-4',fitMode:'pure',segs,n:2}:{segs,alpha:27,capsuleAlpha:27});
  await settled();
  const ids=squircle?['set-cn']:['set-calpha','set-capsule-alpha'];
  await page.locator('#'+ids[0]).focus();
  for (const id of ids) {
    const cap = id === 'set-capsule-alpha';
    const slider = page.locator('#' + id);
    await slider.scrollIntoViewIfNeeded();
    const r = await slider.boundingBox();
    let previous = 0;
    const move = async (f, steps = 1) => {
      const send = (x,n) => page.mouse.move(r.x+8+x*(r.width-16), r.y+r.height/2, {steps:n});
      if (process.env.BURST || steps===1) await send(f,steps);
      else for (let i=1; i<=steps; i++) {
        const start = performance.now();
        await send(previous+(f-previous)*i/steps,1);
        const wait = 17-(performance.now()-start);
        if (wait>0) await page.waitForTimeout(wait);
      }
      previous = f;
    };
    await move(squircle?0:.45);
    await page.evaluate(() => {
      const s = window.dragTest = {frames:[], indices:[], redraws:0, commits:0};
      const tick = t => {
        s.frames.push(t);
        s.indices.push(pageCornerCfg.n);
        s.raf = requestAnimationFrame(tick);
      };
      s.raf = requestAnimationFrame(tick);
    });
    await page.mouse.down();
    if(squircle)await move(.1,12);
    await move(squircle?1:.94, squircle?48:22);
    await page.evaluate(()=>{dragTest.pause=performance.now();});
    await page.waitForTimeout(230);
    await page.evaluate(()=>{dragTest.resume=performance.now();});
    await move(squircle?0:.09, squircle?48:24);
    await move(.64, 20);
    await frame();
    const data = await page.evaluate(() => {
      const {frames, indices, redraws, commits, raf, pause, resume} = window.dragTest;
      cancelAnimationFrame(raf);
      const intervals = [];
      for(let i=1;i<frames.length;i++){
        if(frames[i]>pause && frames[i-1]<resume)continue;
        intervals.push({ms:frames[i]-frames[i-1],n:indices[i-1]});
      }
      intervals.sort((a,b)=>a.ms-b.ms);
      const sorted=intervals.map(f=>f.ms);
      // 直接检查浏览器接收的 SVG 描边。CSS 序列化会自行舍入，不用它比对控制点。
      const previews = $$('.sc-active').filter(el=>el._scSig?.endsWith('|preview'));
      const errors = [];
      let outlines = 0;
      for (const el of previews) {
        const g = el._scGeometry;
        if (!el.style.clipPath.startsWith('path(') || el.style.webkitMaskBoxImage.includes('url('))
          errors.push('蒙版未切换 '+el.className);
        const d = el.querySelector(':scope > svg[data-smooth-outline] path')?.getAttribute('d');
        if (!d) continue;
        outlines++;
        if (d!==controlSurfacePath(g.w,g.h,g.d,g,g.cap,g.t)) errors.push('预览路径改变了控制点 '+el.className);
      }
      const visiblePaths = () => [...document.querySelectorAll(
        '#sc-base-layer path, #corner-svg :is(.piece-outline,.comb-envelope,.comb-teeth), #sc-kappa-svg :is([data-sc-kseg],path[fill-opacity])'
      )].map(el=>[el.getAttribute('d'),el.parentElement.getAttribute('transform')]);
      const paths = visiblePaths();
      window.dragTest.matches = () => JSON.stringify(paths)===JSON.stringify(visiblePaths());
      return {redraws, commits, errors, outlines, count:sorted.length, label:$('#set-corner-prev-title').textContent,
        paths:paths.length, cache:scPreviewPaths.size, median:sorted[Math.floor(sorted.length/2)],
        p95:sorted[Math.ceil(.95*sorted.length)-1], max:sorted.at(-1), worstN:intervals.at(-1)?.n,
        over25:sorted.filter(ms=>ms>25).length, mean:sorted.reduce((a,b)=>a+b,0)/sorted.length};
    });
    assert.equal(data.commits, 0, '未松手时触发了全局精绘');
    assert.ok(data.outlines>0, '没有取得可比对的矢量描边');
    assert.deepEqual(data.errors, []);
    assert.equal(data.label.includes('胶囊预览'), cap);
    if (cap) assert.equal(data.redraws, 0, '调整胶囊时重绘了矩形画布');
    else {
      assert.ok(data.redraws && data.paths>0, '矩形画布未跟随全局角度重画');
      if (segs===16) assert.ok(data.cache>0 && data.cache<=42, '矩形预览缓存异常');
    }
    const timing = data.count ? data.count+' 帧，平均 '+data.mean.toFixed(2)+' ms，中位数 '+data.median.toFixed(1)+' ms，P95 '+data.p95.toFixed(1)+' ms，超过 25 ms 有 '+data.over25+' 帧，最长 '+data.max.toFixed(1)+' ms'+(squircle?'（帧始 n='+data.worstN+'）':'')
      : '浏览器合并了输入，没有完整的拖动帧间隔';
    console.log(segs+'C', id, timing);
    await page.mouse.up();
    await frame();
    assert.ok(await page.evaluate(()=>dragTest.matches()), '松手后轮廓、曲率梳或曲率图与预览不一致');
    if(!cap){
      const restored=await page.evaluate(()=>{
        const pieces=$$('#corner-svg .sc-piece');
        const pickers=$$('#sc-pick-layer [data-sc-pick]');
        const outer=$('#sc-base-layer [data-sc-outline]')?.getAttribute('d');
        const {w,h,options}=scShown;
        const edge=$('#sc-base-layer > .sc-edge');
        return {
          sides:scState.view!=='rect'||!!edge&&(scState.colorMode==='mono'
            ? edge.getAttribute('d')===outer
            : options.n==null||Math.abs(edge.getTotalLength()-2*(w+h-4*smoothRectExtent(w,h,options.d)))<.01),
          hits:pieces.length>0 && pieces.length===pickers.length && pieces.every((piece,i)=>{
            const target=pickers[i];
            return piece.dataset.inspectPiece===target.dataset.scPick && typeof target.onclick==='function' &&
              target.lastElementChild.getAttribute('d')===piece.querySelector('.piece-outline').getAttribute('d') &&
              (!scState.comb || target.firstElementChild.getAttribute('d')===piece.querySelector('.comb-band').getAttribute('d'));
          }),
          svg:scState.view!=='rect'||!!outer && scSvgFile().svg.includes('d="'+outer+'"')
        };
      });
      assert.ok(restored.sides,'超椭圆矩形的四条直边绘制异常');
      assert.ok(restored.hits,'松手后分段拾取区域未恢复');
      assert.ok(restored.svg,'矩形外框与导出路径不一致');
    }
    if (!cap) await page.locator('#sec-motion').evaluate(el => el.scrollIntoView({behavior:'instant'}));
    await settled();
    const result = await page.evaluate(() => {
      const all = [...document.querySelectorAll('.sc-active')].filter(el=>el.getClientRects().length);
      const signatures = all.map(el=>el._scSig);
      const {alpha, capsuleAlpha} = pageCornerCfg;
      const stale = all.filter(el=>el._scSig?.endsWith('|preview')).length;
      refreshAllSmoothSurfaces();
      const changed = all.filter((el,i)=>el._scSig!==signatures[i]).map(el=>el.id || el.className);
      return {stale, changed, commits:dragTest.commits, angles:[alpha,capsuleAlpha],
        ns:[$('#set-cn').valueAsNumber,pageCornerCfg.n,scState.n,scShown.options.n,exportState().shape.n],
        inputs:[$('#set-calpha').valueAsNumber,$('#set-capsule-alpha').valueAsNumber],
        lab:[scState.alpha, scState.capsuleAlpha], export:exportState().capsuleAlpha};
    });
    assert.equal(result.commits, 1);
    assert.equal(result.stale, 0);
    assert.deepEqual(result.changed, [], '分帧精绘结果与完整重绘不一致');
    if(squircle){
      assert.ok(result.ns[0]>2 && result.ns.every(n=>n===result.ns[0]),'滑杆、全局值、画布与导出指数不一致');
    }else{
      assert.deepEqual(result.inputs, result.angles);
      assert.deepEqual(result.lab, result.angles);
      assert.equal(result.export, result.angles[1]);
    }
    await page.locator('#sec-corner').evaluate(el=>el.scrollIntoView({behavior:'instant'}));
    await frame();
  }
}

(async () => {
  const browser = process.env.WEBKIT ? await webkit.launch() :
    await chromium.launch({channel:process.env.CHANNEL || 'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:1512,height:982},deviceScaleFactor:2});
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    await page.route(/^https?:/, route=>route.abort());
    await page.goto(file+'#sec-corner');
    await page.waitForSelector('html[data-page-ready]');
    // 初次载入时字体和样本会改变锚点位置。确保重画成本计入两种画布的测试。
    await page.evaluate(()=>document.fonts.ready.then(()=>document.querySelector('#sec-corner').scrollIntoView({behavior:'instant'})));
    await page.waitForFunction(()=>scStudioVisible && document.querySelector('#corner-svg').getBoundingClientRect().top<innerHeight);
    // Segment picking is intentionally disabled in the initial outline view.
    await page.locator('#sc-mode [data-mode=analysis]').click();
    if (process.env.FULL_RECT) await page.locator('[data-sview="rect"]').click();
    if (squircle) await page.locator('#sc-svg-choice').click();
    await page.locator('#btn-toggle-settings').click();
    await page.locator('[data-set-goto=corners]').click();
    await page.evaluate(() => {
      const commit = window.finishCornerSurfaces, render = window.renderSmoothCorner;
      window.finishCornerSurfaces = (...args) => {
        if (window.dragTest) dragTest.commits++;
        return commit(...args);
      };
      window.renderSmoothCorner = (...args) => {
        if (window.dragTest) dragTest.redraws++;
        return render(...args);
      };
    });
    for (const segs of (process.env.ONLY_16C?[16]:squircle?[8,16]:[4,16])) await check(page, segs);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
