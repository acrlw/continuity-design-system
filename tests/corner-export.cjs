// Local edits, the visual proof, copied code and downloaded assets must describe the same shape.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {join} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium,webkit} = require('playwright');

async function check(browser,width) {
  const {buildSmoothRectPath,buildSmoothCapsulePath}=await import('../src/smooth-corner.js');
  const mobile=width<600;
  const page=await browser.newPage({viewport:{width,height:840},deviceScaleFactor:mobile?1:2,hasTouch:mobile,reducedMotion:'reduce'});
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
  const sample=()=>at('#export-outline path').first().getAttribute('d');
  const edit=async(id,number,action='Enter')=>{
    const out=get(id+'-val'),input=get(id+'-input');
    const plain=()=>out.evaluate(el=>{
      const button=el.closest('button'),style=getComputedStyle(button);
      return style.textAlign==='right'&&style.backgroundColor==='rgba(0, 0, 0, 0)'&&
        style.visibility==='visible'&&!button.closest('.ds-input-wrap')&&
        !button.parentElement.querySelector('.sc-value-field:not([hidden])');
    });
    assert.ok(await plain(),id+' should show a plain right-aligned value');
    const before=(await get(id).boundingBox()).width;
    await (mobile?out.tap():out.click());
    assert.ok(await out.isHidden(),id+' should show only one value while editing');
    assert.ok(await input.evaluate(el=>el===document.activeElement && el.selectionEnd===el.value.length));
    assert.ok(await input.evaluate(el=>{
      const field=el.closest('.ds-input-wrap.sc-active');
      const g=field?._scGeometry;
      return g?.d>0&&!g.cap&&field.querySelector(':scope > .sc-ring')&&getComputedStyle(el).boxShadow==='none';
    }),id+' uses the continuous input surface');
    assert.equal((await get(id).boundingBox()).width,before,'editing must not move the slider');
    await input.fill(String(number));
    if(action==='blur')await input.blur();
    else await input.press(action);
    await frame();
    assert.ok(!await input.isVisible()&&await plain(),id+' should return to the plain value after '+action);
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
    assert.deepEqual(await page.evaluate(()=>['.corner-studio','.export-head','#surface-proof','.elev-grid']
      .map(s=>document.querySelector(s).closest('section').id)),['sec-corner','sec-export','sec-ui','sec-motion']);
    assert.equal(await at('#sc-view-seg .active[data-sview]').getAttribute('data-sview'),'rect');
    assert.equal(await at('#export-fmt-seg .active').getAttribute('data-efmt'),'svg');
    // The menu must end at a row boundary, including with an inset
    // scrollbar. Compare the first AND last visible highlight to the frame.
    await click('#sc-law-host button');
    const menu=at('#ds-select-portal');
    for(const key of ['Home','End']){
      await menu.press(key);
      await frame();
      const bounds=await menu.evaluate(host=>{
        const view=host.querySelector('.ds-menu-scroll');
        const frame=host.getBoundingClientRect(),box=view.getBoundingClientRect();
        const rows=[...view.children].filter(el=>{
          const rect=el.getBoundingClientRect();
          return rect.bottom>box.top+.1 && rect.top<box.bottom-.1;
        });
        const first=rows[0],last=rows.at(-1),a=first.getBoundingClientRect(),b=last.getBoundingClientRect();
        const {gap,d,degree}=host._scGeometry;
        return {gap,frame:[frame.x,frame.y,frame.width],focusEdge:host.dataset.focusEdge,
          edges:[a.top-frame.top,frame.bottom-b.bottom,a.left-frame.left,frame.right-b.right],
          nested:[first,last].every(el=>{
            const g=el._scGeometry;
            return g.t===gap&&g.degree===degree&&Math.abs(g.d+g.t-d)<.001;
          })};
      });
      if(!mobile){
        assert.ok(bounds.frame.every(Number.isInteger),'the menu mask must start and end on whole CSS pixels');
        assert.ok(['area','mask'].includes(bounds.focusEdge),'menu focus must use the same mask grid');
      }
      assert.ok(bounds.nested&&bounds.edges.every(n=>Math.abs(n-bounds.gap)<.1),key+' '+JSON.stringify(bounds));
    }
    await at('#ds-select-scroll').evaluate(view=>{view.scrollTop=12;});
    await frame();
    assert.ok(await menu.evaluate(host=>{
      const g=host._scGeometry,view=host.firstElementChild,option=view.firstElementChild._scGeometry;
      const path=controlSurfacePath(option.w,g.h-2*g.gap,option.d,option,false,option.t);
      const style=document.createElement('span').style;
      style.clipPath='path("'+smoothDisplayPath(path)+'")';
      // A native scrollbar may add one subpath outside the option itself.
      return !!style.clipPath&&view.style.clipPath.startsWith(style.clipPath.split('Z')[0]);
    }),'clipped highlights use the option’s own degree and offset');
    await menu.press('Escape');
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
    assert.ok(await get('undo').isDisabled(),'abandoned edits must not create undo entries');
    await edit('d',443.12345);
    assert.ok(await get('d-val').evaluate(out=>[out.parentElement,out.closest('.slider-row')]
      .every(el=>el.scrollWidth<=el.clientWidth)),'the focused readout and its row must fit the grid');
    await get('d-val').locator('..').press('Control+z');
    await frame();
    assert.equal(await value('d'),373);
    assert.ok(await get('undo').isDisabled());
    // A clean preview must not create hover targets or change exported geometry.
    const modes=at('#sc-mode button');
    const setMode=name=>click('#sc-mode [data-mode="'+name+'"]');
    assert.equal(await modes.first().getAttribute('aria-pressed'),'true');
    assert.equal(await at('#corner-svg .sc-edge').count(),1);
    assert.equal(await at('#corner-svg :is(.comb-teeth,[data-sc-inset],[data-sc-pick])').count(),0);
    assert.ok(await get('t-row').isHidden());
    await modes.first().press('ArrowRight');
    await frame();
    assert.equal(await modes.last().getAttribute('aria-pressed'),'true');
    assert.ok(await get('t-row').isVisible());
    assert.equal(await code(),original);
    await edit('d','３７６．１２５ px');
    await edit('a','24,5°','blur');
    await edit('t',12.75,'Tab');
    assert.deepEqual(await page.evaluate(()=>[scState.d,scState.alpha,scCurrentOutline().t]),[376.125,24.5,12.75]);
    const adjusted=buildSmoothRectPath(1024,1024,{d:376.125,alpha:24.5,segs:4});
    assert.equal(await sample(),adjusted);
    const local=await page.evaluate(()=>JSON.stringify(pageCornerCfg));
    await click('#sc-undo');
    assert.deepEqual(await page.evaluate(()=>[scState.d,scState.alpha,scCurrentOutline().t]),[376.125,24.5,16]);
    await edit('t',12.75);
    await click('#sc-models-toggle');
    await click('[data-model="1x6"]');
    await click('#sc-svg-choice');
    assert.ok(await get('fit-grid').isHidden() && await get('fit-panel').isVisible());
    assert.equal(await get('models-toggle').getAttribute('aria-expanded'),'false');
    await click('[data-sfit="pure"]');
    await click('[data-ssegs="8"]');
    await click('[data-nest="scaled"]');
    const svg8=await code();
    await click('#sc-models-toggle');
    assert.equal(await at('#sc-fit-grid .active').getAttribute('data-model'),'1x6');
    assert.ok(await get('fit-panel').isHidden());
    await click('#sc-svg-choice');
    assert.equal(await code(),svg8);
    await at('[data-ssegs="8"]').press('Escape');
    assert.ok(await get('fit-panel').isHidden()&&await get('svg-choice').evaluate(el=>el===document.activeElement));
    await click('#sc-tb-inner');
    assert.ok(await get('nest-row').isHidden() && await get('t-row').isHidden());
    await click('#sc-reset');
    assert.equal(await code(),original);
    assert.equal((await download('#btn-download-sc-svg')).data,original);
    assert.equal(await get('models-toggle').getAttribute('aria-pressed'),'true');
    assert.ok(await get('fit-grid').isHidden() && await get('fit-panel').isHidden());
    assert.ok(await get('nest-row').isHidden() && await get('t-row').isHidden());
    assert.equal(await page.evaluate(()=>JSON.stringify(pageCornerCfg)),local);
    await click('#sc-undo');
    assert.equal(await code(),svg8);
    assert.ok(await get('nest-row').isHidden());
    await click('#sc-reset');
    await setMode('analysis');
    await edit('d',376.125);
    await edit('a',24.5);
    await edit('t',12.75);
    const direct=await download('#btn-download-sc-svg');
    await click('.sc-studio-actions a[href="#sec-export"]');
    assert.equal(new URL(page.url()).hash,'#sec-export');
    const svg=await format('svg');
    assert.deepEqual(svg,direct);
    assert.ok(svg.data.includes('d="'+adjusted+'"'));
    assert.equal(svg.name,'icon-1024x1024.svg');
    assert.match(svg.data,/fill="#ffffff"/);
    assert.doesNotMatch(svg.data,/comb|circle|inset/);
    const mark=await fs.readFile(join(__dirname,'../assets/mark.svg'),'utf8');
    for(const [attr] of mark.matchAll(/<path [^>]+\/>/g))assert.ok(svg.data.includes(attr));
    for(const style of ['grid','plain','icon']){
      await click('[data-art="'+style+'"]');
      assert.equal(await at('#export-art [aria-pressed="true"]').getAttribute('data-art'),style);
      assert.equal(await sample(),adjusted);
      const action=style==='icon'?'下载图标 SVG':style==='grid'?'下载网格 SVG':'下载 SVG';
      assert.equal((await at('#btn-download-sc-svg').innerText()).trim(),action);
      const art=await format('svg');
      assert.deepEqual(art,await download('#btn-download-sc-svg'));
      await click('#btn-copy-sc-svg');
      assert.equal(await page.evaluate(()=>window.testClipboard),art.data);
      assert.ok(await page.evaluate(code=>{
        const doc=new DOMParser().parseFromString(code,'image/svg+xml');
        const elements=root=>Array.from(root.querySelectorAll('*'),el=>[el.localName,
          ...el.getAttributeNames().map(n=>[n,el.getAttribute(n)])]);
        return !doc.querySelector('parsererror')&&JSON.stringify(elements(doc.documentElement))===
          JSON.stringify(elements(document.querySelector('#export-outline')));
      },art.data),'SVG preview must match downloaded layers');
      if(style==='grid'){
        assert.equal(art.name,'icon-grid-1024x1024.svg');
        assert.equal(await at('#export-outline #artwork circle').count(),3);
        assert.equal(await at('#export-outline #keylines circle').count(),3);
        assert.match(art.data,/clip-path="url\(#icon-mask\)"/);
      }else if(style==='plain'){
        assert.equal(art.name,'corner-1024x1024.svg');
        assert.equal(await at('#export-outline > path:only-child').count(),1);
        assert.doesNotMatch(art.data,/comb|circle|inset|<g\b/);
      }else assert.deepEqual(art,svg);
    }
    for(const fmt of ['css','tailwind']){
      const file=await format(fmt);
      assert.ok(await at('#export-art').isHidden());
      assert.equal(await at('#export-outline > path:only-child').count(),1);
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
    assert.equal(await at('[data-ssegs="8"]').getAttribute('aria-pressed'),'true');
    assert.equal((await download('#btn-download-sc-svg')).data,await code());
    await click('.sc-presets-menu summary');
    await click('[data-preset="icon"]');
    await click('.sc-presets-menu summary');
    assert.equal(await code(),original);
    await click('[data-sview="capsule"]');
    assert.ok(await at('#export-art').isHidden());
    assert.doesNotMatch(await code(),/circle|<g\b/);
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
        await click('#sc-undo');
        assert.equal(await code(),before,view+' drag is a single undo step');
      }
    }
    // Inspection is opt-in. Hidden layers must not leave a live pick target or a default dot.
    await click('#sc-reset');
    await setMode('analysis');
    const markers='#sc-station-layer > *,#sc-chart-station > *,#sc-hover-layer > *';
    assert.equal(await at(markers).count(),0);
    await get('kappa-svg').press('ArrowRight');
    await get('kappa-svg').press('Enter');
    assert.ok(await at(markers).count()>0);
    await setMode('outline');
    assert.equal(await get('tb-outline').getAttribute('aria-pressed'),'true');
    assert.equal(await code(),original);
    for(const view of ['rect','corner','capsule','ramp']){
      await click('[data-sview="'+view+'"]');
      const edge=at('#corner-svg .sc-edge');
      assert.equal(await edge.count(),1);
      assert.ok(await edge.evaluate((el,view)=>{
        const css=getComputedStyle(el);
        return css.strokeWidth==='1.5px'&&css.vectorEffect==='non-scaling-stroke'&&
          el.getTotalLength()>0&&el.getAttribute('d').match(/M/g).length===1&&
          (!['rect','capsule'].includes(view)||el.getAttribute('d')===scShown.displayPath);
      },view),view+' has one continuous stroke');
      assert.equal(await at('#corner-svg :is([data-sc-pick],.piece-outline:visible,.comb-teeth,[data-sc-inset],text,.sc-knots-layer > *)').count(),0);
      assert.equal(await get('kappa-svg').getAttribute('aria-disabled'),'true');
      const point=await edge.evaluate(el=>{
        const p=el.getPointAtLength(el.getTotalLength()*.125).matrixTransform(el.getScreenCTM());
        return [p.x,p.y];
      });
      await page.mouse.move(...point);
      if(!mobile)await page.mouse.click(...point);
      await get('kappa-svg').evaluate(el=>el.dispatchEvent(new PointerEvent('pointermove',{clientX:100})));
      await frame();
      assert.equal(await at(markers).count(),0);
      assert.equal(await at('#corner-svg .is-highlight').count(),0);
    }
    await click('[data-sview="rect"]');
    await edit('d',382.5);
    await setMode('analysis');
    assert.equal(await value('d'),382.5,'restoring layers must keep the new geometry');
    assert.ok(await at('#corner-svg [data-sc-pick]').count()>0);
    await get('kappa-svg').press('Home');
    assert.ok(await at(markers).count()>0);
    await click('#sc-tb-inner');
    await click('#sc-tb-comb');
    await click('#sc-tb-settings');
    await click('#sc-knots');
    assert.equal(await at(markers).count(),0);
    assert.equal(await get('tb-outline').getAttribute('aria-pressed'),'true');
    assert.equal(await at('#corner-svg [data-sc-pick]').count(),0);
    await click('#sc-fp-close');
    await click('#sc-undo');
    assert.equal(await get('tb-outline').getAttribute('aria-pressed'),'false');
    const settings=await page.evaluate(()=>scLayerValues(scState));
    await setMode('outline');
    await setMode('analysis');
    assert.deepEqual(await page.evaluate(()=>scLayerValues(scState)),settings);
    assert.equal(await page.evaluate(()=>pageCornerCfg.alpha),27,'local edits must not affect global controls');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log(browser.browserType().name(),width,'precision, inspection, icon templates, capsule and four exports passed');
  } finally {await page.close();}
}

(async()=>{
  const browser=process.env.WEBKIT?await webkit.launch():await chromium.launch({channel:process.env.CHANNEL||'chrome'});
  try { for(const width of [1360,320])await check(browser,width); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
