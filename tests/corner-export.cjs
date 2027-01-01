// Local edits, the visual proof, copied code and downloaded assets must describe the same shape.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {join} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium,webkit} = require('playwright');

async function check(browser,width) {
  const {buildSmoothRectPath,buildSmoothCapsulePath}=await import('../src/smooth-corner.js');
  const mobile=width<600;
  const page=await browser.newPage({viewport:{width,height:840},hasTouch:mobile,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,route=>route.abort());
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{
    value:{async writeText(text){window.testClipboard=text;}}
  }));
  page.setDefaultTimeout(7000);
  const at=s=>page.locator(s);
  const frame=()=>page.evaluate(()=>new Promise(f=>requestAnimationFrame(()=>requestAnimationFrame(f))));
  const click=async s=>{await at(s).click();await frame();};
  const get=id=>at('#sc-'+id);
  const value=async id=>Number(await get(id).inputValue());
  const code=()=>at('#export-code-pre').textContent();
  const sample=()=>at('#export-outline path').getAttribute('d');
  const edit=async(id,number,action='Enter')=>{
    const out=get(id+'-val'),input=get(id+'-input');
    const before=(await get(id).boundingBox()).width;
    await (mobile?out.tap():out.click());
    assert.ok(await input.evaluate(el=>el===document.activeElement && el.selectionEnd===el.value.length));
    assert.equal((await get(id).boundingBox()).width,before,'editing must not move the slider');
    await input.fill(String(number));
    if(action==='blur')await input.blur();
    else await input.press(action);
    await frame();
    assert.ok(!await input.isVisible());
  };
  const download=async s=>{
    const [item]=await Promise.all([page.waitForEvent('download'),click(s)]);
    return {name:item.suggestedFilename(),data:await fs.readFile(await item.path(),'utf8')};
  };
  const format=async fmt=>{
    await click('[data-efmt="'+fmt+'"]');
    const shown=await code();
    await click('#btn-export-copy');
    assert.equal(await page.evaluate(()=>window.testClipboard),shown);
    const file=await download('#btn-export-download');
    assert.equal(file.data,shown,'preview and download must agree for '+fmt);
    assert.doesNotMatch(shown,/NaN|Infinity|undefined/);
    return file;
  };
  try {
    await page.goto(pathToFileURL(join(__dirname,'../specimen.html')).href+'#sec-corner');
    await page.waitForSelector('html[data-page-ready]');
    assert.equal(await at('#sc-view-seg .active[data-sview]').getAttribute('data-sview'),'rect');
    assert.equal(await at('#export-fmt-seg .active').getAttribute('data-efmt'),'svg');
    const original=await code();
    assert.match(original,/width="1024" height="1024" viewBox="0 0 1024 1024"/);
    const path=buildSmoothRectPath(1024,1024,{d:373,alpha:27,segs:4});
    assert.equal(await sample(),path);
    assert.ok(original.includes('d="'+path+'"'));
    assert.equal(await value('d'),373);
    await edit('d',376.125,'Escape');
    assert.equal(await value('d'),373);
    await edit('d','');
    await edit('d','invalid','blur');
    assert.equal(await code(),original);
    await edit('d','376°');
    assert.equal(await value('d'),373);
    await edit('d','３７６．１２５ px');
    await edit('a','24,5°','blur');
    await edit('t',12.75,'Tab');
    assert.deepEqual(await page.evaluate(()=>[scState.d,scState.alpha,scCurrentOutline().t]),[376.125,24.5,12.75]);
    const adjusted=buildSmoothRectPath(1024,1024,{d:376.125,alpha:24.5,segs:4});
    assert.equal(await sample(),adjusted);
    const direct=await download('#btn-download-sc-svg');
    await click('.sc-studio-actions a[href="#sec-export"]');
    assert.equal(new URL(page.url()).hash,'#sec-export');
    const svg=await format('svg');
    assert.deepEqual(svg,direct);
    assert.ok(svg.data.includes('d="'+adjusted+'"'));
    assert.doesNotMatch(svg.data,/comb|circle|inset|<g\b/);
    for(const fmt of ['css','tailwind']){
      const file=await format(fmt);
      assert.ok(file.data.includes('clip-path: path("'+adjusted+'")'));
      assert.ok(file.data.includes(fmt==='css'?'.continuous-corner {':'@utility continuous-corner {'));
      assert.ok(!file.data.includes('--corner-card-d'));
      await click('#export-include-theme');
      assert.match(await code(),/--corner-card-d/);
      await click('#export-include-theme');
    }
    const react=await format('react');
    assert.match(react.data,/width=1024, height=1024/);
    assert.match(react.data,/"d":376\.125/);
    assert.match(react.data,/"alpha":24\.5/);
    assert.match(react.data,/"capsule":false/);
    const runtime=await download('#export-runtime a');
    assert.equal(runtime.name,'smooth-corner.js');
    assert.ok(runtime.data===await fs.readFile(join(__dirname,'../standalone/smooth-corner.js'),'utf8'),
      'the offline module must match the standalone build');
    await click('[data-efmt="svg"]');
    await click('#sec-export a[href="#sec-corner"]');
    await get('a').press('ArrowRight');
    await frame();
    assert.equal(await value('a'),25);
    // Resume pointer input after off-tick values without changing the regular slider step.
    const rail=get('d'), {width:w,height:h}=await rail.boundingBox();
    const position={x:w*.38,y:h/2};
    await (mobile?rail.tap({position}):rail.click({position}));
    await frame();
    assert.equal(await rail.getAttribute('step'),'1');
    assert.ok(Number.isInteger(await value('d')));
    assert.equal(await value('d'),await page.evaluate(()=>scState.d));
    await edit('a',89);
    assert.equal(await value('a'),45);
    await edit('d',1000);
    assert.equal(await value('d'),512);
    await click('.sc-presets-menu summary');
    await click('[data-preset="icon"]');
    await click('.sc-presets-menu summary');
    assert.equal(await code(),original);
    await edit('t',127.25);
    assert.equal(await page.evaluate(()=>scCurrentOutline().t),127.25);
    await edit('t',16);
    await click('#sc-svg-choice');
    await click('[data-svg-segs="8"]');
    assert.equal(await sample(),buildSmoothRectPath(1024,1024,{d:373,alpha:27,segs:8}));
    assert.equal(await at('[data-preview-segs="8"]').getAttribute('aria-pressed'),'true');
    assert.equal((await download('#btn-download-sc-svg')).data,await code());
    await click('.sc-presets-menu summary');
    await click('[data-preset="icon"]');
    await click('.sc-presets-menu summary');
    assert.equal(await code(),original);
    await click('[data-sview="capsule"]');
    await edit('width','88.5');
    await edit('run','3.125');
    assert.equal(await value('width'),88.5);
    assert.equal(await page.evaluate(()=>scState.straight),3.125);
    await edit('a',10.125);
    assert.equal(await value('a'),10.125);
    assert.equal(await sample(),buildSmoothCapsulePath(88.5,64,{alpha:10.125,segs:4}));
    assert.match(await code(),/viewBox="0 0 88\.5 64"/);
    await edit('a',100);
    assert.ok(Math.abs(await value('a')-Number(await get('a').getAttribute('max')))<1e-5);
    await click('[data-size="wide"]');
    await edit('a',42.125);
    assert.equal(await value('a'),42.125);
    await click('#sc-tb-settings');
    await edit('comb-gain',1.23);
    assert.equal(await value('comb-gain'),123);
    await click('#sc-fp-close');
    // Let the last animation frame finish while the button is still down.
    // A low segment count needs no second paint, but its exporter is still pending.
    if(!mobile){
      await click('.sc-presets-menu summary');
      await click('[data-preset="icon"]');
      await click('.sc-presets-menu summary');
      for(const [view,id] of [['corner','d'],['capsule','width'],['rect','d'],['ramp','a']]){
        await click('[data-sview="'+view+'"]');
        if(view==='capsule')await click('[data-size="compact"]');
        const slider=get(id),before=await code();
        await slider.scrollIntoViewIfNeeded();
        const box=await slider.boundingBox(),y=box.y+box.height/2;
        await page.mouse.move(box.x+box.width*.32,y);
        await page.mouse.down();
        await page.mouse.move(box.x+box.width*(view==='rect'?.45:.6),y,{steps:4});
        await frame();
        await page.mouse.up();
        await frame();
        assert.notEqual(await code(),before,view+' drag did not update export');
        assert.equal(await sample(),await page.evaluate(()=>scShown.path),view);
        assert.equal(await code(),await page.evaluate(()=>scSvgFile().svg),view);
      }
    }
    assert.equal(await page.evaluate(()=>pageCornerCfg.alpha),27,'local edits must not affect global controls');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log(browser.browserType().name(),width,'precision controls, 1024 px icon, capsule and four exports passed');
  } finally {await page.close();}
}

(async()=>{
  const browser=process.env.WEBKIT?await webkit.launch():await chromium.launch({channel:process.env.CHANNEL||'chrome'});
  try { for(const width of [1360,320])await check(browser,width); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
