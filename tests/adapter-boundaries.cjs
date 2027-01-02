// Use rendered pixels for the focus stroke, and DOM measurements for layout.
// Every theme must be independent of the theme that happens to contain it.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { readFileSync } = require('node:fs');
const { chromium, firefox, webkit } = require('playwright');
const { buildSync } = require('esbuild');
const project = name => resolve(__dirname, '..', name);
const { themes } = require('../spec.json');

// Load modules and JSON the way a browser does, without a build tool or a
// server. Intercept every request so a missing relative import fails locally.
async function checkNativeModules(browser) {
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.route('**/*',route=>{
      const {origin,pathname}=new URL(route.request().url());
      if(origin!=='http://continuity.test')return route.abort();
      if(pathname==='/')return route.fulfill({contentType:'text/html',body:
        '<!doctype html><link rel="stylesheet" href="/templates/base.css">'+
        '<main><button class="ds-btn">Next</button><div class="ds-toolbar">'+
        '<button aria-pressed="true">A</button><button>B</button></div></main><div id="layer"></div>'});
      if(!/^\/(src|templates)\/([\w-]+\/)*[\w.-]+\.(js|json|css)$/.test(pathname))return route.abort();
      return route.fulfill({path:project(pathname.slice(1))});
    });
    await page.goto('http://continuity.test/');
    await checkMathTemplate(page);
    const state=await page.evaluate(async()=>{
      const [{bindContinuousUI},{bindSelectionMotion},{createCornerLayer}]=await Promise.all([
        import('/src/continuous-ui.js'),import('/templates/motion.js'),import('/src/batch.js')
      ]);
      const main=document.querySelector('main'),button=main.firstElementChild;
      Object.defineProperty(button,'computedStyleMap',{value:undefined});
      const ui=bindContinuousUI(main);
      const motion=bindSelectionMotion(main.lastElementChild,{outline:ui.outline});
      const host=document.querySelector('#layer'),layer=createCornerLayer(host,{backend:'area'});
      layer.draw([{w:64,h:32,d:12}],{width:64,height:32,dpr:1});
      button.style.height='58px';
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      const result=[button.classList.contains('sc-active'),button.offsetHeight,layer.info().tiles];
      layer.destroy();
      motion.destroy();
      ui.destroy();
      return [...result,host.childElementCount,button.classList.contains('sc-active')];
    });
    assert.deepEqual(state,[true,58,1,0,false]);
    assert.deepEqual(errors,[]);
  } finally {await page.close();}
}

async function checkMathTemplate(page) {
  const result=await page.evaluate(async()=>{
    const {renderAllLatex,renderLatexToMathML:math}=await import('/templates/latex-math.js');
    const tex=String.raw`\text{for {all} }x \notin \{A \cup B \cap C\}`;
    const host=document.createElement('span');
    host.dataset.tex=tex;
    document.body.appendChild(host);
    renderAllLatex(document);
    renderAllLatex(document);
    const root=math(String.raw`\sqrt[n+1]{.5} + \sqrt{x}`);
    const scripts=math(String.raw`\boldsymbol{\alpha} _ {2} ^ {\mathrm{out}}`);
    const result={
      text:host.querySelector('mtext').textContent,
      annotations:[...host.querySelectorAll('semantics > annotation[encoding="application/x-tex"]')].map(el=>el.textContent===tex),
      operators:[...host.querySelectorAll('mo')].map(el=>el.textContent),
      radical:[...root.querySelector('mroot').children].map(el=>[el.localName,el.textContent]),
      square:root.querySelector('msqrt').textContent,
      scripts:[...scripts.querySelector('msubsup').children].map(el=>el.textContent)
    };
    host.remove();
    return result;
  });
  assert.deepEqual(result,{text:'for all ',annotations:[true],operators:['∉','{','∪','∩','}'],
    radical:[['mn','.5'],['mrow','n+1']],square:'x',scripts:['𝛂','2','out']});
}

async function verifyThemes(page) {
  const values = await page.evaluate(ids => {
    const outer=document.createElement('div'),inner=document.createElement('div');
    document.body.append(outer);
    outer.append(inner);
    outer.style.setProperty('--control-h','47px');
    outer.style.setProperty('--font-ui','Custom');
    const read=el=>{
      const css=getComputedStyle(el);
      const get=name=>css.getPropertyValue('--'+name).replace(/\s+/g,'').toLowerCase();
      return ['bg-page','surface','surface-subtle','surface-soft','surface-hover',
        'ink-primary','ink-secondary','ink-tertiary','ink-note','border-hairline','border-strong',
        'accent','accent-ink','accent-soft','accent-hover','accent-fg','accent-press','success',
        'warning','danger','success-fg','warning-fg','danger-fg','danger-ink','danger-hover','danger-press',
        'viz-1','viz-2','viz-3','viz-4','viz-5','viz-6',
        'prof-obs','prof-policy','prof-physics','prof-sync','prof-hotspot','prof-idle',
        'scroll-thumb','scroll-thumb-hover','control-h','font-ui'].map(get).concat(css.colorScheme);
    };
    const rows=[];
    for(const parent of ids) {
      outer.dataset.theme=parent;
      inner.removeAttribute('data-theme');
      const inherited=read(inner);
      const children=ids.map(id=>{inner.dataset.theme=id; return read(inner)});
      rows.push({parent,inherited,children});
    }
    outer.remove();
    return rows;
  }, Object.keys(themes));
  const normalize=value=>value.replace(/\s+/g,'').toLowerCase();
  for(const {parent,inherited,children} of values) {
    const expected=Object.values(themes[parent].color).flatMap(group=>Object.values(group)).map(normalize);
    assert.deepEqual(inherited.slice(0,38),expected,parent);
    assert.deepEqual(inherited.slice(-3),['47px','custom',parent==='studio-dark'?'dark':'light']);
    for(const [i,row] of values.entries()) assert.deepEqual(children[i],row.inherited,parent+' > '+row.parent);
  }
}

async function layout(page) {
  return page.evaluate(()=>Array.from(document.querySelectorAll('[data-probe]'),el=>{
    const {x,y,width,height}=el.getBoundingClientRect();
    return [el.id,x,y,width,height];
  }));
}

// Sample the top centre where coverage is uniform. Both the top and the
// bottom of the 2 px inner line must be surrounded by the button's fill.
async function focusPixels(page, target) {
  const button=page.locator(target);
  await button.focus();
  assert.ok(await button.evaluate(el=>el.matches(':focus-visible')&&el.querySelector('[data-smooth-outline]')!==null));
  const png=await button.screenshot({scale:'css'});
  const rows=await page.evaluate(async data=>{
    const img=new Image();
    img.src='data:image/png;base64,'+data;
    await img.decode();
    const ctx=document.createElement('canvas').getContext('2d');
    ctx.drawImage(img,0,0);
    return Array.from({length:6},(_,i)=>Array.from(ctx.getImageData(img.width>>1,i,1,1).data).slice(0,3));
  },png.toString('base64'));
  const near=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<=4);
  assert.ok(near(rows[0],rows[1])&&near(rows[2],rows[3])&&near(rows[0],rows[4])&&
    near(rows[4],rows[5])&&rows[0].some((v,i)=>Math.abs(v-rows[2][i])>=90), target+' '+JSON.stringify(rows));
}

// A second clip using the height of the hit box can stretch a 2 px end cap
// into a long ellipse. Compare ink at 4 px and 32 px from the start.
async function checkRangeCap(page) {
  const input=page.locator('#bare');
  const png=await input.screenshot({scale:'css'});
  const ink=await page.evaluate(async data=>{
    const image=new Image();
    image.src='data:image/png;base64,'+data;
    await image.decode();
    const canvas=document.createElement('canvas');
    canvas.width=image.width;
    canvas.height=image.height;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,0,0);
    return [4,32].map(x=>{
      const line=ctx.getImageData(x,0,1,image.height).data;
      let total=0;
      for(let i=0;i<line.length;i+=4)total+=1-line[i]/255;
      return total;
    });
  },png.toString('base64'));
  assert.ok(ink[1]>3.8 && Math.abs(ink[0]-ink[1])<.12,'range cap '+ink.join(', '));
}

// Compare the actual clip path, not just an inherited number. Wrapping can
// move the adjacent edges while the nested box keeps the same height.
async function checkInsetBindings(browser, lite) {
  const full=await import('continuity-design-system');
  const page=await browser.newPage({reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.setContent(`<!doctype html><style>
      *{box-sizing:border-box} #notice{width:360px;padding:8px;display:flex;flex-wrap:wrap;gap:8px}
      #notice span{flex:1 1 200px} #action{flex:1 1 80px}
      button{border:0;padding:0;height:44px} #shell{width:320px;padding:5px}
      #row{display:grid;padding:3px} .actions{display:flex;justify-content:flex-end}
      #dialog{width:340px;padding:14px} #dialog button{height:32px;width:72px}
    </style><div id="notice" data-continuous="24">
      <span>Archive this experiment</span><button id="action" data-continuous="inset">Undo</button>
    </div><div id="shell" data-continuous="26"><div id="row" data-continuous="inset">
      <div class="actions"><button id="inner" data-continuous="inset">Continue</button></div></div></div>
      <div id="dialog" data-continuous="30"><header><div class="actions">
        <button id="close" data-continuous="inset">Close</button></div></header></div>`);
    if(lite) {
      const bundle=buildSync({stdin:{contents:"export {bindContinuousUI} from 'continuity-design-system/lite/ui'",
        resolveDir:project('.')},bundle:true,write:false,format:'iife',globalName:'ContinuityUI'});
      await page.addScriptTag({content:bundle.outputFiles[0].text});
    } else await page.addScriptTag({path:project('src/continuous-ui.global.js')});
    await page.evaluate(()=>{ window.ui=ContinuityUI.bindContinuousUI(document,{degree:3,pixelCoverage:false}); });
    const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const verify=async (id, d, t=0)=>{
      const [w,h]=await page.locator('#'+id).evaluate(el=>[el.offsetWidth,el.offsetHeight]);
      const path=t?full.buildExactOffsetRectPath(w+2*t,h+2*t,t,d):full.buildSmoothRectPath(w,h,{d});
      assert.ok(await page.evaluate(({id,path})=>{
        const reference=document.createElement('div');
        reference.style.clipPath='path("'+path+'")';
        return !!reference.style.clipPath && reference.style.clipPath===document.getElementById(id).style.clipPath;
      },{id,path}),(lite?'lite':'full')+' '+id+' '+w+'×'+h+' d='+d+' t='+t);
    };
    await settle();
    await verify('action',24,8);
    await verify('row',26,5);
    await verify('inner',26,8);
    await verify('close',30,14);
    // Only the ancestor changes size. A layout wrapper must not interrupt
    // resize invalidation, nor may an inset cross a separate control.
    await page.evaluate(()=>document.getElementById('dialog').style.paddingBlock='20px');
    await settle();
    await verify('close',12);
    await page.evaluate(()=>document.getElementById('dialog').style.paddingBlock='');
    await settle();
    await verify('close',30,14);
    await page.evaluate(()=>document.querySelector('#dialog header').dataset.continuous='capsule');
    await settle();
    await verify('close',12);
    await page.evaluate(()=>document.querySelector('#dialog header').removeAttribute('data-continuous'));
    await settle();
    await verify('close',30,14);
    await page.evaluate(()=>document.getElementById('notice').style.width='240px');
    await settle();
    assert.equal((await page.locator('#action').boundingBox()).width,224);
    await verify('action',24,8);
    // Unequal or unsafe insets fall back to the child's independent profile.
    await page.evaluate(()=>document.getElementById('notice').style.paddingInline='12px');
    await settle();
    await verify('action',12);
    await page.evaluate(()=>{
      const parent=document.getElementById('notice');
      parent.style.paddingInline='';
      parent.dataset.continuous='10';
    });
    await settle();
    await verify('action',12);
    for(const invalid of [{law:lite?'exp-soft':'typo'},{segs:.25},{degree:2},{pieces:8},{d:NaN}]) {
      await assert.rejects(page.evaluate(data=>ui.refresh(data),invalid));
      await assert.rejects(page.evaluate(data=>{ContinuityUI.bindContinuousUI(document,data)},invalid));
      await page.evaluate(()=>ui.refresh());
      await verify('inner',26,8);
    }
    await page.evaluate(()=>ui.refresh({degree:7,pieces:2}));
    for(const id of ['shell','row','inner'])assert.equal(await page.locator('#'+id).getAttribute('data-sc-degree'),'7');
    await page.evaluate(()=>ui.destroy());
    assert.equal(await page.locator('.sc-active,[data-smooth-outline]').count(),0);
    assert.deepEqual(errors,[]);
  } finally { await page.close() }
}

async function check(browser, dpr) {
  const page=await browser.newPage({deviceScaleFactor:dpr,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(4500);
  try {
    await page.setContent(`<!doctype html><style>body{margin:16px}main{display:grid;gap:8px;width:300px}
      .actions{display:flex;gap:8px}#card{line-height:22px}
      #primary,#danger,#tab{width:132px;height:40px}</style>
      <main>
        <button data-probe id="primary" class="ds-btn ds-btn-primary">Apply</button>
        <button data-probe id="danger" class="ds-btn ds-btn-danger">Delete</button>
        <button data-probe id="tab" role="tab" aria-selected="true">Current</button>
        <div class="actions"><button data-probe id="auto" class="ds-btn">继续</button>
          <button data-probe id="next" class="ds-btn ds-btn-sm">Next</button></div>
        <div data-probe class="ds-card" id="card"><span id="text" data-probe>Settings</span></div>
        <div id="host" data-probe><input type="range" class="ds-range" id="bare" value="40"></div>
        <span class="ct-rail" id="rail"><input type="range" class="ds-range" id="owned" value="40"></span>
        <p data-probe id="last">Keep this sibling</p>
      </main>`);
    await page.addStyleTag({path:project('templates/base.css')});
    await page.addScriptTag({path:project('src/continuous-ui.global.js')});
    if(dpr===1) await verifyThemes(page);
    const before=await layout(page);
    const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await page.evaluate(()=>{window.ui=ContinuityUI.bindContinuousUI(document)});
    await settle();
    assert.deepEqual(await layout(page),before,'enhance');
    if(dpr===1) await checkRangeCap(page);
    await page.keyboard.press('Tab');
    if(dpr===1) {
      for(const pixelCoverage of [true,false]) {
        await page.evaluate(value=>ui.refresh({pixelCoverage:value}),pixelCoverage);
        for(const theme of ['apple-porcelain','studio-dark']) {
          await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
          await settle();
          for(const target of ['#primary','#danger','#tab'])await focusPixels(page,target);
        }
      }
    }
    for(const [input,host] of [['bare','host'],['owned','rail']]) {
      const el=page.locator('#'+input);
      await el.focus();
      const state=await el.evaluate(e=>{
        const parent=e.parentElement;
        const wrapper=parent.classList.contains('ct-rail');
        const surface=wrapper?parent:e;
        const ring=surface.style.getPropertyValue('--ct-focus-ring');
        const css=getComputedStyle(e);
        return [parent.id,e.matches(':focus-visible'),css.outlineStyle,ring.includes('image/svg+xml'),
          wrapper?getComputedStyle(parent,'::after').content!=='none':css.backgroundImage.includes('image/svg+xml')];
      });
      assert.deepEqual(state,[host,true,'none',true,true]);
      await el.evaluate(e=>{e.min='10';e.max='90';e.value='30';e.dispatchEvent(new Event('input'))});
      const percentage=()=>el.evaluate(e=>e.parentElement.classList.contains('ct-rail')
        ?e.parentElement.style.getPropertyValue('--ct-value')
        :decodeURIComponent(e.style.getPropertyValue('--ct-range-image')).match(/offset="([^"]+)/)?.[1]);
      assert.equal(await percentage(),'25%');
      await el.evaluate(e=>{e.value='70';ui.refresh()});
      assert.equal(await percentage(),'75%');
      await el.evaluate(e=>{e.max='110';e.disabled=true});
      assert.equal(await percentage(),'60%');
      await page.evaluate(([id,owner])=>{
        window.detached=document.getElementById(id);
        document.getElementById(owner).removeChild(detached);
      },[input,host]);
      await settle();
      assert.ok(await page.evaluate(owner=>!detached.hasAttribute('data-ct-bound')&&!detached.style.getPropertyValue('--ct-range-image')
        &&!document.getElementById(owner).hasAttribute('data-ct-bound'),host));
      await page.evaluate(owner=>{detached.disabled=false;document.getElementById(owner).append(detached)},host);
      await settle();
      assert.equal(await percentage(),'60%');
    }
    assert.deepEqual(await layout(page),before,'remount');
    if(browser.browserType()===chromium && dpr===1) {
      await page.emulateMedia({forcedColors:'active'});
      await page.waitForSelector('#primary:not(.sc-active)');
      await page.locator('#primary').focus();
      assert.equal(await page.locator('#primary').evaluate(el=>getComputedStyle(el).outlineStyle),'solid');
      await page.emulateMedia({forcedColors:'none'});
      await page.waitForSelector('#primary.sc-active');
    }
    await page.evaluate(()=>ui.destroy());
    assert.deepEqual(await layout(page),before,'destroy');
    assert.equal(await page.locator('[data-ct-bound],.sc-active,[data-smooth-outline],[style*="--ct-range-image"]').count(),0);
    assert.deepEqual(errors,[]);
    if(dpr===1) {
      const specimen=readFileSync(project('specimen.html'),'utf8');
      await page.setContent('<!doctype html><body></body>');
      await page.addStyleTag({content:specimen.match(/<style[^>]*>([\s\S]*?)<\/style>/)[1]});
      await verifyThemes(page);
    }
  } finally { await page.close() }
}

(async()=>{
  const engine=process.env.FIREFOX?firefox:process.env.WEBKIT?webkit:chromium;
  const browser=await engine.launch(engine===chromium?{channel:process.env.CHANNEL||'chrome'}:{});
  try {
    await checkNativeModules(browser);
    for(const lite of [false,true]) await checkInsetBindings(browser,lite);
    for(const dpr of [1,1.25,2])await check(browser,dpr);
    console.log(engine.name(),'adapter lifecycle, stable layout, keyboard focus and 8 × 8 theme boundaries passed.');
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
