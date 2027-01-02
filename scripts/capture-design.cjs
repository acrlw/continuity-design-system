// Read the global runtime defaults, including theme-specific contrast adjustments.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
const path=require('node:path');
process.chdir(path.join(__dirname,'..'));
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
(async()=>{
  const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'no-preference'});
    await page.route(/^https?:/,r=>r.abort());
    await page.goto(pathToFileURL(path.resolve('specimen.html')).href);
    await page.waitForSelector('html[data-page-ready]');
    await page.evaluate(()=>document.fonts.ready);
    const data=await page.evaluate(()=>{
      const unwrap=obj=>Object.fromEntries(Object.entries(obj).filter(([k])=>!k.startsWith('$')).map(([k,v])=>
        [k,typeof v!=='object'?v:'$value' in v?v.$value:unwrap(v)]));
      const current=()=>unwrap(exportSettings(exportState()));
      const defaults=current();
      const themes={};
      for(const {id,name,mood} of THEMES){
        setTheme(id);
        themes[id]={name,mood,color:current().color};
      }
      const customCurves={};
      for (const [id,{custom,label,kind,parameters}] of Object.entries(SMOOTH_LAWS)) {
        if (custom) customCurves[id]={label,kind,parameters};
      }
      return {defaults,themes,fonts:FONT_OPTS,math:MATH_OPTS,
        ...(Object.keys(customCurves).length?{customCurves}:{})};
    });
    const {typography,print,spacing}=json('tokens/primitives.json');
    const {accessibility:a,toolbar}=json('tokens/motion-and-layers.json');
    const spec={
      id:'continuity-design-system',version:json('package.json').version,language:'zh-CN',
      source:'specimen.html#sec-pdf',
      precedence:['用户明确要求','本次第 15 节导出设置','所选主题与本规范默认值','媒介示例建议'],
      ...data,scale:typography.scale,spacing,print:{pageSize:print.pageSize,pageMarginsMm:print.pageMarginsMm,
        bodySizePt:print.bodySizePt,baselinePt:print.baselinePt,minStrokePt:print.minStrokePt},
      toolbar,
      accessibility:{desktopPx:a.minTargetDesktopPx,touchPx:a.minTargetTouchPx,standardControlPx:a.standardControlHeightPx,
        normalContrast:a.normalTextMinContrast,largeContrast:a.largeTextMinContrast,insideFocusPx:a.insetFocusLinePx},
      layout:{craft:'纯平明度',editorial:'瑞士图纸',hairline:'经典描边'},
      media:json('rules/media.json')
    };
    const text=JSON.stringify(spec,null,2)+'\n';
    if(process.argv.includes('--check')){
      if(text!==fs.readFileSync('spec.json','utf8'))throw Error('spec.json is stale. Run npm run capture.');
    }else fs.writeFileSync('spec.json',text);
    console.log(data.defaults.meta, data.defaults.shape, Object.keys(data.themes));
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
