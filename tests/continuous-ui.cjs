// Exercise the offline specimen and the standalone browser adapter in the same engine.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');
const project = name => resolve(__dirname, '..', name);

async function checkStretch(browser) {
  const page=await browser.newPage({deviceScaleFactor:2});
  page.setDefaultTimeout(4000);
  try {
    await page.setContent('<!doctype html><style>button{width:160px;height:64px;padding:0}</style>'+
      '<button id="rect" data-continuous="12" data-continuous-stroke="1"></button>'+
      '<button id="cap" data-continuous="capsule" data-continuous-stroke="1"></button>'+
      '<div style="display:grid;justify-items:start"><button id="fixed" class="ds-btn" style="overflow:hidden" data-continuous="12" data-continuous-stroke="1">Fixed</button>'+
      '<button id="natural" style="overflow:hidden;width:auto;height:auto;min-height:40px" data-continuous="12">Intrinsic width and height</button></div>'+
      '<div style="transform:translate(.25px,.25px)"><button id="moving" data-continuous="12" data-continuous-stroke="1"></button></div>');
    await page.addStyleTag({path:project('templates/base.css')});
    await page.addScriptTag({path:project('src/continuous-ui.global.js')});
    const change=await page.evaluate(async()=>{
      const encode=HTMLCanvasElement.prototype.toDataURL;
      let images=0;
      HTMLCanvasElement.prototype.toDataURL=function(...args){images++;return encode.apply(this,args)};
      const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      window.ui=ContinuityUI.bindContinuousUI(document);
      await frame();
      const before=images;
      window.source=rect.style.webkitMaskBoxImageSource;
      rect.style.width=cap.style.width='197px';
      await frame();
      const single=document.querySelector('[data-sc-resize]')===null;
      for(const width of [175.5,232]) {
        rect.style.width=cap.style.width=width+'px';
        await frame();
      }
      const clipped=el=>getComputedStyle(el).clipPath.startsWith('polygon(');
      return {single,before,added:images-before,clips:[rect,cap].every(el=>clipped(el)&&clipped(el.firstElementChild)),
        transformed:moving.style.webkitMaskBoxImageSlice};
    });
    assert.ok(change.single,'One width change should leave the original slices in place');
    assert.ok(change.before>0 && change.clips,'Preview should update both edges of the stroke');
    assert.equal(change.added,0,'Changing the straight run should reuse both masks');
    assert.match(change.transformed,/^0\b/,'Moving ancestors require a single, unsliced image');
    await page.waitForFunction(()=>!document.querySelector('[data-sc-resize]'));
    assert.ok(await page.evaluate(()=>getComputedStyle(rect).clipPath==='none' &&
      rect.style.webkitMaskBoxImageSource===source && source.includes('url(')));
    const layout=await page.evaluate(()=>{
      ui.refresh(); // base.css can change hidden to clip after the stroke mounts.
      const before=natural.getBoundingClientRect();
      dispatchEvent(new Event('resize'));
      const one=fixed.hasAttribute('data-sc-resize');
      dispatchEvent(new Event('resize'));
      const during=natural.getBoundingClientRect();
      return {one,active:getComputedStyle(fixed).clipPath.startsWith('polygon('),
        bounded:!fixed.computedStyleMap || fixed.matches('[data-sc-resize~="sized"]'),
        intrinsic:natural.matches('[data-sc-resize~="sized"]'),
        same:before.width===during.width && before.height===during.height};
    });
    assert.deepEqual(layout,{one:false,active:true,bounded:true,intrinsic:false,same:true});
    await page.waitForFunction(()=>!document.querySelector('[data-sc-resize]'));
    await page.evaluate(()=>{cap.style.width='80px'});
    await page.waitForFunction(()=>Math.abs(+cap.dataset.scAlpha-14.81792)<.0001);
    await page.evaluate(()=>{cap.style.width='128px'});
    await page.waitForFunction(()=>+cap.dataset.scAlpha===27);
    await page.evaluate(async()=>{
      rect.hidden=true;
      ui.refresh({degree:6});
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      rect.hidden=false;
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    });
    await page.waitForFunction(()=>rect.dataset.scDegree==='6');
    await page.evaluate(async()=>{
      rect.style.width='260px';
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      rect.style.width='285px';
    });
    await page.waitForFunction(()=>rect.hasAttribute('data-sc-resize'));
    assert.ok(await page.evaluate(()=>{
      ui.destroy();
      return !document.adoptedStyleSheets.length && !document.querySelector('[data-sc-resize],[data-area-line]');
    }),'Destroy during resize must release temporary rules and layers');
  } finally {await page.close()}
}

async function checkTabs(page) {
  await page.goto(pathToFileURL(project('specimen.html')).href + '#surface-tabs');
  await page.waitForSelector('html[data-page-ready]');
  const repo = page.getByRole('link', {name:/GitHub 仓库/});
  assert.equal(await repo.count(), 1, 'Show one repository link at each viewport size');
  assert.equal(await repo.getAttribute('href'), 'https://github.com/acrlw/continuity-design-system');
  assert.equal(await repo.getAttribute('target'), '_blank');
  assert.ok(await repo.locator('svg use[href="#repo-mark"]').evaluate(mark => {
    const {width,height}=mark.getBoundingClientRect();
    return width>=16 && height>=16;
  }), 'The repository icon should be drawn in both the sidebar and the floating toolbar');
  const inView = () => repo.evaluate(a => {
    const r = a.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
  });
  assert.ok(await inView(), 'Repository link must be visible on a deep link');
  await page.evaluate(() => window.scrollTo({top:document.documentElement.scrollHeight, behavior:'instant'}));
  assert.ok(await inView(), 'Repository link must remain visible at the end of the specimen');
  const list = page.locator('#surface-tabs');
  await list.evaluate(async el => {
    await document.fonts.ready;
    el.scrollIntoView({ block:'center', behavior:'instant' });
    refreshAllSmoothSurfaces();
  });
  const tabs = list.getByRole('tab');
  assert.equal(await tabs.count(), 3);
  assert.equal(await list.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
  await tabs.first().focus();
  const next = page.locator('#tab-selection');
  await page.keyboard.press('ArrowRight');
  await page.waitForSelector('#tab-selection:focus-visible[data-focus-edge][aria-selected=true]');
  assert.equal(await page.locator('#pane-selection').isVisible(), true);
  assert.equal(await page.locator('#pane-shell').isVisible(), false);
  assert.ok(await next.evaluate(el => {
    const clip = el.style.clipPath;
    return Number.isInteger(devicePixelRatio) || !clip.startsWith('path(') ||
      el.style.getPropertyValue('--focus-edge').includes('evenodd');
  }), 'Use the vector grid for vector-clipped fractional focus rings');
  await page.keyboard.press('End');
  assert.equal(await page.locator('#pane-focus').isVisible(), true);
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#pane-shell').isVisible(), true);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'pane-shell');
  const failures = await page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('.sc-active')) {
      const g = el._scGeometry;
      if (!g || !el.offsetWidth || !el.offsetHeight || Math.abs(g.w-g.h) < .01) continue;
      if (!g.cap && !g.d) continue;
      const path = controlSurfacePath(g.w, g.h, g.d, g, g.cap, g.t);
      if (g.law!=='poly-g3' || g.degree!==7 || (path.match(/L/g)||[]).length<16 || !path.endsWith('Z'))
        bad.push([el.id || el.className,g.law,g.degree,path.slice(0,40)]);
    }
    return bad;
  });
  assert.deepEqual(failures, [], 'Default non-circular controls need continuous segments');
  await page.evaluate(() => {
    setPageCorner({ alpha:20, capsuleAlpha:32, pixelCoverage:false });
    refreshAllSmoothSurfaces();
  });
  await page.waitForFunction(() => [...document.querySelectorAll('#surface-tabs, #surface-tabs button, .tab-example')]
    .every(el => el.style.clipPath.includes('C')));
  // Sample the moving selection before the browser drops its temporary layer.
  const moving = await list.evaluate(async el => {
    const b = el.querySelector('#tab-selection');
    el.style.setProperty('--dur-fast', '1s');
    b.click();
    await new Promise(resolve => requestAnimationFrame(resolve));
    const layer = el.querySelector('.ds-selection-paint');
    return layer && (getComputedStyle(layer).clipPath.includes('C') ||
      layer.getAnimations().some(a => a.effect.getKeyframes().some(k => k.clipPath?.includes('C'))));
  });
  assert.ok(moving, 'Tab selection should keep its continuous path in transit');
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.waitForSelector('#surface-tabs .ds-selection-paint', { state:'detached' });
  await tabs.last().click();
  assert.equal(await list.locator('.ds-selection-paint').count(), 0);

  // Verify Section 07 adaptive toolbar presets, closed <details> repaint and Section 12 6-series legend.
  const foldBtn = page.locator('#demo-fold-btn');
  assert.equal(await foldBtn.evaluate(el => el.classList.contains('sc-active')), false, 'Closed details button must keep fallback styles');
  const previousLayout = await list.evaluateHandle(el => surfaceLayouts.get(el));
  await page.locator('#demo-fold-1 > summary').click();
  await page.waitForFunction(() => {
    const el = document.querySelector('#demo-fold-btn');
    return el.classList.contains('sc-active') && !!el._scGeometry;
  });
  assert.ok(await list.evaluate((el, before) => before && surfaceLayouts.get(el) === before, previousLayout),
    'Opening one disclosure should not remeasure the unrelated tab strip');
  await previousLayout.dispose();
  await page.locator('#demo-toolbar-width-seg [data-tb-w="narrow"]').click();
  await page.waitForFunction(() => {
    const bar = document.querySelector('#demo-adaptive-bar');
    const [b1, b2] = [...bar.querySelectorAll(':scope > button')].map(b => b.getBoundingClientRect());
    const frame = bar._scGeometry;
    return bar.hasAttribute('data-sc-wrapped') && bar.classList.contains('sc-active') && frame && !frame.cap &&
      b2.top > b1.top + b1.height * 0.5 && [...bar.querySelectorAll('[role=tab]')].every(tab => {
        const g = tab.querySelector('.ds-tool-face')._scGeometry;
        return g?.cap && g.t === 0 && Math.abs(g.d - Math.min(g.w, g.h)/2) < .01;
      });
  });
  const categories = page.locator('#demo-adaptive-bar');
  // Compare the two actual paths along independent normals, including near the straight portions.
  const maxGapError = await categories.evaluate(bar => {
    const first = bar.querySelector('[role=tab] .ds-tool-face'), frame = bar.getBoundingClientRect();
    const samples = el => {
      const g = el._scGeometry, box = el.getBoundingClientRect(), points = [];
      eachSmoothPoint(controlSurfacePath(g.w,g.h,g.d,g,g.cap,g.t), .0001, (x,y) => {
        points.push([x + box.left - frame.left, y + box.top - frame.top]);
      });
      return angle => Math.min(...points.map(([x,y]) => x*Math.cos(angle) + y*Math.sin(angle)));
    };
    const outer = samples(bar), inner = samples(first);
    return Math.max(...Array.from({length:19}, (_, i) => {
      const a = i*Math.PI/36;
      return Math.abs(inner(a)-outer(a)-bar._scGeometry.gap);
    }));
  });
  assert.ok(maxGapError < .001, 'Wrapped frame normal gap error in CSS px: ' + maxGapError);
  await categories.getByRole('tab').first().focus();
  await page.keyboard.press('ArrowDown');
  assert.ok(await categories.getByRole('tab').nth(1).evaluate(b => b.matches(':focus[aria-selected=true]')));
  if (page.viewportSize().width > 900) {
    await page.locator('#demo-toolbar-width-seg [data-tb-w="wrap"]').click();
    await page.waitForFunction(() => document.querySelector('#demo-tb-status').textContent.includes('4 列 × 2 行'));
    await categories.locator('[aria-selected=true]').focus();
    await page.keyboard.press('ArrowDown');
    assert.ok(await categories.getByRole('tab').nth(5).evaluate(b => b.matches(':focus[aria-selected=true]')));
  }
  await page.locator('#demo-aligned-action').click();
  assert.equal(await page.locator('#demo-tb-host').getAttribute('data-width'), 'full');
  assert.equal(await categories.getByRole('tab').first().getAttribute('aria-selected'), 'true');
  if (page.viewportSize().width > 900) {
    // The active colour must come from the selected state even on a hovered tab.
    await page.emulateMedia({reducedMotion:'no-preference'});
    const buttons = categories.getByRole('tab');
    await categories.evaluate(el => el.style.setProperty('--dur-fast','2s'));
    const selected = await buttons.first().evaluate(b => getComputedStyle(b.querySelector('.ds-tool-face')).backgroundColor);
    await buttons.nth(4).click();
    await categories.evaluate(el => el.getAnimations({subtree:true}).forEach(a => a.finish()));
    await buttons.nth(3).hover();
    await buttons.nth(3).click();
    const oneLayer = () => categories.evaluate(el => {
      const paints = el.querySelectorAll('.ds-selection-paint');
      const visible = [...el.querySelectorAll('button')].filter(b => getComputedStyle(b.querySelector('.ds-tool-face')).backgroundColor !== 'rgba(0, 0, 0, 0)');
      return [paints.length, visible.length, paints[0] && getComputedStyle(paints[0]).backgroundColor];
    });
    assert.deepEqual(await oneLayer(),[1,0,selected]);
    await buttons.nth(2).click();
    assert.deepEqual(await oneLayer(),[1,0,selected]);
    await page.emulateMedia({reducedMotion:'reduce'});
    await categories.locator('.ds-selection-paint').waitFor({state:'detached'});
    assert.equal(await buttons.nth(2).evaluate(b => getComputedStyle(b.querySelector('.ds-tool-face')).backgroundColor),selected);
  }
  await page.locator('#viz-key-legend').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll('#viz-key-legend .ds-legend-item').length === 6);
  const legendItems = page.locator('#viz-key-legend .ds-legend-item');
  assert.equal(await page.locator('#viz-key > g').count(), 6);
  await legendItems.nth(3).click();
  assert.equal(await legendItems.nth(3).getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#viz-key > g').count(), 5);
  await legendItems.nth(3).click();
  assert.equal(await page.locator('#viz-key > g').count(), 6);

  // Verify Section 13 Gantt orthogonal dependency connectors and collapse fallback.
  await page.locator('#gantt-body').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll('#gantt-body .gantt-dep').length === 4);
  const depCheck = await page.evaluate(() => [...document.querySelectorAll('#gantt-body .gantt-dep-path')].every(p => {
    const d = p.getAttribute('d') || '';
    return d.includes(' A ') && !d.includes(' C ') && !d.includes(' Q ');
  }));
  assert.equal(depCheck, true, 'Gantt dependency connectors must use clean orthogonal rounded elbows');
  await page.locator('#btn-gantt-expand').click();
  await page.waitForFunction(() => document.querySelectorAll('#gantt-body .gantt-dep').length === 4);
  await page.locator('#btn-gantt-expand').click();
}

async function checkPagesEntry(page) {
  const previous = page.url();
  const suffix = '?settings=corners#sec-ui';
  await page.goto(pathToFileURL(project('index.html')).href + suffix, {waitUntil:'commit'});
  await page.waitForSelector('html[data-page-ready]');
  assert.equal(page.url(), pathToFileURL(project('specimen.html')).href + suffix);
  const target = page.locator('#settings-popover[data-view=corners] #set-high-host .ds-select-btn');
  assert.ok(await target.isVisible() && await target.evaluate(el => el === document.activeElement));
  assert.match(await target.textContent(),/G³ 三次多项式.*27°/);
  await page.locator('#set-degree button').click();
  await page.locator('#ds-select-scroll [role="option"]').filter({hasText:'自定义'}).click();
  const menu = page.locator('#settings-popover[data-view=corners] #set-corner-host .ds-select-btn');
  assert.ok(await menu.isVisible());

  const options = page.locator('#ds-select-portal [role=option]');
  const targets = ['.tab-example', '#surface-tabs [aria-selected=true]'];
  const variants = targets.map(() => ({paths:new Set(), paints:new Set()}));
  const { menuLaws, definitions, builtin } = await page.evaluate(() => ({
    menuLaws: CORNER_MODES.map(mode => mode.value),
    definitions: Object.keys(SMOOTH_LAWS),
    builtin: Object.keys(SMOOTH_LAWS).filter(id => !SMOOTH_LAWS[id].custom)
  }));
  assert.deepEqual([...menuLaws].sort(), definitions.sort(), 'Every registered curve must appear once');
  for (let i = 0; i < menuLaws.length; i++) {
    await menu.click();
    assert.equal(await options.count(), menuLaws.length);
    await options.nth(i).click();
    await page.waitForFunction(({i,targets}) => {
      const law = CORNER_MODES[i].value;
      return document.documentElement.dataset.corner === law &&
        targets.every(q => document.querySelector(q)?._scGeometry?.law === law);
    }, {i,targets});
    const shapes = await page.evaluate(targets => targets.map(q => {
      const el = document.querySelector(q), g = el._scGeometry, css = getComputedStyle(el);
      const paint = css.clipPath === 'none' ? css.webkitMaskBoxImageSource : css.clipPath;
      return [controlSurfacePath(g.w,g.h,g.d,g,g.cap,g.t), paint];
    }), targets);
    shapes.forEach(([path,paint], j) => {
      assert.match(path, /^M/);
      assert.match(paint, /^(path|url)\(/);
      // A new formula may intentionally match a built-in at its default parameter.
      if (!builtin.includes(menuLaws[i])) return;
      variants[j].paths.add(path);
      variants[j].paints.add(paint);
    });
  }
  variants.forEach(({paths,paints}, j) => {
    assert.equal(paths.size, builtin.length, targets[j] + ' geometry');
    assert.equal(paints.size, builtin.length, targets[j] + ' rendered contours');
  });
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#settings-popover').getAttribute('data-view'), 'root');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#btn-toggle-settings:focus[aria-expanded=false]');
  await page.goBack();
  assert.equal(page.url(), previous, 'Back should skip the redirect page');
  return menuLaws.length;
}

async function checkAdapter(page) {
  await page.goto('about:blank');
  await page.setContent(`<style>#added.active {width:208px}</style><main data-continuous="20">
    <button role="tab" aria-selected="true">Selected</button>
    <button class="ds-switch" role="switch" aria-checked="true"></button>
    <span class="ct-rail"><input class="ds-range" type="range"></span>
    <section class="ds-card">
      <div role="tablist"><button role="tab">Settings</button></div>
      <button class="ds-btn">Save</button>
    </section>
    <section data-continuous="off"><button role="tab">Unmanaged</button></section>
  </main>`);
  await page.addStyleTag({path:project('templates/base.css')});
  await page.addScriptTag({path:project('src/continuous-ui.global.js')});
  await page.evaluate(() => {
    window.binding = ContinuityUI.bindContinuousUI(document, {pixelCoverage:false});
    document.querySelector('main').insertAdjacentHTML('beforeend',
      '<button role="tab" id="added">A dynamic tab</button>');
  });
  await page.waitForFunction(() => ['main','main > [role=tab]','.ds-switch','#added','.ds-card','.ds-btn','[role=tablist]']
    .every(q => document.querySelector(q).dataset.scDegree==='7' && document.querySelector(q).style.clipPath.includes('L')));
  assert.equal(await page.locator('[data-continuous=off] .sc-active').count(), 0);
  assert.match(await page.locator('.ct-rail').evaluate(el => el.style.getPropertyValue('--ct-rail')), /L/);
  assert.ok(await page.locator('.ct-rail').evaluate(rail=>{
    const input=rail.querySelector('.ds-range');
    const track=()=>getComputedStyle(rail,'::before').backgroundImage;
    const original=track();
    input.disabled=true;
    const solid=getComputedStyle(input).opacity==='1'&&getComputedStyle(rail,'::before').opacity==='1';
    const disabled=track();
    input.disabled=false;
    return solid&&disabled!==original&&track()===original;
  }),'the disabled rail changes color while the thumb stays opaque');
  await page.keyboard.press('Tab');
  // The system Tab setting can skip buttons. Roving tablists call focus explicitly.
  await page.locator('main > button').first().focus();
  await page.waitForSelector('[role=tab]:focus-visible > [data-smooth-outline]', {state:'attached'});
  const item = page.locator('#added');
  const clip = () => item.evaluate(el => el.style.clipPath);
  const original = await clip();
  // A selection can change the width. Only the resized control should need measurement.
  const reads = await item.evaluate(async el => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    await document.fonts.ready;
    await frame();
    const sibling = document.querySelector('.ds-switch');
    const measure = sibling.getClientRects;
    let count = 0;
    sibling.getClientRects = () => { count++; return measure.call(sibling); };
    try {
      el.classList.add('active');
      await frame();
      await frame();
      return count;
    } finally { delete sibling.getClientRects; }
  });
  assert.equal(reads, 0, 'Selecting one tab should not measure unrelated controls');
  await page.waitForFunction(before => document.querySelector('#added').style.clipPath !== before, original);
  const wide = await clip();
  await page.evaluate(() => binding.refresh({alpha:20}));
  assert.notEqual(await clip(), wide);
  await page.evaluate(() => binding.destroy());
  assert.equal(await page.locator('.ct-rail[style*="--ct-"], .sc-active, [data-smooth-outline]').count(), 0);
  assert.equal(await clip(), '');
}

async function checkRuntimeAndComponents(page, width) {
  await page.goto('about:blank');
  await page.setContent(`
    <style>
      body { margin: 0; padding: 12px; background: var(--bg-page); color: var(--ink-primary); }
      .is-hidden { display: none; }
      #wrap-host { width: 170px; }
      #adaptive-host { width: 220px; }
    </style>
    <div id="stage" class="ds-with-sidenotes">
      <div id="main-col">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <div class="ds-toolbar" role="tablist" id="tab-bar">
            <button type="button" role="tab" aria-selected="true" id="tb-btn">Overview</button>
            <a role="tab" href="#metrics" aria-selected="false" id="tb-link">Metrics</a>
            <button type="button" role="tab" aria-selected="false" id="tb-hidden" hidden>Extra</button>
          </div>
          <button type="button" class="ds-btn ds-btn-toolbar" id="aligned-btn">Reset</button>
          <button type="button" role="tab" aria-selected="true" id="standalone-tab">Standalone</button>
        </div>

        <div id="wrap-host">
          <div class="ds-toolbar ds-toolbar-wrap" id="wrap-bar" role="group" aria-label="Filters">
            <button type="button" aria-pressed="true">Alpha Option</button>
            <button type="button" aria-pressed="false">Beta Option</button>
            <button type="button" aria-pressed="false">Gamma Option</button>
          </div>
        </div>

        <div id="adaptive-host" class="ds-toolbar-host" style="margin-top:12px">
          <div class="ds-toolbar ds-toolbar-adaptive" id="adaptive-bar" role="group" aria-label="Mode">
            <button type="button" aria-pressed="true"><span>Primary mode</span></button>
            <button type="button" aria-pressed="false"><span>Compact mode</span></button>
          </div>
        </div>

        <details class="ds-fold" id="fold-box" style="margin-top:12px">
          <summary>Details</summary>
          <div class="ds-fold-body">
            <button type="button" class="ds-btn ds-btn-primary" id="in-details">Apply</button>
          </div>
        </details>

        <div id="hidden-pane" class="is-hidden" style="margin-top:12px">
          <section class="ds-card" id="in-pane">Revealed card</section>
        </div>

        <div class="ds-legend" style="margin-top:12px">
          <button type="button" class="ds-legend-item" aria-pressed="true">Series A</button>
          <button type="button" class="ds-legend-item" aria-pressed="false">Series B</button>
        </div>

        <div class="ds-table-wrap" style="margin-top:12px">
          <table class="ds-table" id="metrics-table">
            <thead><tr><th>Item</th><th class="num" id="th-num">Score</th><th class="num">Latency (ms)</th></tr></thead>
            <tbody><tr><td>Baseline</td><td class="num" id="td-num">98.4</td><td class="num">1.25</td></tr></tbody>
          </table>
        </div>
        <div id="narrow-controls" style="max-width:260px">
          <button class="ds-btn" type="button">ExportTrainingThroughputForAllSelectedExperiments</button>
          <button class="ds-tab" type="button">TrainingThroughputComparisonAcrossEnvironments</button>
          <div class="ds-legend"><button type="button" class="ds-legend-item">TrainingThroughputComparisonAcrossEnvironments</button></div>
          <details class="ds-fold" open>
            <summary><span>TrainingThroughputComparisonAcrossEnvironments</span><span class="ds-badge">Ready</span></summary>
            <div class="ds-fold-body">TrainingThroughputComparisonAcrossEnvironments</div>
          </details>
        </div>
      </div>
      <aside class="ds-sidenote" id="side-note">Supplementary note aligned beside the main column on wide viewports.</aside>
    </div>
  `);
  await page.addStyleTag({ path: project('templates/base.css') });
  await page.addScriptTag({ path: project('src/continuous-ui.global.js') });
  await page.evaluate(() => {
    // Exercise the explicit cubic path route separately from checkAdapter's high-order defaults.
    window.fixBinding = ContinuityUI.bindContinuousUI(document, { degree: 3, pixelCoverage: false });
  });

  // 1. Unrendered / zero-size controls keep CSS fallback until visible.
  const initialHidden = await page.evaluate(() => ['#in-details', '#in-pane'].map(sel => {
    const el = document.querySelector(sel);
    return { active: el.classList.contains('sc-active'), br: el.style.borderRadius, bw: el.style.borderWidth };
  }));
  assert.deepEqual(initialHidden, [
    { active: false, br: '', bw: '' },
    { active: false, br: '', bw: '' }
  ], 'Hidden elements must keep fallback border/radius');

  // 2. <details open> and class-toggled panes repaint automatically without manual refresh().
  await page.evaluate(() => {
    document.querySelector('#fold-box').open = true;
    document.querySelector('#hidden-pane').classList.remove('is-hidden');
  });
  await page.waitForFunction(() => ['#in-details', '#in-pane'].every(sel => {
    const el = document.querySelector(sel);
    return el.classList.contains('sc-active') && el.style.clipPath.includes('C');
  }));

  // 3. Multiple rows share a continuous frame. Widening restores its caps.
  await page.waitForFunction(() => {
    const bar = document.querySelector('#wrap-bar');
    const btns = [...bar.querySelectorAll(':scope > button')];
    return bar.hasAttribute('data-sc-wrapped') && bar.classList.contains('sc-active') && bar.style.clipPath.includes('C') &&
      btns.every(b => b.classList.contains('sc-active') && b.style.clipPath.includes('C'));
  });
  if (width >= 600) {
    await page.evaluate(() => { document.querySelector('#wrap-host').style.width = '560px'; });
    await page.waitForFunction(() => {
      const bar = document.querySelector('#wrap-bar');
      return !bar.hasAttribute('data-sc-wrapped') && bar.classList.contains('sc-active') &&
        bar.style.clipPath.includes('C');
    });
  }

  // 4. A vertical stack retains the outer frame.
  const adaptive = await page.evaluate(() => {
    const bar = document.querySelector('#adaptive-bar');
    const [b1, b2] = [...bar.querySelectorAll(':scope > button')].map(b => b.getBoundingClientRect());
    return {
      wrapped: bar.hasAttribute('data-sc-wrapped') && bar.style.clipPath.includes('C'),
      stacked: b2.top > b1.top + b1.height * 0.5,
      overflow: bar.scrollWidth > bar.clientWidth + 1
    };
  });
  assert.deepEqual(adaptive, { wrapped: true, stacked: true, overflow: false });
  assert.equal(await page.locator('#adaptive-bar').evaluate(el => getComputedStyle(el).flexDirection), 'column');

  // 5. Direct [role="tab"] inside .ds-toolbar uses toolbar state without clashing with standalone tab style,
  //    and unhiding a direct child repaints it automatically.
  const tabCheck = await page.evaluate(() => {
    const tbBtn = document.querySelector('#tb-btn');
    const tbLink = document.querySelector('#tb-link');
    const standalone = document.querySelector('#standalone-tab');
    return {
      tbBg: getComputedStyle(tbBtn).backgroundColor,
      standaloneBg: getComputedStyle(standalone).backgroundColor,
      tbLinkClip: tbLink.style.clipPath.includes('C'),
      tbLinkDecor: getComputedStyle(tbLink).textDecorationLine,
      barH: document.querySelector('#tab-bar').getBoundingClientRect().height,
      btnH: document.querySelector('#aligned-btn').getBoundingClientRect().height
    };
  });
  assert.notEqual(tabCheck.tbBg, tabCheck.standaloneBg, 'Toolbar tab should keep tinted toolbar selection, not standalone accent fill');
  assert.equal(tabCheck.tbLinkClip, true, 'Anchor [role=tab] inside .ds-toolbar should be painted by bindSmoothGroup');
  assert.equal(tabCheck.tbLinkDecor, 'none');
  assert.ok(Math.abs(tabCheck.barH - tabCheck.btnH) < 0.5, 'ds-btn-toolbar should match toolbar outer height');

  await page.evaluate(() => { document.querySelector('#tb-hidden').hidden = false; });
  await page.waitForFunction(() => document.querySelector('#tb-hidden').style.clipPath.includes('C'));

  // 6. Table numeric alignment, sidenote collapse, and 0px horizontal overflow.
  const layout = await page.evaluate(() => {
    const thAlign = getComputedStyle(document.querySelector('#th-num')).textAlign;
    const tdAlign = getComputedStyle(document.querySelector('#td-num')).textAlign;
    const mainR = document.querySelector('#main-col').getBoundingClientRect();
    const sideR = document.querySelector('#side-note').getBoundingClientRect();
    return {
      thAlign, tdAlign,
      sideBeside: sideR.left >= mainR.right - 1,
      sideBelow: sideR.top >= mainR.bottom - 1,
      overflow: document.documentElement.scrollWidth > window.innerWidth
    };
  });
  assert.equal(layout.thAlign, 'end');
  assert.equal(layout.tdAlign, 'end');
  assert.equal(layout.overflow, false, 'Page should have zero horizontal overflow at ' + width + 'px');
  assert.ok(await page.locator('#narrow-controls').evaluate(el =>
    [el,...el.children,el.querySelector('summary'),el.querySelector('.ds-badge')].every(item =>
      item.scrollWidth <= item.clientWidth+1)), 'Unbroken labels must fit within a narrow component');
  if (width >= 900) assert.equal(layout.sideBeside, true, 'Sidenote should sit beside main column on wide viewports');
  else assert.equal(layout.sideBelow, true, 'Sidenote should stack below main column on narrow viewports');

  await page.evaluate(() => window.fixBinding.destroy());
  assert.equal(await page.locator('[data-sc-wrapped], .sc-active, [data-smooth-outline]').count(), 0);
}

async function checkReportTabs(page) {
  await page.goto('about:blank');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.setContent(`
    <main class="ds-toolbar-host" style="width:1100px">
      <nav class="ds-toolbar" role="tablist" style="font:13px monospace">
        ` + Array.from({length:8}, (_, i) => `<button role="tab" aria-selected="${i===3}"><span>Section ${i+1}</span></button>`).join('') + `
      </nav>
    </main>`);
  await page.addStyleTag({path:project('templates/base.css')});
  await page.addScriptTag({path:project('src/continuous-ui.global.js')});
  const step = await page.evaluate(() => {
    const bar = document.querySelector('nav');
    window.tabs = [...bar.children];
    window.reportBinding = ContinuityUI.bindContinuousUI(document, {pixelCoverage:false});
    window.motion = ContinuityUI.bindSelectionMotion(bar,{outline:reportBinding.outline});
    bar.style.setProperty('--dur-fast','3s');
    const css = getComputedStyle(bar);
    return tabs[0].getBoundingClientRect().width + parseFloat(css.columnGap);
  });
  const host = page.locator('main');
  const width = n => host.evaluate((el, w) => {el.style.width = w+'px';}, step*n);
  const check = async counts => {
    await page.waitForFunction(expected => {
      const bar = document.querySelector('nav'), rows = new Map();
      for (const b of tabs.filter(b => !b.hidden)) {
        rows.set(b.offsetTop,(rows.get(b.offsetTop)||0)+1);
        if (b.scrollWidth > b.clientWidth+1 || b.firstChild.scrollWidth > b.firstChild.clientWidth+1) return false;
      }
      return [...rows.values()].join() === expected.join() && bar.scrollWidth <= bar.clientWidth+1 &&
        bar.hasAttribute('data-sc-wrapped') === (expected.length>1) &&
        bar.dataset.scDegree==='7' && bar.classList.contains('sc-active') && bar.style.clipPath.includes('L');
    }, counts);
  };
  await check([8]);
  await page.evaluate(() => {
    tabs[3].setAttribute('aria-selected','false');
    tabs[4].setAttribute('aria-selected','true');
    tabs[4].focus();
  });
  await page.waitForSelector('[data-gliding]');
  await width(7.5);
  await check([4,4]);
  const state = await page.evaluate(() => {
    const css = getComputedStyle(document.querySelector('nav'));
    return [css.backgroundColor, css.borderRadius, css.boxShadow, !!document.querySelector('.ds-selection-paint'),
      document.activeElement === tabs[4], tabs[4].hasAttribute('data-sc-focus'),
      getComputedStyle(tabs[0]).backgroundColor !== getComputedStyle(tabs[4]).backgroundColor];
  });
  assert.deepEqual(state, ['rgb(255, 255, 255)','0px','none',false,true,true,true]);
  // The wrapped frame stays a continuous rectangle while the items use capsule settings.
  assert.ok(await page.evaluate(() => {
    const bar = document.querySelector('nav'), frame = bar.getBoundingClientRect();
    const child = tabs[4], {width,height} = child.getBoundingClientRect();
    const gap = getComputedStyle(bar).paddingTop;
    const first = tabs[0].getBoundingClientRect();
    const path = reportBinding.outline(child,width,height);
    reportBinding.refresh({smoothCapsule:false,capsuleAlpha:10});
    const round = reportBinding.outline(child,width,height);
    const valid = bar.style.clipPath.includes('A') && (path.match(/L/g)||[]).length>50 &&
      path.endsWith('Z') && !round.includes('C') && round.includes('A') &&
      Math.abs(first.left - frame.left - parseFloat(gap)) < .02 &&
      Math.abs(first.top - frame.top - parseFloat(gap)) < .02;
    reportBinding.refresh({smoothCapsule:true,capsuleAlpha:27});
    return valid && path === reportBinding.outline(child,width,height);
  }));
  // Same-column moves should translate the one existing selection surface vertically.
  await page.evaluate(() => {
    tabs[4].setAttribute('aria-selected','false');
    tabs[0].setAttribute('aria-selected','true');
  });
  await page.waitForSelector('nav[data-gliding] .ds-selection-paint');
  assert.ok(await page.evaluate(() => {
    const layer = document.querySelector('.ds-selection-paint');
    const anim = layer.getAnimations()[0];
    anim.pause();
    const tx = new DOMMatrix(anim.effect.getKeyframes()[0].transform);
    const start = tabs[4].getBoundingClientRect(), end = tabs[0].getBoundingClientRect();
    anim.currentTime = anim.effect.getTiming().duration / 2;
    const mid = layer.getBoundingClientRect();
    anim.finish();
    return Math.abs(tx.m41) < .1 && Math.abs(tx.m42-start.y+end.y) < .1 &&
      mid.y > end.y && mid.y < start.y && Math.abs(mid.x-end.x) < .1;
  }), 'Vertical transition must have an intermediate position in the same column');
  await page.waitForSelector('.ds-selection-paint',{state:'detached'});
  await page.evaluate(() => {
    tabs[0].setAttribute('aria-selected','false');
    tabs[4].setAttribute('aria-selected','true');
  });
  await page.waitForSelector('nav[data-gliding] .ds-selection-paint');
  await page.evaluate(() => {
    document.querySelector('.ds-selection-paint').getAnimations()[0].finish();
  });
  await page.waitForSelector('.ds-selection-paint',{state:'detached'});
  await page.evaluate(() => {
    tabs[4].setAttribute('aria-selected','false');
    tabs[5].setAttribute('aria-selected','true');
  });
  await page.waitForSelector('nav[data-gliding] .ds-selection-paint');
  await page.evaluate(() => {
    tabs[5].setAttribute('aria-selected','false');
    tabs[0].setAttribute('aria-selected','true');
  });
  assert.equal(await page.locator('.ds-selection-paint').count(),0, 'No diagonal glide between rows');
  // Interrupt a horizontal move with a vertical one. The layer must stay in
  // the new column, including the first frame of the replacement animation.
  assert.ok(await page.evaluate(async () => {
    function select(from,to) {
      tabs[from].setAttribute('aria-selected','false');
      tabs[to].setAttribute('aria-selected','true');
    }
    select(0,1);
    await Promise.resolve();
    const current=()=>document.querySelector('.ds-selection-paint')?.getAnimations()[0];
    const horizontal=current();
    horizontal.pause();
    horizontal.currentTime=300;
    select(1,5);
    await Promise.resolve();
    const vertical=current();
    if(!vertical)return false;
    const tx=new DOMMatrix(vertical.effect.getKeyframes()[0].transform);
    const ok=Math.abs(tx.m41)<.1&&Math.abs(tx.m42)>10&&document.querySelectorAll('.ds-selection-paint').length===1;
    motion.finish();
    select(5,0);
    return ok;
  }), 'A turn must not cut across intervening tabs');
  await page.evaluate(() => {tabs[3].firstChild.firstChild.data = 'Section with a much longer label';});
  await check([4,4]);
  await page.evaluate(() => {tabs[3].hidden = true;});
  await check([7]);
  await width(6.5);
  await check([4,3]);
  await width(3.5);
  await check([3,2,2]);
  await page.evaluate(() => {tabs[3].firstChild.textContent='Section 4'; tabs[3].hidden=false;});
  await width(2.5);
  await check([2,2,2,2]);
  await width(10);
  await check([8]);
  await width(7.5);
  await check([4,4]);
  await page.evaluate(() => {motion.destroy(); reportBinding.destroy();});
  assert.equal(await page.locator('[data-sc-balanced],[data-sc-wrapped],[style*="--sc-slot"],.sc-active').count(),0);
}

(async () => {
  const browser = process.env.WEBKIT ? await webkit.launch() :
    await chromium.launch({channel:process.env.CHANNEL || 'chrome'});
  try {
    await checkStretch(browser);
    for (const width of [1280,320]) {
      const page = await browser.newPage({viewport:{width,height:800},deviceScaleFactor:1.25,reducedMotion:'no-preference'});
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(5000);
      await page.route(/^https?:/, route => route.abort());
      await checkTabs(page);
      const count = await checkPagesEntry(page);
      await checkAdapter(page);
      await checkRuntimeAndComponents(page, width);
      if (width === 1280) await checkReportTabs(page);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(browser.browserType().name(), width, `tabs, Pages entry, ${count} contours, controls and teardown passed`);
    }
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode = 1;});
