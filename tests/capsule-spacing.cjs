// Reserve room for the text itself. Equal CSS padding alone cannot catch
// a centred label overflowing its grid cell, or an inset toolbar face.
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium,webkit,firefox}=require('playwright');

function inspect() {
  const problems=[];
  let measured=0;
  const sels=[
    '.contrast-pill','.contrast-sample','.info-status-pill','.fsm-node',
    '#export-fmt-seg button','#export-svg-segs button','#export-art button',
    '#motion-preset-seg button','#a11y-roving-seg button','#metric-demo-seg button',
    '#sc-zoom-reset .ds-tool-face','#sc-float-pop .sc-fp-seg button','#pdf-zoom-host .ds-select-btn',
    '.sc-edit-actions .ds-btn','.proof-shortcuts .ds-btn','.wb-titlebar .ds-btn',
    '#settings-popover .set-seg-compact > button'
  ];
  for(const el of document.querySelectorAll(sels.join(','))) {
    const box=el.getBoundingClientRect();
    if(!box.width)continue;
    const rects=[], walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    const range=document.createRange();
    for(let node; (node=walker.nextNode());) {
      if(!node.textContent.trim()||node.parentElement.closest('svg,.sr-only'))continue;
      range.selectNodeContents(node);
      rects.push(...Array.from(range.getClientRects()).filter(rect=>rect.width>0));
    }
    if(!rects.length)continue;
    measured++;
    const left=Math.min(...rects.map(rect=>rect.left))-box.left;
    const right=box.right-Math.max(...rects.map(rect=>rect.right));
    const min=el.matches('.contrast-pill,.info-status-pill,.fsm-node')
      ? Math.max(8,parseFloat(getComputedStyle(el).fontSize)*.75) : 8;
    if(Math.min(left,right)<min-.2 || el.scrollWidth>el.clientWidth+1)
      problems.push([el.closest('[id]')?.id,el.textContent.trim(),left,right,min]);
  }
  const table=document.querySelector('#contrast-tbody');
  for(const el of document.querySelectorAll('.contrast-table,#async-fsm-bar,#export-art,#motion-preset-seg,#export-fmt-seg,.sc-zoom,.sc-fp-seg')) {
    const box=el.getBoundingClientRect();
    if(!box.width||box.left<-.5||box.right>innerWidth+.5||el.scrollWidth>el.clientWidth+1)
      problems.push([el.id||el.className,'overflow or hidden',box.x,box.width,el.scrollWidth]);
  }
  const rows=id=>{
    const btns=document.querySelectorAll('#'+id+' button');
    const tops=Array.from(btns,btn=>btn.offsetTop);
    return [...new Set(tops)].map(y=>tops.filter(t=>t===y).length);
  };
  return {problems,measured,grades:table.querySelectorAll('.contrast-pill').length,
    formats:rows('export-fmt-seg'),motion:rows('motion-preset-seg'),
    zoom:document.querySelector('#sc-zoom-reset').textContent.trim()};
}

(async()=>{
  const browser=process.env.WEBKIT?await webkit.launch():process.env.FIREFOX?await firefox.launch():
    await chromium.launch({channel:process.env.CHANNEL||'chrome'});
  try {
    const page=await browser.newPage({viewport:{width:320,height:900},hasTouch:true,reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route(/^https?:/,route=>route.abort());
    await page.goto(pathToFileURL(join(__dirname,'../specimen.html')).href);
    await page.waitForSelector('html[data-page-ready]');
    await page.evaluate(async()=>{
      await document.fonts.ready;
      for(const el of document.querySelectorAll('details:not(.ds-select)'))el.open=true;
      document.querySelector('[data-mpreset=std]').click();
      document.querySelector('#sc-mode [data-mode=analysis]').click();
      document.querySelector('#sc-tb-settings').click();
      document.querySelector('#sc-color-seg [data-cmode=pieces]').click();
      zoomScCamera(100);
      toggleSettings(true,'corners');
    });
    let total=0;
    for(const enlarged of [false,true]) {
      if(enlarged) {
        await page.addStyleTag({content:':root{--type-note:16px!important;--type-sm:16px!important;--type-caption:14px!important}'});
        await page.evaluate(()=>{setTheme('studio-dark');setPageCorner({buttonShape:'capsule'});});
      }
      for(const width of [320,328,329,350,390,424,425,481,768,1280]) {
        await page.setViewportSize({width,height:900});
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
        const result=await page.evaluate(inspect);
        const context=JSON.stringify({width,enlarged,...result});
        assert.deepEqual(result.problems,[],context);
        assert.ok(result.grades>=7&&result.measured>=30,context);
        assert.equal(result.zoom,'1200%',context);
        if(width===320) {
          assert.deepEqual(result.formats,[2,2],context);
          assert.deepEqual(result.motion,enlarged?[2,2,1]:[3,2],context);
        }
        if(width===1280)assert.deepEqual(result.formats,[4],context);
        total+=result.measured;
      }
    }
    assert.deepEqual(errors,[]);
    console.log(browser.browserType().name(),total,'text clearances checked at 10 widths and 2 type scales');
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
