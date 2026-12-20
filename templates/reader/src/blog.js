/* Standalone navigation and local type preferences. A host with its own
 * navigation or formula renderer can supply equivalent adapters instead. */
(() => {
  'use strict';
  const root=document.documentElement;
  const key=(root.dataset.readerKey||'continuity-reader')+'.type';
  const families=new Map([
    ['auto',['自动搭配','']],
    ['serif',['系统宋体','"Songti SC","Noto Serif CJK SC","SimSun",serif']],
    ['sans',['系统黑体','"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif']]
  ]);
  let selected='auto';
  function setCjk(id, save=true) {
    selected=families.has(id)?id:'auto';
    if (selected==='auto') root.style.removeProperty('--reader-cjk');
    else root.style.setProperty('--reader-cjk',families.get(selected)[1]);
    if (save) {
      try { localStorage.setItem(key,selected); } catch (_) {}
    }
    document.dispatchEvent(new CustomEvent('notes:mathfontchange'));
  }
  if (!window.NoteMathFonts) {
    window.NoteMathFonts=Object.freeze({
      cjkChoices:[...families].map(([id,[label]])=>[id,label]),
      get cjkFontFamily(){return selected;}, setCjk
    });
    try { setCjk(localStorage.getItem(key),false); } catch (_) {}
    addEventListener('storage',e=>{
      if (e.key===key || e.key===null) setCjk(e.newValue,false);
    });
  }

  const q=selector=>document.querySelector(selector);
  const sidebar=q('#reader-sidebar'), toggle=q('#toggle-navigation');
  const close=q('#close-navigation'), veil=q('.navigation-backdrop');
  const mobile=matchMedia('(max-width:850px)');
  if (sidebar && toggle && close && veil) {
    const outside=[...document.querySelectorAll('header.site-header,main,.skip-link')];
    function drawer(open, restore=true) {
      sidebar.classList.toggle('is-open',open);
      document.body.classList.toggle('navigation-open',open);
      veil.hidden=!open;
      toggle.setAttribute('aria-expanded',String(open));
      outside.forEach(node=>node.inert=open);
      if (open) close.focus();
      else if (restore) toggle.focus({preventScroll:true});
    }
    toggle.addEventListener('click',()=>drawer(true));
    close.addEventListener('click',()=>drawer(false));
    veil.addEventListener('click',()=>drawer(false));
    sidebar.addEventListener('click',e=>{
      if (mobile.matches && e.target.closest('a')) drawer(false,false);
    });
    document.addEventListener('keydown',e=>{
      if (veil.hidden) return;
      if (e.key==='Escape') drawer(false);
      if (e.key==='Tab') {
        const focusable=[...sidebar.querySelectorAll('button,a[href]')].filter(el=>el.clientWidth);
        const first=focusable[0], last=focusable.at(-1);
        if (document.activeElement===(e.shiftKey?first:last)) {
          e.preventDefault();
          (e.shiftKey?last:first).focus();
        }
      }
    });
    mobile.addEventListener('change',()=>drawer(false,false));
    addEventListener('pagehide',()=>drawer(false,false));
  }
  const progress=q('#reading-progress');
  const links=[...document.querySelectorAll('#toc a[href^="#"]')];
  const entries=links.map(a=>[document.getElementById(decodeURIComponent(a.hash.slice(1))),a]).filter(([el])=>el);
  let queued=false, current=null;
  function refresh() {
    queued=false;
    const length=root.scrollHeight-root.clientHeight;
    const ratio=length>0?Math.min(1,Math.max(0,scrollY/length)):0;
    const top=innerHeight*.28;
    let active=entries[0]?.[1];
    for (const [el,a] of entries) {
      if (ratio<.999 && el.getBoundingClientRect().top>top) break;
      active=a;
    }
    if (active!==current) {
      current?.classList.remove('active');
      current?.removeAttribute('aria-current');
      active?.classList.add('active');
      active?.setAttribute('aria-current','location');
      current=active;
    }
    if (progress) progress.style.width=(100*ratio)+'%';
  }
  function schedule() {
    if (!queued) {queued=true;requestAnimationFrame(refresh);}
  }
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',schedule);
  if (window.ResizeObserver) new ResizeObserver(schedule).observe(document.body);
  schedule();
})();
