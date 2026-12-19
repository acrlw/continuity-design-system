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
      assert.deepEqual(errors, []);
      await page.close();
      console.log(browser.browserType().name(), width, `tabs, Pages entry, ${count} contours, controls and teardown passed`);
    }
  } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode = 1;});
