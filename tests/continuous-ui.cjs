// Exercise the offline specimen and the standalone browser adapter in the same engine.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');
const project = name => resolve(__dirname, '..', name);

async function checkTabs(page) {
  await page.goto(pathToFileURL(project('specimen.html')).href + '#surface-tabs');
  await page.waitForSelector('html[data-page-ready]');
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
      if (!controlSurfacePath(g.w, g.h, g.d, g, g.cap, g.t).includes('C')) bad.push(el.id || el.className);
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

  // Verify Section 06 adaptive toolbar presets, closed <details> repaint and Section 11 6-series legend.
  const foldBtn = page.locator('#demo-fold-btn');
  assert.equal(await foldBtn.evaluate(el => el.classList.contains('sc-active')), false, 'Closed details button must keep fallback styles');
  await page.locator('#demo-fold-1 > summary').click();
  await page.waitForFunction(() => {
    const el = document.querySelector('#demo-fold-btn');
    return el.classList.contains('sc-active') && !!el._scGeometry;
  });
  await page.locator('#demo-toolbar-width-seg [data-tb-w="narrow"]').click();
  await page.waitForFunction(() => {
    const bar = document.querySelector('#demo-adaptive-bar');
    const [b1, b2] = [...bar.querySelectorAll(':scope > button')].map(b => b.getBoundingClientRect());
    return bar.hasAttribute('data-sc-wrapped') && !bar.classList.contains('sc-active') && b2.top > b1.top + b1.height * 0.5;
  });
  await page.locator('#demo-toolbar-width-seg [data-tb-w="full"]').click();
  await page.locator('#viz-key-legend').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll('#viz-key-legend .ds-legend-item').length === 6);
  const legendItems = page.locator('#viz-key-legend .ds-legend-item');
  assert.equal(await page.locator('#viz-key > g').count(), 6);
  await legendItems.nth(3).click();
  assert.equal(await legendItems.nth(3).getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#viz-key > g').count(), 5);
  await legendItems.nth(3).click();
  assert.equal(await page.locator('#viz-key > g').count(), 6);

  // Verify Section 12 Gantt orthogonal dependency connectors and collapse fallback.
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
  const menu = page.locator('#settings-popover[data-view=corners] #set-corner-host .ds-select-btn');
  assert.ok(await menu.isVisible() && await menu.evaluate(el => el === document.activeElement));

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
  await page.setContent(`<main data-continuous="20">
    <button role="tab" aria-selected="true">Selected</button>
    <button class="ds-switch" role="switch" aria-checked="true"></button>
    <input class="ds-range" type="range">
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
    .every(q => document.querySelector(q).style.clipPath.includes('C')));
  assert.equal(await page.locator('[data-continuous=off] .sc-active').count(), 0);
  assert.match(await page.locator('.ct-rail').evaluate(el => el.style.getPropertyValue('--ct-rail')), /C/);
  await page.keyboard.press('Tab');
  // The system Tab setting can skip buttons. Roving tablists call focus explicitly.
  await page.locator('main > button').first().focus();
  await page.waitForSelector('[role=tab]:focus-visible > [data-smooth-outline]', {state:'attached'});
  const item = page.locator('#added');
  const clip = () => item.evaluate(el => el.style.clipPath);
  const original = await clip();
  await item.evaluate(el => { el.style.width = '208px'; });
  await page.waitForFunction(before => document.querySelector('#added').style.clipPath !== before, original);
  const wide = await clip();
  await page.evaluate(() => binding.refresh({alpha:20}));
  assert.notEqual(await clip(), wide);
  await page.evaluate(() => binding.destroy());
  assert.equal(await page.locator('.ct-rail, .sc-active, [data-smooth-outline]').count(), 0);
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
      </div>
      <aside class="ds-sidenote" id="side-note">Supplementary note aligned beside the main column on wide viewports.</aside>
    </div>
  `);
  await page.addStyleTag({ path: project('templates/base.css') });
  await page.addScriptTag({ path: project('src/continuous-ui.global.js') });
  await page.evaluate(() => {
    window.fixBinding = ContinuityUI.bindContinuousUI(document, { pixelCoverage: false });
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

  // 3. Multi-row wrapped .ds-toolbar unwraps outer frame, then restores on widen.
  await page.waitForFunction(() => {
    const bar = document.querySelector('#wrap-bar');
    const btns = [...bar.querySelectorAll(':scope > button')];
    return bar.hasAttribute('data-sc-wrapped') && !bar.classList.contains('sc-active') &&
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

  // 4. Narrow container .ds-toolbar-adaptive stacks vertically and unwraps outer frame.
  const adaptive = await page.evaluate(() => {
    const bar = document.querySelector('#adaptive-bar');
    const [b1, b2] = [...bar.querySelectorAll(':scope > button')].map(b => b.getBoundingClientRect());
    return {
      wrapped: bar.hasAttribute('data-sc-wrapped'),
      stacked: b2.top > b1.top + b1.height * 0.5,
      overflow: bar.scrollWidth > bar.clientWidth + 1
    };
  });
  assert.deepEqual(adaptive, { wrapped: true, stacked: true, overflow: false });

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
  if (width >= 900) assert.equal(layout.sideBeside, true, 'Sidenote should sit beside main column on wide viewports');
  else assert.equal(layout.sideBelow, true, 'Sidenote should stack below main column on narrow viewports');

  await page.evaluate(() => window.fixBinding.destroy());
  assert.equal(await page.locator('[data-sc-wrapped], .sc-active, [data-smooth-outline]').count(), 0);
}

(async () => {
  const browser = process.env.WEBKIT ? await webkit.launch() :
    await chromium.launch({channel:process.env.CHANNEL || 'chrome'});
  try {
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
      assert.deepEqual(errors, []);
      await page.close();
      console.log(browser.browserType().name(), width, `tabs, Pages entry, ${count} contours, controls and teardown passed`);
    }
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode = 1;});
