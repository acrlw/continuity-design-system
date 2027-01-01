// 安装 Playwright 后运行 node tests/specimen-ui.cjs，WEBKIT=1 切换浏览器。
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const file = pathToFileURL(path.join(__dirname, '../specimen.html')).href;

async function check(browser, width, height, dpr) {
  const page = await browser.newPage({
    viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: width < 600, reducedMotion: 'reduce'
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:/, route => route.abort());
  page.setDefaultTimeout(5000);
  const at = selector => page.locator(selector);
  const frame = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const click = async selector => { await at(selector).click(); await frame(); };
  const value = async selector => Number(await at(selector).inputValue());
  const set = async (selector, n) => { await at(selector).fill(String(n)); await frame(); };
  const key = async name => { await page.keyboard.press(name); await frame(); };
  try {
    await page.goto(file + '#sec-corner');
    await page.waitForSelector('html[data-page-ready]');
    await click('.sc-presets-menu summary');
    await click('[data-preset="join20"]');
    assert.equal(await value('#sc-a'), 20);
    assert.equal(await at('#sc-svg-choice').getAttribute('aria-expanded'), 'true');
    assert.equal(await page.evaluate(() => pageCornerCfg.alpha), 27, '预设只修改局部预览');
    await click('.sc-presets-menu summary');
    const outline = () => page.evaluate(() => scCurrentOutline().path);
    const initial = await outline();
    await click('#sc-optimize');
    assert.notEqual(await outline(), initial);
    assert.match(await at('#sc-optimize-hint').textContent(), /2\.18%/);
    await click('#sc-optimize');
    assert.equal(await outline(), initial);
    await click('[data-sview="capsule"]');
    await set('#sc-run', 4);
    assert.ok(Math.abs(await value('#sc-a') - 10.905) < 0.001);
    await at('#sc-a').focus();
    await key('ArrowRight');
    assert.equal(await value('#sc-a'), 11);
    assert.ok(await value('#sc-run') < 4);
    await click('#sc-cap-size [data-size="wide"]');
    await set('#sc-a', 53.5);
    await click('[data-sview="corner"]');
    assert.equal(await value('#sc-a'), 20);
    await click('[data-sview="capsule"]');
    assert.equal(await value('#sc-a'), 53.5);
    await click('#sc-cap-size [data-size="compact"]');
    assert.equal(await value('#sc-a'), 11);
    await click('#btn-apply-sc-global');
    assert.match(await at('#toast').textContent(), /胶囊 11°/);
    assert.ok(await at('#toast').evaluate(el => {
      const css = getComputedStyle(el);
      return css.clipPath.startsWith('path(') ||
        (css.webkitMaskBoxImage !== 'none' && css.webkitMaskBoxImageSlice === '0 fill');
    }), '提示条应使用单张蒙版或矢量轮廓，避免分片接缝');
    await click('#btn-toggle-settings');
    await click('[data-set-goto="corners"]');
    assert.equal(await value('#set-calpha'), 27);
    assert.equal(await value('#set-capsule-alpha'), 11);
    // 切换绘制方式时，样例、页面和复用代码一起变化，几何和独立 SVG 保持不变。
    const coverage = '#set-sw-coverage';
    const rendered = () => page.evaluate(() => {
      const el=$('#set-coverage-sample'), line=el.querySelector(':scope > [data-smooth-outline]');
      const g=el._scGeometry;
      return {
        on:$('#set-sw-coverage').getAttribute('aria-checked'),
        layers:el.querySelectorAll(':scope > [data-smooth-outline]').length,
        mask:line.hasAttribute('data-area-line')&&el.style.clipPath==='none',
        raw:line.firstElementChild?.getAttribute('d')===controlSurfacePath(g.w,g.h,g.d,g,g.cap,g.t),
        code:buildExportPayload('react').code.includes('pixelCoverage=true'),
        svg:buildExportPayload('svg').code,
        shape:scSvgFile().svg
      };
    });
    const enabled = await rendered();
    assert.ok(enabled.mask && enabled.on==='true' && enabled.layers===1 && enabled.code);
    await click(coverage);
    assert.deepEqual(await rendered(),{...enabled,mask:false,raw:true,on:'false',code:false});
    await at(coverage).press('Space'); await frame();
    assert.deepEqual(await rendered(),enabled);
    // 窄屏可见的控件数量随浏览器而变。逐个核对可见矩形，避免用固定数量推断是否漏绘。
    const lagging = await at('#set-calpha').evaluate(async slider => {
      slider.value = '20';
      slider.dispatchEvent(new Event('input', { bubbles:true }));
      await new Promise(resolve => requestAnimationFrame(resolve));
      const missing = Array.from(document.querySelectorAll('.sc-active')).filter(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom<=0 || r.top>=innerHeight || r.right<=0 || r.left>=innerWidth) return false;
        if (!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) return false;
        return !el._scGeometry?.cap && el._scGeometry?.alpha!==20;
      });
      slider.dispatchEvent(new Event('change', { bubbles:true }));
      return missing.map(el=>el.id || el.className);
    });
    assert.deepEqual(lagging, [], '可见矩形应在下一帧显示当前角度');
    await set('#set-calpha', 30);
    assert.equal(await value('#set-capsule-alpha'), 11);
    await click('#btn-set-sync-lab');
    assert.match(await at('#set-feedback').textContent(), /已同步/);
    assert.equal(await at('#toast').evaluate(el => getComputedStyle(el).visibility), 'hidden');
    assert.ok(await at('#btn-set-reset-corners').evaluate(el => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.x + box.width/2, box.y + box.height/2));
    }), '设置底部操作被遮挡');
    await click(coverage);
    await click('#btn-set-reset-corners');
    assert.equal(await at(coverage).getAttribute('aria-checked'),'true');
    assert.equal(await value('#set-capsule-alpha'), 27);
    await at('#btn-set-back').dispatchEvent('keydown', { key:'Escape', isComposing:true });
    assert.equal(await at('#settings-popover').getAttribute('data-view'), 'corners');
    await key('Escape');
    assert.equal(await at('#set-feedback').textContent(), '');
    await key('Escape');
    assert.equal(await at('#btn-toggle-settings').getAttribute('aria-expanded'), 'false');

    // 超椭圆低段数按整个 90° 计。半角预览可以切开 C2，实际 SVG 不增加接点。
    await click('[data-sview="corner"]');
    await click('#sc-svg-choice');
    await click('[data-ssegs="8"]');
    await click('#sc-law-host button');
    await click('.ds-opt:has-text("超椭圆")');
    assert.equal(await value('#sc-n'),4);
    assert.ok(await at('#sc-n').isVisible() && !await at('#sc-a').isVisible());
    assert.equal(await at('#sc-error-2').textContent(),'0.150 px');
    assert.equal(await at('#sc-error-3').textContent(),'0.009 px');
    assert.equal(await at('#sc-error-4').textContent(),'0.002 px');
    assert.equal(await at('#sc-error-8').textContent(),'0.000048 px');
    assert.equal(await at('#sc-error-16').textContent(),'0.00000099 px');
    await click('[data-ssegs="16"]');
    assert.equal((await outline()).match(/C /g).length,64);
    assert.ok(await at('#sc-error-16').evaluate(el=>el.parentElement.classList.contains('current')));
    await set('#sc-n',8);
    assert.match(await at('#sc-error-large').textContent(),/16C.*1024 px.*0\.000035 px/);
    const angle=await page.evaluate(()=>[...scSegMeta.values()][0].th1Deg);
    assert.ok(angle>0 && angle<.001,'极小的切向角被误认为跨越象限');
    await set('#sc-n',2.05);
    assert.equal(await at('#sc-error-8').textContent(),'0.0000048 px');
    assert.equal(await at('#sc-error-16').textContent(),'0.00000023 px');
    await click('[data-sview="capsule"]');
    assert.equal((await outline()).match(/C /g).length,64);
    assert.match(await at('#sc-error-large').textContent(),/16C.*1024 px.*0\.0000044 px/);
    await click('[data-sview="corner"]');
    await set('#sc-n',4);
    await click('[data-ssegs="4"]');
    assert.equal(await at('#sc-topology').textContent(),'4C');
    assert.equal((await outline()).match(/C /g).length,16);
    assert.equal(await at('#sc-kappa-svg [data-sc-kseg]').count(),4);
    assert.ok(await at('#sc-error-4').evaluate(el=>el.parentElement.classList.contains('current')));
    assert.ok(!await at('#sc-error-active').isVisible());
    for(const [n,expected] of [[2.05,'0.023'],[2.10,'0.048'],[2.15,'0.081'],[8,'0.083']]){
      await set('#sc-n',n);
      assert.equal(await at('#sc-error-large').textContent(),'每角 4C 在 d = 1024 px 时约 '+expected+' px');
      assert.equal((await outline()).match(/C /g).length,16);
    }
    await set('#sc-n',4);
    await click('[data-ssegs="2"]');
    assert.equal(await at('#sc-topology').textContent(),'2C');
    assert.equal((await outline()).match(/C /g).length,8);
    const two=await outline();
    assert.equal(await at('#sc-n').getAttribute('min'),'2');
    await set('#sc-n',2.1);
    assert.equal(await at('#sc-topology').textContent(),'3C');
    assert.equal((await outline()).match(/C /g).length,12);
    assert.match(await at('#sc-optimize-hint').textContent(),/自动用 3C/);
    assert.equal(await at('#sc-error-2').textContent(),'需用 3C');
    await click('[data-sview="ramp"]');
    await set('#sc-n',2);
    assert.equal(await at('#sc-topology').textContent(),'1A');
    assert.equal(await at('#sc-error-active').textContent(),'1A　0 px');
    assert.ok(!await at('#sc-error-16').isVisible());
    assert.ok(await at('[data-ssegs="2"]').isDisabled());
    assert.equal(await at('#corner-svg .piece-outline').count(),1);
    assert.match(await at('#corner-caliper-badge').textContent(),/恒定曲率/);
    for(const [view,r,total] of [['rect',54,4],['capsule',32,2],['corner',54,4]]){
      await click('[data-sview="'+view+'"]');
      assert.equal((await outline()).split('A '+r+','+r+' ').length-1,total);
      assert.equal(await at('#sc-kappa-svg [data-sc-kseg]').count(),1);
      assert.match(await at('#corner-svg [data-sc-inset]').getAttribute('d'),/A /);
    }
    await at('#sc-n').focus();
    await key('ArrowRight');
    assert.equal(await value('#sc-n'),2.05);
    assert.ok(await at('#sc-error-16').isVisible());
    assert.equal(await at('#sc-topology').textContent(),'3C');
    assert.equal(await at('[data-ssegs="2"]').getAttribute('aria-pressed'),'true');
    await set('#sc-n',2.25);
    assert.equal(await at('#sc-topology').textContent(),'2C');
    assert.equal((await outline()).match(/C /g).length,8);
    await set('#sc-n',2.5);
    assert.notEqual(await outline(),two);
    await at('#sc-n').focus();
    await key('ArrowRight');
    assert.equal(await value('#sc-n'),2.55);
    await click('[data-ssegs="3"]');
    assert.equal(await value('#sc-n'),2.55);
    const smallN=await outline();
    await set('#sc-n',8);
    assert.notEqual(await outline(),smallN);
    assert.equal(await at('#sc-error-2').textContent(),'0.374 px');
    assert.match(await at('#sc-error-large').textContent(),/3C.*1024 px.*0.210 px/);
    assert.match(await at('#sc-inset-note').textContent(),/16 px.*9.86 px.*9 px/);
    assert.equal(await value('#sc-t'),9);
    const upper=async()=> (await at('#corner-svg [data-sc-inset]').getAttribute('d')).split(' L ');
    const singleAngle=(await upper())[1];
    assert.match(singleAngle,/C /);
    await click('[data-sview="rect"]');
    assert.equal((await upper())[0].slice(2),singleAngle);
    await click('[data-sview="corner"]');
    await click('[data-nest="scaled"]');
    assert.equal(await value('#sc-t'),16);
    assert.match(await at('#sc-inset-note').textContent(),/直角/);
    assert.match(await at('#sc-radial-note').textContent(),/20.75 px/);
    await click('[data-nest="offset"]');
    await set('#sc-n',4);
    assert.equal(await value('#sc-t'),16);
    assert.ok(!await at('#sc-inset-note').isVisible());
    await set('#sc-n',5.75);
    const squircle=await outline();
    assert.equal(squircle.match(/C /g).length,12);
    assert.equal(await at('#sc-topology').textContent(),'3C');
    assert.equal(await at('#sc-kappa-svg [data-sc-kseg]').count(),3);
    assert.match(await at('#sc-strip-groups').textContent(),/缓入C1中段C2缓出C3/);
    for (const [view,n,topology] of [['ramp',2,'3C'],['capsule',12,'6C'],['rect',12,'3C']]) {
      await click('[data-sview="'+view+'"]');
      assert.equal(await at('#corner-svg .piece-outline').count(),n);
      assert.equal(await at('#sc-topology').textContent(),topology);
      assert.equal(await page.evaluate(()=>scSvgFile().svg.match(/C /g).length),12);
      assert.equal(await value('#sc-n'),5.75);
      if(view==='capsule'){
        const original=await outline();
        await set('#sc-n',3.15);
        assert.notEqual(await outline(),original);
        await set('#sc-n',5.75);
        assert.equal(await outline(),original);
      }
      if(view!=='capsule')assert.equal(await outline(),squircle);
    }
    await click('#btn-apply-sc-global');
    const exported=await page.evaluate(()=>({
      count:JSON.parse(buildExportPayload('dtcg').code).shape.segmentsPerCorner.$value,
      n:JSON.parse(buildExportPayload('dtcg').code).shape.exponent.$value,
      react:buildExportPayload('react').code.includes('"n":5.75'),
      css:buildExportPayload('css').code.includes('clip-path: path("'+scCurrentOutline().path+'")'),
      tokens:exportTheme(exportState(),false).includes('--corner-cubic-count: 3;'),
      cmds:new DOMParser().parseFromString(buildExportPayload('svg').code,'image/svg+xml')
        .querySelector('svg > path').getAttribute('d').match(/C /g).length
    }));
    assert.deepEqual(exported,{count:3,n:5.75,react:true,css:true,tokens:true,cmds:12});
    await click('#btn-toggle-settings');
    await click('[data-set-goto="corners"]');
    assert.equal(await value('#set-cn'),5.75);
    await set('#set-cn',2);
    await page.waitForFunction(()=>!(_globalCornerRaf||_finishCorners||_offscreenCornerRaf||scDrawFrame));
    assert.equal(await value('#sc-n'),2);
    assert.ok(await at('[data-gcsegs="2"]').isDisabled());
    assert.equal(await page.evaluate(()=>JSON.parse(buildExportPayload('dtcg').code).shape.segmentsPerCorner.$value),0);
    assert.equal((await outline()).match(/A /g).length,4);
    await set('#set-cn',3.25);
    await page.waitForFunction(()=>!(_globalCornerRaf||_finishCorners||_offscreenCornerRaf||scDrawFrame));
    assert.equal(await value('#sc-n'),3.25);
    assert.ok(await at('[data-gcsegs="2"]').isEnabled());
    assert.notEqual(await outline(),squircle);
    assert.ok(await page.evaluate(()=>$$('.sc-active').every(el=>
      !el._scSig?.endsWith('|preview') && (el._scGeometry?.law!=='squircle-4' ||
        !el.getClientRects().length || el._scGeometry.n===3.25))));
    await set('#set-cn',5.75);
    assert.equal(await outline(),squircle);
    await key('Escape');
    await key('Escape');
    await click('#sc-law-host button');
    await click('.ds-opt:has-text("√3/2")');
    assert.equal(await at('#sc-topology').textContent(),'8C+1A+8C');
    assert.equal(await at('[data-ssegs="3"]').isVisible(),false);
    assert.ok(!await at('#sc-n').isVisible() && await at('#sc-a').isVisible());
    await click('#btn-toggle-settings');
    await click('[data-set-goto="corners"]');
    await click('[data-gcsegs="2"]');
    assert.equal(await at('#sc-topology').textContent(),'8C+1A+8C');
    await click('#btn-set-sync-lab');
    assert.equal(await at('#sc-topology').textContent(),'2C');
    await click('[data-gcfit="arc"]');
    assert.equal(await at('[data-gcsegs="2"]').isVisible(),false);
    assert.equal(await at('#sc-topology').textContent(),'8C');
    await click('[data-gcfit="pure"]');
    await click('[data-gcsegs="3"]');
    assert.equal(await outline(),squircle);
    await click('#btn-set-reset-corners');
    assert.equal(await at('#set-cn').isVisible(),false);
    assert.deepEqual(await page.evaluate(()=>[pageCornerCfg.n,scState.n]),[4,4]);
    await key('Escape');
    await key('Escape');

    // 命令面板接管焦点时，背景的撤销操作应暂时不可交互。关闭后仍可撤销。
    await click('#btn-rec-archive');
    await click('#btn-toggle-settings');
    assert.equal(await at('#toast .toast-undo-btn').isVisible(), false);
    await key('Escape');
    assert.equal(await at('#toast .toast-undo-btn').isVisible(), true);
    await key('Control+k');
    assert.equal(await at('#toast .toast-undo-btn').isVisible(), false);
    await at('#cmd-input').fill('CSS');
    assert.equal(await at('.cmd-item').count(), 1);
    await at('#cmd-input').fill('圆角　 胶囊 接入角');
    assert.equal(await at('.cmd-item').count(), 1);
    await key('Escape');
    await click('#toast .toast-undo-btn');
    assert.equal(await at('#rec-archive-row.archived').count(), 0);
    await key('Control+k');
    await at('#cmd-input').fill('样式 导出');
    await key('Enter');
    assert.equal(new URL(page.url()).hash, '#sec-export');
    assert.equal(await page.evaluate(() => document.activeElement.closest('.section')?.id), 'sec-export');
    // Exercise both ways of changing the screen geometry. The independent
    // SVG lab keeps its current path, including after restoring cubic mode.
    const pathBefore=await outline();
    const chooseTarget=async(host,text)=>{
      await click(host+' button');
      assert.ok(await at('#ds-select-portal').evaluate(el=>{
        const outline=el.querySelector(':scope > [data-sc-grid],:scope > svg[data-smooth-outline]');
        const frame=el.closest('.popup-origin');
        const box=el.getBoundingClientRect();
        const placed=frame && ['left','top'].every(axis=>{
          const value=parseFloat(frame.style[axis])*devicePixelRatio;
          return Math.abs(value-Math.round(value))<.01 && Math.abs(box[axis]*devicePixelRatio-value)<.05;
        });
        return placed && (!outline||getComputedStyle(el).overflow==='visible') &&
          getComputedStyle(el.querySelector('.ds-menu-scroll')).overflowY==='auto';
      }),'align the menu as one frame and preserve inner scrolling');
      await at('#ds-select-scroll [role="option"]').filter({hasText:text}).first().click();
      await frame();
    };
    await at('#surface-proof').evaluate(node=>node.scrollIntoView({block:'center'}));
    await at('#proof-aligned .proof-box').first().waitFor();
    assert.equal(await value('#proof-phase'),0);
    assert.equal(await at('#proof-batch canvas').count(),0,'The alignment comparison needs no GPU layer');
    await click('[data-proof-shift="0.5"]');
    assert.equal(await at('#proof-before').textContent(),'0.50 设备像素');
    assert.equal(await at('#proof-after').textContent(),'1.00 设备像素');
    const sameGeometry=await page.evaluate(()=>{
      const get=id=>[...document.querySelectorAll(id+' .proof-box')];
      const before=get('#proof-dom'),after=get('#proof-aligned');
      const delta=el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).e*devicePixelRatio;
      return before.length===after.length && before.length>=2 &&
        Math.abs(delta(document.getElementById('proof-aligned'))-1)<.001 &&
        before.every((box,i)=>{
          const twin=after[i];
          if(Math.abs(delta(box)-.5)>.001 || box.style.webkitMaskBoxImage!==twin.style.webkitMaskBoxImage ||
             box.style.clipPath!==twin.style.clipPath || box.innerHTML!==twin.innerHTML)return false;
          return [box,twin].every(el=>{
            const outer=el.getBoundingClientRect(),inner=el.querySelector('.proof-interior').getBoundingClientRect();
            return ['left','right','top','bottom'].every(k=>Math.abs(Math.abs(inner[k]-outer[k])-5)<.01);
          });
        });
    });
    assert.ok(sameGeometry,'Snapping may only translate the identical 1 px stroke and 4 px gap');
    await click('[data-proof-shift="0"]');
    assert.equal(await value('#proof-phase'),0);
    await click('[data-proof-mode="render"]');
    await at('#proof-batch canvas').waitFor();
    // A saved presentation preference must not leave the sample showing a
    // different kind of cap or mask than the one just applied to the page.
    await page.evaluate(()=>setPageCorner({smoothCapsule:false,pixelCoverage:false,nest:'scaled'},{fromLab:true}));
    await frame();
    await chooseTarget('#proof-target-host','G³ 三次多项式');
    await chooseTarget('#proof-method','两段七次');
    await set('#proof-phase',.5);
    const translated=()=>at('#proof-batch').evaluate(el=>
      new DOMMatrixReadOnly(getComputedStyle(el).transform==='none'?'':getComputedStyle(el).transform).e*devicePixelRatio);
    assert.ok(Math.abs(await translated()-.5)<.001);
    await click('#proof-translate');
    assert.equal(await translated(),0);
    await click('#proof-translate');
    assert.ok(Math.abs(await translated()-.5)<.001);
    await click('#proof-apply');
    await page.waitForFunction(()=>!(_globalCornerRaf||_finishCorners||_offscreenCornerRaf||scDrawFrame));
    await click('#proof-check summary');
    await page.waitForFunction(()=>document.getElementById('proof-matched').textContent.includes('/'));
    assert.deepEqual(await page.evaluate(()=>[pageCornerCfg.smoothCapsule,pageCornerCfg.pixelCoverage,
      pageCornerCfg.nest]),[true,true,'offset']);
    assert.match(await at('#proof-active').textContent(),/G³.*两段七次/);
    assert.match(await at('#proof-matched').textContent(),/^(\d+) \/ \1 个控件/);
    assert.equal(await at('#proof-exceptions').textContent(),'');
    assert.ok(await at('#proof-check').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    const fitted=await page.evaluate(()=>{
      const cfg=exportState();
      const visible=Array.from(document.querySelectorAll('.sc-active')).filter(e=>
        e.offsetWidth && e.offsetHeight && e.checkVisibility());
      const active=visible.filter(e=>e._scGeometry?.law==='poly-g3');
      const missed=visible.filter(e=>{
        const g=e._scGeometry;
        return !(g?.law==='circle' && g.w===g.h) && (g?.degree!==7 || g.law!=='poly-g3');
      }).map(e=>[e.id||e.className,e.offsetWidth,e.offsetHeight,e._scGeometry?.law]);
      // The overview draws the selection and the surrounding shade in one SVG.
      const flame=document.getElementById('flame-window');
      const g=flame._scGeometry;
      const ring=flame.querySelector('.flame-edge')?.getAttribute('d');
      const matches=!visible.includes(flame)||!!ring&&ring===surfacePolygon(g,0)+surfacePolygon(g,2)
        && ring!==surfacePolygon({...g,degree:3},0)+surfacePolygon({...g,degree:3},2)
        && !/NaN|Infinity/.test(ring);
      const wrapped=document.getElementById('demo-adaptive-bar');
      return {law:cfg.shape.law,degree:cfg.shape.degree,svg:buildExportPayload('svg').code,
        high:active.filter(e=>e.dataset.scDegree==='7').length,
        total:active.length,missed,matches,
        profile:wrapped.hasAttribute('data-sc-wrapped')?wrapped._scGeometry?.quarter?.profile?.degree:7,
        valid:active.every(e=>e.id==='flame-window'||e.style.clipPath?.startsWith('path(')||
          (e.style.webkitMaskBoxImageSource||e.style.webkitMaskBoxImage||'').includes('url('))};
    });
    assert.equal(fitted.law,'poly-g3');
    assert.equal(fitted.degree,7);
    assert.equal(fitted.profile,7);
    assert.deepEqual(fitted.missed,[]);
    assert.ok(fitted.matches);
    assert.ok(fitted.high>400 && fitted.high===fitted.total,JSON.stringify(fitted));
    assert.ok(fitted.valid,JSON.stringify(fitted));
    assert.ok(!fitted.svg.includes('两段七次'));
    assert.equal(fitted.svg,await page.evaluate(()=>scSvgFile().svg));
    assert.equal(await outline(),pathBefore);
    await click('#combo-input');
    await at('#combo-drop.open').waitFor();
    assert.ok(await at('#combo-drop').evaluate(el=>{
      const face=el.querySelector(':scope > [data-sc-grid],:scope > svg[data-smooth-outline]');
      return el._scGeometry?.degree===7 && (!face||getComputedStyle(el).overflow==='visible') &&
        getComputedStyle(el.querySelector('.combo-drop-scroll')).overflowY==='auto';
    }),'the search dropdown keeps its stroke extension and inner scroll area');
    await key('Escape');
    const alignedCaps=()=>page.evaluate(()=>['.sc-float-bar','#demo-toolbar-width-seg'].every(selector=>{
      const bar=document.querySelector(selector),box=bar._scGeometry;
      const items=Array.from(bar.querySelectorAll('button')).filter(el=>el.getClientRects().length);
      return items.length>0 && box?.degree===7 && [items[0],items.at(-1)].every(item=>{
        const g=item.querySelector('.ds-tool-face')._scGeometry;
        return g?.degree===box.degree && g.alpha===box.alpha && g.t===box.gap;
      });
    }));
    assert.ok(await alignedCaps(),'toolbar endpoints must share the outer profile');
    if(width===1440){
      for(const w of [430,320,width]){
        await page.setViewportSize({width:w,height});
        await frame();
        await page.waitForFunction(()=>!(_globalCornerRaf||_finishCorners||_offscreenCornerRaf||scDrawFrame));
        assert.ok(await alignedCaps(),'toolbar endpoints at '+w);
      }
    }
    await click('#proof-check summary');
    await click('#btn-toggle-settings');
    await click('[data-set-goto="corners"]');
    await chooseTarget('#set-degree','两段六次');
    await chooseTarget('#set-high-host',/G⁴.*12°/);
    assert.deepEqual(await page.evaluate(()=>[pageCornerCfg.degree,pageCornerCfg.law,pageCornerCfg.alpha]),[6,'poly-g4',12]);
    await chooseTarget('#set-degree','自定义');
    await page.waitForFunction(()=>!(_globalCornerRaf||_finishCorners||_offscreenCornerRaf||scDrawFrame));
    assert.equal(await page.evaluate(()=>pageCornerCfg.degree),3);
    assert.equal(await outline(),pathBefore);
    await key('Escape');
    await key('Escape');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log(browser.browserType().name(), width, height, dpr, '通过');
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = process.env.WEBKIT ? await webkit.launch() :
    await chromium.launch({ channel: process.env.CHANNEL || 'chrome' });
  try {
    await check(browser, 1440, 960, 2);
    await check(browser, 900, 760, 1);
    await check(browser, 320, 610, 1.25);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
