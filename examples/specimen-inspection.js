// Inspect the masks the DOM renderer actually exports. Decode only the
// lower-left crop, before CSS placement, colour compositing or a transform.
function mountStrokeInspection(getProfile) {
  const panel=$('#proof-inspection'), bitmap=$('#proof-raster'), svg=$('#proof-boundary');
  const toggles=$$('#proof-zoom button'), strong=$('#proof-strength');
  const W=620,H=78,gap=4,cell={w:(W-2*gap-18)/4,h:32};
  let ratio=window.devicePixelRatio>=1.75?2:1, revision=0, signature='';
  async function channel(mask,x,y,w,h) {
    const src=mask.match(/url\("([^"]+)"\)/)?.[1];
    if(!src)throw Error('Missing alpha tile');
    const image=new Image();image.src=src;await image.decode();
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(image,-x,-y);
    return ctx.getImageData(0,0,w,h).data;
  }
  function showGuide() {
    svg.style.visibility=$('#proof-show-guide').checked?'visible':'hidden';
  }
  async function paint(profile,dpr,serial) {
    const pair=toolbarPair([cell],gap,profile);
    if(!pair?.outer?.profile)throw Error('No common profile');
    const q=pair.outer, opts={...profile,quarter:q};
    const tile=smoothCoverageTile(W,H,q.D,opts,false,0,1,false,0,0,dpr);
    if (!tile?.line)throw Error('No area route');
    const w=40*dpr,h=32*dpr,pad=Math.round(tile.outset*dpr);
    const x=-4*dpr,y=Math.round((H-28)*dpr);
    const [outer,line]=await Promise.all([tile.outer,tile.line].map(m=>channel(m,x+pad,y+pad,w,h)));
    if(serial!==revision||!panel.open)return;
    // Re-evaluate the true parallel curves. No scaled copy of the frame,
    // no second fit and no use of the polygon offset used by the rasterizer.
    function pathAt(inset) {
      const shape=highOrderQuarter(W-2*inset,H-2*inset,q,inset);
      const points=[];
      eachHighOrderPoint(shape,.00002/dpr,(u,v)=>points.push([(inset+u)*dpr-x,(inset+v)*dpr-y]));
      return points;
    }
    const outside=pathAt(0),inside=pathAt(1),button=[];
    // The left edge of the bottom option turns again halfway up the crop.
    // Do not extend a parallel copy of the tall frame through the next row.
    eachHighOrderPoint(highOrderQuarter(cell.w,cell.h,pair.inner),.00002/dpr,
      (u,v)=>button.push([(gap+u)*dpr-x,(H-gap-cell.h+v)*dpr-y]));
    const a=smoothPixelArea(outside,w,h), b=smoothPixelArea(inside,w,h);
    const {alpha,tailAlpha,R,law}=q.profile;
    const [cx,cy]=findHighOrderFit(law,alpha).circleCenter;
    const centerX=q.D-R*cx,centerY=H-(R*cy+gap);
    const bins=[[0,0],[0,0],[0,0]];
    const css=getComputedStyle(panel);
    const color=key=>parseColorToRgb(css.getPropertyValue(key));
    const bg=color('--surface-subtle'),base=color('--surface'),ink=color('--ink-primary'),fill=color('--surface-hover');
    // Let the browser resolve color-mix(), custom token overrides and themes.
    const stroke=strong.checked?ink:parseColorToRgb(getComputedStyle($('#proof-ink')).color,'rgb('+base.join(',')+')');
    bitmap.width=w;bitmap.height=h;
    const ctx=bitmap.getContext('2d'), image=ctx.createImageData(w,h);
    for(let i=0;i<w*h;i++) {
      const px=(i%w+x+.5)/dpr, py=(Math.floor(i/w)+y+.5)/dpr;
      const angle=Math.atan2(centerX-px,py-centerY)*180/Math.PI;
      const zone=px>=q.D||py<=H-q.V?0:angle<alpha||angle>90-tailAlpha?1:2;
      const mask=outer[4*i+3]/255, edge=mask*line[4*i+3]/255;
      bins[zone][0]+=edge;
      bins[zone][1]+=a[i]-b[i];
      for(let j=0;j<3;j++)image.data[4*i+j]=bg[j]*(1-mask)+base[j]*(mask-edge)+stroke[j]*edge;
      image.data[4*i+3]=255;
    }
    // The option is shown only in the corner that touches the outer frame.
    const option=smoothPixelArea(button,w,h);
    for(let i=0;i<w*h;i++)for(let j=0;j<3;j++) {
      const k=4*i+j;
      image.data[k]+=option[i]*(fill[j]-image.data[k]);
    }
    ctx.putImageData(image,0,0);
    svg.setAttribute('viewBox','0 0 '+w+' '+h);
    // Clip the path data to the relevant quarter for a small, readable DOM.
    [...svg.querySelectorAll('path')].forEach((path,i)=>{
      const points=[outside,inside,button][i], n=points.length/4;
      const crop=points.slice(n*2-1,i===2?4*n:n*3+1);
      path.setAttribute('d','M'+crop.map(p=>p.map(x=>+x.toFixed(4)).join(',')).join('L'));
    });
    showGuide();
    const stats=$$('#proof-measures strong');
    bins.forEach(([area,ideal],i)=>{
      const percent=100*area/ideal;
      stats[i].textContent=percent.toFixed(2)+'%';
      stats[i].title='蒙版 '+area.toFixed(3)+' / 几何参考 '+ideal.toFixed(3)+' 平方设备像素';
    });
    $('#proof-magnification').textContent=scDegreeLabel(profile.degree,profile.pieces)+' · '+alpha+'° / '+tailAlpha+'°';
    $('#proof-visual').hidden=false;
    $('#proof-mask-warning').hidden=true;
    panel.dataset.sample=profile.pieces+'x'+profile.degree+'@'+dpr;
  }
  function render(force=false) {
    if(!panel.open){revision++;signature='';return;}
    const cfg=getProfile(), key=[cfg.law,cfg.alpha,cfg.degree,cfg.pieces,ratio,strong.checked,
      document.documentElement.dataset.theme,getComputedStyle($('#proof-ink')).color].join('/');
    if(!force&&key===signature)return;
    signature=key;
    const serial=++revision;
    paint(cfg,ratio,serial).catch(error=>{
      if(serial!==revision)return;
      $('#proof-visual').hidden=true;
      $('#proof-mask-warning').hidden=false;
      $('#proof-mask-warning').title=error.message;
      delete panel.dataset.sample;
    });
  }
  function setZoom(value) {
    ratio=value;
    toggles.forEach(b=>scSelectButton(b,+b.dataset.ratio===ratio));
    render();
  }
  toggles.forEach(b=>b.onclick=()=>setZoom(+b.dataset.ratio));
  strong.onchange=()=>render();
  $('#proof-show-guide').onchange=showGuide;
  panel.addEventListener('toggle',()=>render(true));
  if(location.hash==='#proof-inspection')panel.open=true;
  setZoom(ratio);
  return render;
}
