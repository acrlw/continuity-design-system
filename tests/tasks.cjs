// Walk real controls from each entry point. Use the actual download, not just the code panel.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, webkit } = require('playwright');

async function check(browser,width,height,zoom) {
  // Reduced layout viewport + doubled DPR simulates 200% browser zoom. Test
  // CSS zoom independently because it keeps the viewport breakpoints intact.
  const scale=zoom==='browser'?2:1;
  const page=await browser.newPage({viewport:{width:width/scale,height:height/scale},deviceScaleFactor:scale,reducedMotion:'reduce',hasTouch:width<600});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.route(/^https?:/,route=>route.abort());
  const at=q=>page.locator(q);
  const focus=()=>page.evaluate(()=>document.activeElement.id);
  try {
    await page.goto(pathToFileURL(join(__dirname,'../specimen.html')).href);
    await page.waitForSelector('html[data-page-ready]');
    await page.evaluate(n=>document.documentElement.style.zoom=n,scale===2?1:zoom);
    assert.ok(await at('#task-icon').isHidden() && await at('#task-settings').isHidden());
    const roles=await page.evaluate(()=>['.hero-desc a','#sc-d-val','#sc-law-host button',
      '#btn-download-sc-svg','#btn-export-copy','#val-demo-current','#sec-quote .sec-hint']
      .map(s=>parseFloat(getComputedStyle(document.querySelector(s)).fontSize)));
    assert.ok(roles.every((v,i)=>v>=(i===6?15:14)),JSON.stringify(roles));
    await at('[href="#task-icon"]').click();
    await at('#task-icon-edit').click();
    assert.equal(await focus(),'sc-d-input');
    await at('#sc-d-input').fill('400');
    await page.keyboard.press('Escape');
    assert.ok(await at('#sc-d-val').evaluate(el=>document.activeElement===el.parentElement));
    assert.equal(await at('#sc-d').inputValue(),'373');
    await at('#task-icon-edit').click();
    await at('#sc-d-input').fill('400');
    await page.keyboard.press('Enter');
    await at('#sc-mode [data-mode=analysis]').click();
    await at('#sc-zoom-in').click();
    const camera=await at('#sc-zoom-reset').innerText();
    await at('#sc-mode [data-mode=outline]').click();
    assert.equal(await at('#sc-zoom-reset').innerText(),camera);
    assert.equal(await at('#sc-d').inputValue(),'400');
    await at('#task-icon-export').click();
    assert.equal(await page.evaluate(()=>location.hash),'#sec-export');
    const [download]=await Promise.all([page.waitForEvent('download'),at('#btn-export-download').click()]);
    const file=await readFile(await download.path(),'utf8');
    assert.equal(file,await at('#export-code-pre').textContent());
    const {buildSmoothRectPath}=await import('../src/smooth-corner.js');
    assert.ok(file.includes(buildSmoothRectPath(1024,1024,{d:400})));
    assert.doesNotMatch(file,/comb-teeth|data-sc-pick|<script/);
    // Keyboard navigation used to draw a rectangular outline around the
    // entire instruction paragraph, instead of the first actionable control.
    await at('[href="#task-settings"]').press('Enter');
    await page.waitForSelector('#task-settings-error:focus-visible[data-focus-edge]');
    assert.equal(await at('#task-settings').getAttribute('tabindex'),null);
    const edge=await at('#task-settings-error').evaluate(el=>{
      const after=getComputedStyle(el,'::after');
      return [getComputedStyle(el).outlineStyle,el.dataset.scDegree,el.dataset.scPieces,
        after.clipPath!=='none'||after.maskImage!=='none'||after.webkitMaskBoxImageSource?.startsWith('url(')];
    });
    assert.deepEqual(edge,['none','7','2',true]);
    await at('#task-settings a').focus();
    assert.ok(await at('#task-settings a').evaluate(el=>
      el.dataset.focusEdge==='text'&&el.matches(':focus-visible')&&
      getComputedStyle(el,'::after').clipPath.startsWith('path(')&&getComputedStyle(el).outlineStyle==='none'));
    await at('#task-settings-error').focus();
    assert.equal(await at('#task-settings a').getAttribute('data-focus-edge'),null);
    await at('#task-settings-error').click();
    assert.equal(await focus(),'val-demo-lr');
    assert.equal(await at('#val-demo-lr').getAttribute('aria-invalid'),'true');
    assert.ok(await at('#val-demo-apply').isDisabled());
    await page.keyboard.press('Enter');
    assert.equal(await at('#val-demo-lr').inputValue(),'0.5');
    assert.match(await at('#val-demo-current').textContent(),/0\.0003$/);
    await at('#task-settings-valid').click();
    assert.equal(await focus(),'val-demo-lr');
    assert.equal(await at('#val-demo-lr').getAttribute('aria-invalid'),'false');
    assert.ok(await at('#val-demo-apply').isEnabled());
    await page.keyboard.press('Enter');
    assert.equal(await focus(),'val-demo-lr');
    assert.match(await at('#val-demo-current').textContent(),/已应用\s*0\.001$/);
    await at('#task-settings a').click();
    assert.ok(await at('#task-settings').isHidden());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log('Task flows',width,height,zoom);
  } finally { await page.close(); }
}

(async()=>{
  const browser=process.env.WEBKIT?await webkit.launch():await chromium.launch({channel:process.env.CHANNEL||'chrome'});
  try {
    for(const dims of [[320,700,1],[390,844,1],[1400,900,1],[1440,960,'browser'],[1440,960,2]]) await check(browser,...dims);
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
