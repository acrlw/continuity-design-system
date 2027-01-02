// Exercise the published file offline, including any locally registered profiles.
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');

async function check(page) {
  const { SMOOTH_LAWS, buildSmoothRectPath, buildSmoothCapsulePath, resolveHighOrderCapsule } = await import('../src/smooth-corner.js');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.route(/^https?:/, route => route.abort());
  // The copy button must work without touching the developer's clipboard.
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { async writeText(text) { window.copiedShape = JSON.parse(text); } }
  }));
  await page.goto(pathToFileURL(join(__dirname, '../specimen.html')).href + '#sec-corner');
  await page.waitForSelector('html[data-page-ready]');
  const { ids, modes } = await page.evaluate(() => ({
    ids: Object.keys(SMOOTH_LAWS), modes: CORNER_MODES.map(({ value, label }) => ({ value, label }))
  }));
  assert.deepEqual(ids.sort(), Object.keys(SMOOTH_LAWS).sort(), '页面与几何模块注册表不同');
  assert.deepEqual(modes.map(m => m.value).sort(), ids, '菜单有重复或遗漏的曲线');
  assert.equal(await page.locator('#open-corners').textContent(), '全局圆角 · ' + ids.length + ' 种');
  const click = selector => page.locator(selector).click();
  const globalModel=async name=>{
    await click('#set-degree button');
    await page.locator('#ds-select-scroll [role="option"]').filter({hasText:name}).click();
  };
  async function choose(menu, law) {
    await click('#' + menu + '-host button');
    const rows = page.locator('#ds-select-scroll [role="option"]');
    assert.deepEqual(await rows.allTextContents(), modes.map(m => m.label), menu);
    const index = modes.findIndex(m => m.value === law);
    assert.ok(index >= 0, law);
    await rows.nth(index).click();
    assert.equal(await page.evaluate(id => SELECT_INSTANCES.get(id).getValue(), menu), law);
  }
  async function settings() {
    await click('#btn-toggle-settings');
    await click('[data-set-goto="corners"]');
  }
  const current = () => page.evaluate(() => [scState.law, pageCornerCfg.law]);
  const display = () => page.evaluate(() => {
    const {law,degree,alpha,capsuleAlpha}=pageCornerCfg;
    return [law,degree,alpha,capsuleAlpha,document.documentElement.dataset.corner,
      SELECT_INSTANCES.get('set-model').getValue().split('x').at(-1),
      SELECT_INSTANCES.get('set-high-law').getValue()];
  });
  const baseline=['poly-g3',7,27,27,'poly-g3','7','poly-g3@27'];
  assert.deepEqual(await display(),baseline);
  // The studio used to show the cubic export even when the site rendered
  // high-order masks. Verify the actual control nets and their chart colours.
  const model = () => page.evaluate(() => {
    const {degree,options,screen,w,h,end}=scCurrentOutline();
    const stage=document.querySelector('#corner-svg');
    const pieces=[...scSegMeta.values()];
    return {degree,w,h,alpha:options.alpha,source:stage.dataset.fitSource,
      controls:pieces.map(p=>p.ctrl?.length??0), run:end&&w-2*end.Dcap,
      colours:new Set(pieces.map(p=>p.color)).size,
      chart:stage.closest('.corner-studio').querySelectorAll('#sc-kappa-svg [data-sc-kseg]').length,
      sourceCheck:screen?.source,svg:scSvgFile().svg};
  });
  const checkAngle=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' ≠ '+expected);
  const set=async (id,n)=>{await page.locator(id).fill(String(n));await page.evaluate(()=>scCurrentOutline().degree);};
  const icon=await model();
  assert.deepEqual([icon.w,icon.h,icon.alpha],[1024,1024,27]);
  assert.deepEqual(icon.controls,Array(4).fill([8,8,0,8,8]).flat());
  assert.ok(icon.svg.includes('d="'+buildSmoothRectPath(1024,1024,{d:373,alpha:27})+'"'));
  // The clean initial view deliberately suppresses control nets.
  await click('#sc-mode [data-mode="analysis"]');
  await click('[data-sview="corner"]');
  assert.deepEqual((await model()).controls,[8,8,0,8,8]);
  await click('[data-sview="capsule"]');
  await click('#sc-toggle-segments');
  const start=await model();
  assert.deepEqual([start.w,start.h,start.degree,start.source,start.sourceCheck],[80,64,7,'hermite','hermite']);
  assert.deepEqual(start.controls,[8,8,0,8,8,8,8,0,8,8]);
  assert.equal(start.colours,5);
  assert.equal(start.chart,5);
  checkAngle(start.alpha,resolveHighOrderCapsule(80,64).alpha);
  checkAngle(start.run,0);
  await click('#sc-cap-rule summary');
  await page.locator('#sc-cap-widths figure[data-current]').waitFor();
  assert.equal(await page.locator('#sc-cap-widths svg').count(),3);
  assert.match(await page.locator('#sc-cap-widths').textContent(),/直边可留 2\.94 px.*两端恰好相接.*还差 12\.02 px/s);
  await click('#sc-cap-rule summary');
  await click('#sc-pieces-toggle');
  assert.match(await page.locator('#sc-fit-explain').textContent(),/曲率变化率/);
  assert.doesNotMatch(await page.locator('#sc-strip-groups').textContent(),/C[0-9]/);
  await click('#sc-strip-groups [data-piece-id="cap-tr-0"]');
  assert.equal(await page.locator('#sc-hover-layer path').count(),3);
  await click('#sc-strip-groups [data-piece-id="cap-tr-0"]');
  await click('#sc-pieces-toggle');
  await click('#sc-use-12');
  const at12=await model();
  assert.equal(at12.source,'preset');
  checkAngle(at12.run,resolveHighOrderCapsule(80,64,{alpha:12}).straight);
  await click('#sc-use-limit');
  checkAngle((await model()).alpha,start.alpha);
  await click('#sc-angle-reset');
  for(const w of [65,74,92,93,128,80]){
    await set('#sc-width',w);
    const shape=await model();
    assert.equal(shape.degree,7);
    checkAngle(shape.alpha,resolveHighOrderCapsule(w,64).alpha);
    assert.equal(shape.source,w>=93?'preset':'hermite');
  }
  await set('#sc-run',4);
  const four=await model();
  checkAngle(four.alpha,resolveHighOrderCapsule(80,64,{straight:4}).alpha);
  checkAngle(four.run,4);
  assert.match(await page.locator('#sc-cap-solution').textContent(),/保留 4 px · 上限 10\.99995°/);
  await click('#sc-models-toggle');
  assert.equal(await page.locator('#sc-fit-matrix button:enabled').count(),12);
  for(const [n,d] of [[3,4],[2,5],[3,5],[1,6],[3,7]]){
    await click('[data-model="'+n+'x'+d+'"]');
    const shape=await model();
    checkAngle(shape.alpha,four.alpha);
    assert.deepEqual(shape.controls,Array(2).fill([...Array(n).fill(d+1),0,...Array(n).fill(d+1)]).flat());
    assert.equal(shape.svg,four.svg);
  }
  await click('[data-model="2x6"]');
  await click('#sc-svg-choice');
  assert.ok(await page.locator('#sc-fit-grid').isHidden());
  await click('#sc-models-toggle');
  assert.equal(await page.locator('#sc-fit-grid .active').getAttribute('data-model'),'2x6');
  await click('#sc-models-toggle');
  const sixth=await model();
  assert.deepEqual(sixth.controls,[7,7,0,7,7,7,7,0,7,7]);
  assert.equal(sixth.svg,four.svg);
  await click('#btn-apply-sc-global');
  assert.deepEqual((await display()).slice(0,4),['poly-g3',6,27,four.alpha]);
  await settings();
  assert.match(await page.locator('#set-high-host button').textContent(),/自定角度/);
  await click('#btn-set-reset-corners');
  await click('#btn-close-settings');
  assert.deepEqual(await display(),baseline);
  await click('[data-sdegree="3"]');
  assert.ok(await page.locator('#sc-fit-grid').isHidden());
  assert.ok(await page.locator('#sc-fit-panel').isVisible());
  for(const segs of [16,8,4]){
    await click('[data-ssegs="'+segs+'"]');
    const svg=await model();
    checkAngle(svg.alpha,start.alpha);
    assert.equal(svg.controls.length,4*segs+2);
    assert.equal(svg.svg.match(/d="([^"]+)"/)[1],buildSmoothCapsulePath(80,64,{segs,alpha:start.alpha}));
  }
  await click('#sc-models-toggle');
  assert.ok(await page.locator('#sc-fit-panel').isHidden());
  assert.equal(await page.locator('#sc-fit-grid .active').getAttribute('data-model'),'2x7');
  await click('[data-model="2x7"]');
  await click('#sc-models-toggle');
  await click('#btn-apply-sc-global');
  assert.deepEqual(await display(),baseline,'automatic clamping must stay local to the capsule');
  await click('[data-sview="corner"]');
  await click('#sc-toggle-segments');
  await settings();
  await click('#btn-set-reset-corners');
  await click('#btn-close-settings');
  assert.equal(await page.locator('#proof-apply').getAttribute('aria-disabled'),'true');
  await click('#proof-check summary');
  await page.waitForFunction(()=>document.querySelector('#proof-matched').textContent.includes('/'));
  assert.match(await page.locator('#proof-matched').textContent(),/^([1-9]\d*) \/ \1 个控件/);
  await click('#proof-check summary');
  await click('[data-efmt="svg"]');
  for(const segs of [4,8,16]){
    await click('[data-svg-segs="'+segs+'"]');
    const code=await page.locator('#export-code-pre').textContent();
    const path=code.match(/<path d="([^"]+)"/)?.[1];
    assert.equal(path.match(/C/g).length,segs*8);
    assert.equal(path.match(/A/g).length,4);
    const d=await page.evaluate(()=>scState.d);
    assert.equal(path,buildSmoothRectPath(1024,1024,{law:'poly-g3',alpha:27,segs,d}));
    assert.deepEqual(await display(),baseline);
    assert.equal(await page.evaluate(()=>scState.segs),segs);
    assert.equal(await page.evaluate(()=>pageCornerCfg.segs),4);
    assert.equal(code,await page.evaluate(()=>scSvgFile().svg));
  }
  await click('[data-efmt="react"]');
  assert.match(await page.locator('#export-code-pre').textContent(),/"degree":7/);
  assert.ok(await page.locator('#export-svg-settings').isHidden());
  await click('[data-efmt="svg"]');
  assert.deepEqual(await current(), ['poly-g3', 'poly-g3']);
  await click('[data-svg-segs="8"]');
  await click('#btn-apply-sc-global');
  assert.deepEqual(await display(),baseline);
  assert.equal(await page.evaluate(()=>exportState().shape.segs),8);
  await settings();
  await globalModel('两段六次');
  await click('#btn-set-reset-corners');
  assert.deepEqual(await display(),baseline);
  assert.deepEqual(await page.evaluate(()=>[scState.segs,pageCornerCfg.segs]),[4,4]);
  await click('#btn-close-settings');
  await choose('sc-law', 'exp-default');
  assert.deepEqual(await current(), ['exp-default', 'poly-g3']);
  await settings();
  await globalModel('自定义');
  await choose('set-corner', 'exp-soft');
  assert.deepEqual(await current(), ['exp-soft', 'exp-soft']);

  async function drag(prefix, curve) {
    const values = { ...curve.defaults };
    assert.equal(await page.locator('input[id^="' + prefix + '-param-"]:visible').count(),
      Object.keys(curve.parameters).length, curve.id);
    for (const [name, { min, max, step }] of Object.entries(curve.parameters)) {
      const id = '#' + prefix + '-param-' + name;
      const slider = page.locator(id);
      assert.ok(await page.locator(id + '-row').isVisible(), id);
      assert.deepEqual(await slider.evaluate(s => [+s.min, +s.max, +s.step, s.valueAsNumber]),
        [min, max, step, values[name]], id);
      await slider.evaluate(s => s.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const box = await slider.boundingBox();
      const y = box.y + box.height / 2;
      const toLeft = values[name] === max;
      await page.mouse.move(box.x + box.width / 2, y);
      await page.mouse.down();
      await page.mouse.move(box.x + (toLeft ? 1 : box.width - 1), y, { steps: 4 });
      values[name] = toLeft ? min : max;
      // 参数要在拖动中生效，不能等到松手才刷新。
      const actual = await page.evaluate(local => (local ? scState : pageCornerCfg).params, prefix === 'sc');
      await page.mouse.up();
      assert.deepEqual(actual, values, id);
    }
    return values;
  }

  const custom = ids.filter(id => SMOOTH_LAWS[id].custom);
  for (const law of custom) {
    const curve = SMOOTH_LAWS[law];
    assert.equal(modes.find(m => m.value === law).label, curve.label);
    if (await page.locator('#set-tuning').isHidden()) await globalModel('自定义');
    await choose('set-corner', law);
    assert.equal(await page.locator('#set-calpha-row').isVisible(), curve.kind === 'ramp');
    const values = await drag('set', curve);
    assert.deepEqual(await page.evaluate(() => scState.params), values);
    await click('#btn-close-settings');
    await choose('sc-law', 'exp-default');
    assert.deepEqual(await current(), ['exp-default', law]);
    await settings();
    await click('#btn-set-sync-lab');
    assert.deepEqual(await current(), [law, law]);
    assert.deepEqual(await page.evaluate(() => scState.params), values);

    await click('#btn-set-reset-corners');
    await click('#btn-close-settings');
    await choose('sc-law', law);
    assert.equal(await page.locator('#sc-a-row').isVisible(), curve.kind === 'ramp');
    const params = await drag('sc', curve);
    assert.deepEqual(await current(), [law, 'poly-g3']);
    await click('#btn-copy-sc-json');
    const shape = await page.evaluate(() => window.copiedShape);
    assert.equal(shape.law, law);
    assert.deepEqual(shape.params, params);
    assert.equal(await page.evaluate(() => scCurrentOutline().path),
      buildSmoothRectPath(shape.width, shape.height, shape), law);
    await click('#btn-apply-sc-global');
    const exported = await page.evaluate(() => ({
      shape: exportState().shape, svg: buildExportPayload('svg').code
    }));
    assert.equal(exported.shape.law, law);
    assert.deepEqual(exported.shape.params, params);
    assert.ok(exported.svg.includes('d="' + buildSmoothRectPath(shape.width, shape.height, shape) + '"'), law);
    await settings();
    for (const [name, value] of Object.entries(params)) {
      assert.equal(Number(await page.locator('#set-param-' + name).inputValue()), value);
    }
    await click('#btn-set-reset-corners');
    assert.equal(await page.locator('input[id^="set-param-"]:visible, input[id^="sc-param-"]:visible').count(), 0);
    assert.equal(await page.evaluate(() => exportState().shape.params), undefined);
  }
  const preview = pathToFileURL(join(__dirname, '../specimen.html')).href;
  for(const [target,requested,expected,degree] of [
    ['poly-g3@27',7,'poly-g3',7],['exp-default@27',6,'exp-default',6],['unknown@27',6,'poly-g3',7]
  ]){
    await page.goto(preview+'?profile='+target+'&degree='+requested+'#surface-proof');
    await page.waitForSelector('html[data-page-ready]');
    const valid=requested===degree;
    if(valid){
      await page.waitForFunction(()=>document.querySelector('#proof-matched').textContent.includes('/'));
      assert.match(await page.locator('#proof-matched').textContent(),/^(\d+) \/ \1 个控件/);
      await page.locator('#proof-copy').click();
      assert.deepEqual(await page.evaluate(()=>[copiedShape.law,copiedShape.degree]),[expected,degree]);
    }
    const state=await page.evaluate(()=>[
      pageCornerCfg.law,pageCornerCfg.degree,
      SELECT_INSTANCES.get('proof-model').getValue().split('x').at(-1),
      document.querySelector('#proof-check').open
    ]);
    assert.deepEqual(state,[expected,degree,String(degree),valid]);
  }
  // A deep link should select the same *piece count* in the studio, DOM,
  // batch renderer, exported settings and the wrapped toolbar's two masks.
  await page.goto(preview+'?profile=poly-g3@27&degree=4&pieces=3#proof-inspection');
  await page.waitForSelector('html[data-page-ready]');
  await click('#proof-zoom button[data-ratio="1.25"]');
  await page.waitForFunction(()=>document.querySelector('#proof-inspection').dataset.sample==='3x4@1.25');
  const areas=await page.locator('#proof-measures strong').allTextContents();
  assert.equal(areas.length,3);
  for(const area of areas)assert.ok(Math.abs(parseFloat(area)-100)<.5,area);
  assert.equal(await page.locator('#proof-boundary path[d^="M"]').count(),3);
  assert.deepEqual(await page.evaluate(()=>{
    const tag=document.querySelector('#demo-adaptive-bar');
    return [scCurrentOutline().degree,scCurrentOutline().screen.shape.pieces,
      SELECT_INSTANCES.get('proof-model').getValue(),SELECT_INSTANCES.get('set-model').getValue(),
      tag.dataset.scDegree,tag.dataset.scPieces,exportSettings(exportState()).shape.displayPiecesPerRamp.$value];
  }),[4,3,'3x4','3x4','4','3',3]);
  await click('#proof-check summary');
  await page.waitForFunction(()=>document.querySelector('#proof-matched').textContent.includes('/'));
  assert.match(await page.locator('#proof-matched').textContent(),/^(\d+) \/ \1 个控件/);
  assert.deepEqual(errors, []);
  console.log('圆角菜单通过，注册 ' + ids.length + ' 条曲线，校验 ' + custom.length + ' 条自定义曲线。');
}

(async () => {
  const browser = process.env.WEBKIT ? await webkit.launch() :
    await chromium.launch({ channel: process.env.CHANNEL || 'chrome' });
  try {
    await check(await browser.newPage({ viewport: { width: 1440, height: 1024 }, reducedMotion: 'reduce' }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
