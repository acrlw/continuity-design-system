/* Reader surfaces, nested controls and Canvas use one profile. makeCorners is
 * also serialized into the sandboxed formula editor, where the standalone
 * cubic-g3 construction is the fallback if no shape module is available. */
(function () {
  'use strict';
  function makeCorners(ds = window.NoteDesignShapes) {
    const options=typeof document==='undefined'?{}:document.documentElement.dataset;
    const laws = ds?.SMOOTH_LAWS || { 'cubic-g3': { kind:'cubic_g3' } };
    const preset=ds?.DEFAULT_CORNER_PROFILE ?? {law:'cubic-g3',alpha:27,degree:3,pieces:2,segs:4};
    const baseLaw=Object.hasOwn(laws,options.defaultLaw)?options.defaultLaw:preset.law;
    const defaults = Object.freeze({
      ...preset, law:baseLaw, capsuleAlpha:preset.alpha, capsule:true,
      fitMode:laws[baseLaw].kind==='squircle'?'pure':'arc', n:4, optimize:true, antialias:true
    });
    const paths = new Map();
    let profile=defaults, cap=defaults, frame=0, unit;
    const key=(options.readerKey||'continuity-reader')+'.corners';
    // A whole-angle 2C fit only exists for superellipses. Keep both sets of
    // choices so switching back cannot leak that count into another solver.
    const fits={normal:fit({},false),squircle:fit({fitMode:'pure'},true)};
    function fit(values,squircle) {
      const fitMode=values.fitMode==='pure'?'pure':'arc';
      const counts=squircle&&fitMode==='pure'?[2,3,4,8,16]:[4,8,16];
      return {fitMode,segs:counts.includes(values.segs)?values.segs:preset.segs};
    }
    function resetProfile() {
      fits.normal=fit({},false);
      fits.squircle=fit({fitMode:'pure'},true);
      if (ds) {
        try { localStorage.removeItem(key); } catch (_) {}
      }
      return setProfile(defaults,false);
    }
    function setProfile(changes = {}, save = true) {
      const next = {...profile, ...changes};
      const bounded = (k,min,max) => Number.isFinite(next[k])
        ? Math.max(min,Math.min(max,next[k])) : defaults[k];
      const law=typeof next.law==='string' && Object.hasOwn(laws,next.law)?next.law:defaults.law;
      const squircle=laws[law].kind==='squircle', group=squircle?'squircle':'normal';
      fits[group]=fit({...fits[group],...changes},squircle);
      const checked={
        degree:[3,4,5,6,7].includes(next.degree)?next.degree:defaults.degree,
        pieces:[1,2,3].includes(next.pieces)?next.pieces:defaults.pieces,
        law, alpha:bounded('alpha',4,45), capsuleAlpha:bounded('capsuleAlpha',.5,laws[law].kind==='cubic_g3'?60:88),
        capsule:next.capsule!==false, ...fits[group], n:bounded('n',2,8),
        optimize:next.optimize!==false, antialias:next.antialias!==false
      };
      if (Object.keys(checked).every(k=>profile[k]===checked[k])) return profile;
      profile=Object.freeze(checked);
      const nextCap={...profile, law:profile.capsule?law:'circle', alpha:profile.capsuleAlpha};
      // A change to the rectangular entry angle leaves every toolbar alone.
      if (Object.keys(nextCap).some(k=>nextCap[k]!==cap[k])) cap=Object.freeze(nextCap);
      unit=null;
      paths.clear();
      if (save && ds) {
        try { localStorage.setItem(key,JSON.stringify({...profile,fits})); }
        catch (_) { /* Private windows may only retain this tab's settings. */ }
      }
      if (!frame && window.requestAnimationFrame) frame=window.requestAnimationFrame(()=>{
        frame=0;
        window.dispatchEvent(new CustomEvent('note:cornerschange',{detail:profile}));
      });
      return profile;
    }
    if (ds && typeof document!=='undefined') {
      function restore() {
        let saved;
        try { saved=JSON.parse(localStorage.getItem(key)); } catch (_) { return; }
        fits.normal=fit(saved?.fits?.normal||{},false);
        fits.squircle=fit(saved?.fits?.squircle||{fitMode:'pure'},true);
        // Old saved preferences described the cubic controls alone.
        setProfile(saved?{...defaults,degree:3,...saved}:defaults,false);
      }
      restore();
      window.addEventListener('storage',event=>{
        if (event.key===key || event.key===null) restore();
      });
    }
    function surface(w,h,d) {
      if (!(w>0 && h>0)) return '';
      const capsule=d==='capsule';
      const [run,gap]=Array.isArray(d)?d:[capsule?0:d,0];
      // Five-pixel micro corners apply per control. A cumulative menu
      // inset over five pixels would otherwise turn every inner row square.
      const radius=profile.law==='micro'?Math.min(gap+5,run):run;
      const inset=profile.law==='micro'?0:gap;
      const key=[w,h,capsule?'cap':radius,gap].join('/');
      if (!paths.has(key)) {
        if (paths.size>=192) paths.delete(paths.keys().next().value);
        paths.set(key,ds.controlSurfacePath(w,h,radius-gap,capsule?cap:profile,capsule,inset));
      }
      return paths.get(key);
    }
    // The unit curves use distances from the corner. Rotating the local
    // axes draws all four corners without parsing SVG on each animation frame.
    function traceProfile(ctx,w,h,d) {
      const {law,alpha,segs,fitMode,optimize,n}=profile;
      d=Math.max(0,Math.min(d,w/2,h/2,law==='micro'?5:Infinity));
      const high=ds.highOrderSurface(w,h,d,profile,false,0);
      if(high){
        let first=true;
        ds.eachHighOrderPoint(high,.002,(x,y)=>{
          if(first)ctx.moveTo(x,y);else ctx.lineTo(x,y);
          first=false;
        });
        ctx.closePath();
        return;
      }
      unit ||= ds.getUnit4C1A4C(law,alpha,segs,fitMode,optimize,n);
      const r=d*unit.R, curves=unit.quadrant||unit.cubics;
      if (!curves.length || !d) {
        ctx.roundRect(0,0,w,h,r);
        return;
      }
      const end=curves.at(-1).p3;
      const a=(Math.PI/2-unit.betaRad)/2;
      const center=d*end.dx+r*Math.sin(a);
      ctx.translate(w,0);
      ctx.moveTo(-d,0);
      for (let i=0;i<4;i++) {
        if (i) ctx.lineTo(-d,0);
        for (const {p1:b,p2:c,p3:e} of curves)
          ctx.bezierCurveTo(-b.dx*d,b.dy*d,-c.dx*d,c.dy*d,-e.dx*d,e.dy*d);
        if (unit.betaRad>1e-10) ctx.arc(-center,center,r,a-Math.PI/2,-a);
        if (!unit.quadrant) for (let j=curves.length-1;j>=0;j--) {
          const {p2:b,p1:c,p0:e}=curves[j];
          ctx.bezierCurveTo(-b.dy*d,b.dx*d,-c.dy*d,c.dx*d,-e.dy*d,e.dx*d);
        }
        ctx.translate(0,i%2?w:h);
        ctx.rotate(Math.PI/2);
      }
      ctx.closePath();
    }
    const phi = 27 * Math.PI / 180, sin = Math.sin(phi), cos = Math.cos(phi);
    const run = 1 + phi / (Math.PI / 4);
    const rhs = 1 + (run - cos) / sin;
    let v = 0.65;
    for (let i = 0; i < 12; i++) {
      const f = 13.5 * cos * v ** 3 - 4.5 * v * v + (cos + sin) * v - rhs;
      v -= f / (40.5 * cos * v * v - 9 * v + cos + sin);
    }
    const c = v * sin, b = 1.5 * c * c / sin;
    const delta = (c - Math.tan(phi / 2)) * sin;
    const center = 1 + delta, u = center - sin, t = center - cos;
    const p2 = u + c * cos, p1 = p2 + b;
    // From the horizontal tangent to the vertical tangent at the top right,
    // mirrored and rotated clockwise. Never replace the circular arc by a cubic.
    function trace(w, h, d, sink) {
      d = Math.min(Math.max(0, d), w / 2, h / 2);
      const r = d / run, a = p1 * r, e = p2 * r, x = u * r, y = t * r, m = center * r;
      sink.moveTo(d, 0);
      sink.lineTo(w-d, 0);
      sink.bezierCurveTo(w-a,0, w-e,0, w-x,y);
      sink.arcToPoint(w-m,m,r,0, w-y,x);
      sink.bezierCurveTo(w,e, w,a, w,d);
      sink.lineTo(w,h-d);
      sink.bezierCurveTo(w,h-a, w,h-e, w-y,h-x);
      sink.arcToPoint(w-m,h-m,r,1, w-x,h-y);
      sink.bezierCurveTo(w-e,h, w-a,h, w-d,h);
      sink.lineTo(d,h);
      sink.bezierCurveTo(a,h, e,h, x,h-y);
      sink.arcToPoint(m,h-m,r,2, y,h-x);
      sink.bezierCurveTo(0,h-e, 0,h-a, 0,h-d);
      sink.lineTo(0,d);
      sink.bezierCurveTo(0,a, 0,e, y,x);
      sink.arcToPoint(m,m,r,3, x,y);
      sink.bezierCurveTo(e,0, a,0, d,0);
      sink.closePath();
    }
    const num = x => Math.round(x * 1e5) / 1e5;
    function path(w, h, d) {
      if (ds) return surface(w,h,d);
      // An icon at the end of a floating toolbar has w=h. The grouped
      // capsule in bindSmoothGroup then has zero transition angle. The
      // two radii differ by the toolbar inset and share their centres.
      if (d==='capsule') {
        const r=num(h/2), x=num(w-h/2);
        return ['M',r,0,'H',x,'A',r,r,0,0,1,x,num(h),'H',r,'A',r,r,0,0,1,r,0,'Z'].join(' ');
      }
      if (Array.isArray(d)) return inset(w,h,d[0],d[1]);
      const commands = [];
      trace(w,h,d,{
        moveTo(x,y) { commands.push('M',num(x),num(y)); },
        lineTo(x,y) { commands.push('L',num(x),num(y)); },
        bezierCurveTo(...xy) { commands.push('C',...xy.map(num)); },
        arcToPoint(cx,cy,r,q,x,y) { commands.push('A',num(r),num(r),0,0,1,num(x),num(y)); },
        closePath() { commands.push('Z'); }
      });
      return commands.join(' ');
    }
    function canvasPath(ctx,x,y,w,h,d) {
      ctx.beginPath();
      if (w <= 0 || h <= 0) return;
      ctx.save();
      ctx.translate(x,y);
      if (ds) traceProfile(ctx,w,h,d);
      else trace(w,h,d,{
        moveTo: ctx.moveTo.bind(ctx), lineTo: ctx.lineTo.bind(ctx),
        bezierCurveTo: ctx.bezierCurveTo.bind(ctx), closePath: ctx.closePath.bind(ctx),
        arcToPoint(cx,cy,r,q) { ctx.arc(cx,cy,r,(q-1)*Math.PI/2+phi,q*Math.PI/2-phi); }
      });
      ctx.restore();
    }
    // Offline subset of design-system/templates/smooth-corner.js. Offsets
    // use the actual cubic normal, with a concentric arc. Fit only once for
    // a given outer run and *total* inset. Width changes stretch straight runs.
    function smoothCubicPoint({ p0, p1, p2, p3 }, t) {
      const u = 1 - t;
      const x0 = p1.x - p0.x, x1 = p2.x - p1.x, x2 = p3.x - p2.x;
      const y0 = p1.y - p0.y, y1 = p2.y - p1.y, y2 = p3.y - p2.y;
      const vx = 3*(x0*u*u + 2*x1*t*u + x2*t*t), vy = 3*(y0*u*u + 2*y1*t*u + y2*t*t);
      const ax = 6*((x1-x0)*u + (x2-x1)*t), ay = 6*((y1-y0)*u + (y2-y1)*t);
      const v2 = vx*vx + vy*vy, speed = Math.sqrt(v2), cross = vx*ay - vy*ax;
      return {
        x: p0.x*u**3 + 3*p1.x*t*u*u + 3*p2.x*t*t*u + p3.x*t**3,
        y: p0.y*u**3 + 3*p1.y*t*u*u + 3*p2.y*t*t*u + p3.y*t**3,
        th: Math.atan2(vy, vx), k: cross / (v2*speed), speed,
        slope: 6*(vx*(y2-2*y1+y0) - vy*(x2-2*x1+x0))*v2 - 3*cross*(vx*ax + vy*ay)
      };
    }

    function smoothPeakK(c) {
      let prev = smoothCubicPoint(c, 0), peak = prev.k;
      for (let j = 1; j <= 16; j++) {
        let lo = (j - 1)/16, hi = j/16;
        const p = smoothCubicPoint(c, hi);
        peak = Math.max(peak, p.k);
        if (prev.slope > 0 && p.slope < 0) {
          for (let i = 0; i < 28; i++) {
            const m = (lo+hi)/2;
            if (smoothCubicPoint(c, m).slope > 0) lo = m; else hi = m;
          }
          peak = Math.max(peak, smoothCubicPoint(c, (lo+hi)/2).k);
        }
        prev = p;
      }
      return peak;
    }

    function solveG2HandlesXY(A, B) {
      const dx = B.x - A.x, dy = B.y - A.y;
      const chord = Math.hypot(dx, dy);
      const dTh = B.th - A.th;
      const s = Math.sin(dTh);
      const hFallback = (2 / 3) * chord / (1 + Math.cos(dTh * 0.5));
      if (chord < 1e-8 || Math.abs(s) < 1e-10) return [hFallback, hFallback];
      const a = Math.cos(A.th) * dy - Math.sin(A.th) * dx;
      const c = dx * Math.sin(B.th) - dy * Math.cos(B.th);
      const eps = 64 * Number.EPSILON * chord;
      if (a <= eps || c <= eps) return [hFallback, hFallback];
      const k0 = Math.max(0, A.k || 0), k1 = Math.max(0, B.k || 0);
      const h1Tan = c / s, h2Tan = a / s;
      if (k0 < 1e-10 && k1 < 1e-10) return [h1Tan * 0.55, h2Tan * 0.55];
      if (k0 < 1e-10) {
        const h2 = h2Tan;
        const h1 = (c - 1.5 * k1 * h2 * h2) / s;
        return [Math.max(0.02 * h1Tan, Math.min(0.98 * h1Tan, h1)), h2];
      }
      if (k1 < 1e-10) {
        const h1 = h1Tan;
        const h2 = (a - 1.5 * k0 * h1 * h1) / s;
        return [h1, Math.max(0.02 * h2Tan, Math.min(0.98 * h2Tan, h2))];
      }
      const h1Hi = Math.min(h1Tan, Math.sqrt(Math.max(0, a / (1.5 * k0))));
      const g = h1 => {
        const h2 = (a - 1.5 * k0 * h1 * h1) / s;
        return 1.5 * k1 * h2 * h2 + s * h1 - c;
      };
      let prevH = 1e-7 * h1Hi, prevG = g(prevH);
      for (let i = 1; i <= 48; i++) {
        const curH = h1Hi * (i / 48), curG = g(curH);
        if (prevG * curG <= 0) {
          let lo = prevH, hi = curH, gLo = prevG;
          for (let it = 0; it < 36; it++) {
            const mid = 0.5 * (lo + hi), gm = g(mid);
            if (gLo * gm <= 0) hi = mid; else { lo = mid; gLo = gm; }
          }
          const h1 = 0.5 * (lo + hi);
          const h2 = (a - 1.5 * k0 * h1 * h1) / s;
          if (h1 > 1e-6 * chord && h2 > 1e-6 * chord) return [h1, h2];
        }
        prevH = curH; prevG = curG;
      }
      return [Math.min(hFallback, 0.9 * h1Tan), Math.min(hFallback, 0.9 * h2Tan)];
    }

    function offsetSmoothCubics(cubics, T) {
      if (!T) return cubics;
      const out = [];
      for (const cubic of cubics) {
        if (T > 0 && T*smoothPeakK(cubic) >= 1 - 1e-8) return null;
        const at = t => {
          const p = smoothCubicPoint(cubic, t);
          const scale = 1 - T*p.k;
          return { x: p.x - T*Math.sin(p.th), y: p.y + T*(Math.cos(p.th)-1),
            th: p.th, k: p.k / scale, speed: p.speed * scale };
        };
        const fit = (lo, hi, A, B, depth) => {
          const dt = hi - lo;
          const [a, b] = solveG2HandlesXY(A, B);
          const c = {
            p0: A, p1: { x: A.x + a*Math.cos(A.th), y: A.y + a*Math.sin(A.th) },
            p2: { x: B.x - b*Math.cos(B.th), y: B.y - b*Math.sin(B.th) }, p3: B
          };
          // 控制边方程在极短且接近直线的区间会病态。必要时细分，最末级保留端点切向。
          const matched = a > 0 && b > 0 &&
            Math.abs(smoothCubicPoint(c,0).k - A.k) <= 1e-6*(1+Math.abs(A.k)) &&
            Math.abs(smoothCubicPoint(c,1).k - B.k) <= 1e-6*(1+Math.abs(B.k));
          if (depth === 10) {
            c.p1 = { x: A.x + dt*A.speed*Math.cos(A.th)/3, y: A.y + dt*A.speed*Math.sin(A.th)/3 };
            c.p2 = { x: B.x - dt*B.speed*Math.cos(B.th)/3, y: B.y - dt*B.speed*Math.sin(B.th)/3 };
            out.push(c); return;
          }
          // 用切向投影迭代找近点。同一个参数 t 通常不会落在同一条法线上。
          let accept = matched;
          for (let i = 1; accept && i < 8; i++) {
            const target = at(lo + dt*i/8);
            let t = i/8;
            for (let j = 0; j < 6; j++) {
              const v = smoothCubicPoint(c, t);
              const step = ((target.x-v.x)*Math.cos(v.th) + (target.y-v.y)*Math.sin(v.th)) / v.speed;
              t = Math.max(0, Math.min(1, t + step));
              if (Math.abs(step) < 1e-10) break;
            }
            const p = smoothCubicPoint(c, t);
            accept = Math.hypot(target.x-p.x, target.y-p.y) <= 0.0015;
          }
          if (accept) { out.push(c); return; }
          const mid = (lo+hi)/2, M = at(mid);
          fit(lo, mid, A, M, depth+1);
          fit(mid, hi, M, B, depth+1);
        };
        fit(0, 1, at(0), at(1), 0);
      }
      return out;
    }

    const smoothCoord = n => +n.toFixed(10);
    const smoothXY = (x, y) => `${smoothCoord(x)},${smoothCoord(y)}`;
    const smoothArc = (r, xy) => `A ${smoothXY(r, r)} 0 0 1 ${xy}`;

    function smoothCubicCommands(cs, xy, reverse = false) {
      const pt = p => xy(p.x, p.y);
      return (reverse ? [...cs].reverse() : cs).map(c => reverse
        ? `C ${pt(c.p2)} ${pt(c.p1)} ${pt(c.p0)}`
        : `C ${pt(c.p1)} ${pt(c.p2)} ${pt(c.p3)}`).join(' ');
    }

    function emitSmoothRect(w, h, D, r, cs) {
      const end = cs[cs.length-1].p3;
      const corner = xy => [
        smoothCubicCommands(cs, (x,y) => xy(D-x,y)),
        r > 0 ? smoothArc(r, xy(end.y,D-end.x)) : '',
        smoothCubicCommands(cs, (x,y) => xy(y,D-x), true)
      ].filter(Boolean).join(' ');
      return [
        `M ${smoothXY(w-D,0)}`, corner((x,y) => smoothXY(w-x,y)),
        `L ${smoothXY(w,h-D)}`, corner((x,y) => smoothXY(w-y,h-x)),
        `L ${smoothXY(D,h)}`, corner((x,y) => smoothXY(x,h-y)),
        `L ${smoothXY(0,D)}`, corner((x,y) => smoothXY(y,x)), 'Z'
      ].join(' ');
    }
    const offsets=new Map();
    function inset(w,h,outerD,amount) {
      if (ds) return surface(w,h,[outerD,amount]);
      const d=Math.min(outerD,Math.min(w,h)/2+amount), r=d/run;
      const key=d+'/'+amount;
      if (!offsets.has(key)) {
        const cubic={p0:{x:0,y:0}, p1:{x:d-p1*r,y:0},
                     p2:{x:d-p2*r,y:0}, p3:{x:d-u*r,y:t*r}};
        offsets.set(key,offsetSmoothCubics([cubic],amount));
      }
      const cs=offsets.get(key);
      // Only reachable for a sub-pixel control or a non-regular offset.
      if (!cs || r<=amount) return path(w,h,Math.max(0,d-run*amount));
      return emitSmoothRect(w,h,d-amount,r-amount,cs);
    }
    const menuItem=(w,h)=>inset(w,h,16,4);
    return Object.freeze({path, canvasPath, inset, menuItem, k:delta/(phi*phi), makeCorners,
      get highOrder(){return profile.degree>3&&profile.fitMode==='arc'&&profile.optimize&&
        !!ds?.findHighOrderFit(profile.law,profile.alpha);},
      laws, defaults, setProfile, resetProfile, get profile(){return profile;}, get capsuleProfile(){return cap;}
    });
  }
  window.NoteCorners = makeCorners();
  const {path} = window.NoteCorners;
  if (typeof document === 'undefined') return;

  // Use the design system's own mask renderer. A wrapped row has no
  // shared outline, so its buttons must have their *own* end transitions.
  const extra={toolbars:'',shapes:[]};
  /* @reader-slot book */
  const barSelector = '.header-actions,.playback-buttons,.preset-buttons,.pipeline-steps'+extra.toolbars;
  function toolbarSurfaces() {
    const ds = window.NoteDesignShapes;
    if (!ds || !window.ResizeObserver) return null;
    const groups = new Map();
    const read = el => {
      const style = getComputedStyle(el);
      return {el,...ds.smoothBoxSize(el,style,true),inset:parseFloat(style.paddingTop)||0};
    };
    function clear(el) {
      el.classList.remove('sc-active');
      for (const name of ['clip-path','-webkit-mask-box-image','border-width','border-radius','--note-outline']) {
        el.style.removeProperty(name);
      }
      delete el._scMaskSig;
    }
    function measure(group) {
      if (!group?.isConnected) return;
      const box = read(group);
      if (!box.w || !box.h) return;
      const buttons = Array.from(group.children).filter(b=>b.matches('button')&&b.getClientRects().length);
      if (!buttons.length) {
        if (group.classList.contains('sc-active')) clear(group);
        delete group.dataset.layout;
        return;
      }
      const items = buttons.map(read);
      const first = items[0], last = items.at(-1);
      const row = items.length > 1 && Math.abs(first.el.getBoundingClientRect().top -
        last.el.getBoundingClientRect().top)<.5 && items.every(b=>Math.abs(b.h-first.h)<.5);
      const layout = row ? 'single' : (items.length === 1 ? 'solo' : 'wrapped');
      if (group.dataset.layout !== layout) group.dataset.layout=layout;
      const settings=window.NoteCorners.capsuleProfile;
      const opts = {...settings, capsule:true, grouped:true, pixelCoverage:settings.antialias};
      if (row) {
        // Match bindSmoothGroup. A round icon limits the angle, not the span.
        let span = box.w;
        for (const end of [first,last]) {
          if (end.w<=end.h+.001) opts.alpha=Math.min(opts.alpha,12);
          else span=Math.min(span,end.w+box.h-end.h);
        }
        opts.alpha=ds.fitHighOrderCap(span,box.h,opts)?.alpha??ds.resolveSmoothCapsule(span,box.h,opts).aEff;
        if (!opts.alpha) opts.law='circle';
        ds.applyAnalyticSmoothMask(group,opts);
      } else if (group.classList.contains('sc-active')) clear(group);
      for (const {el,w,h} of items) {
        const circle = w<=h+.001;
        const item = circle
          ? {law:'circle',capsule:true,grouped:true,inset:0,pixelCoverage:settings.antialias}
          : {...opts,inset:row?box.inset:0};
        const previous = el._scMaskSig;
        ds.applyAnalyticSmoothMask(el,item);
        if (previous !== el._scMaskSig) {
          // Use the same vector for the keyboard focus ring, even if the
          // renderer selected a cached coverage mask for this display.
          const d = ds.controlSurfacePath(w,h,0,item,true,item.inset);
          el.style.setProperty('--note-outline','path("'+d+'")');
        }
      }
    }
    const observer = new ResizeObserver(entries=>{
      const touched=new Set(entries.map(({target:t})=>groups.has(t)?t:t.parentElement));
      for (const g of touched) if (groups.has(g)) measure(g);
    });
    function watch(group) {
      if (!group || !group.matches(barSelector)) return false;
      const buttons = Array.from(group.children).filter(n=>n.matches('button'));
      const old = groups.get(group);
      if (!buttons.length) {
        if (old) remove(group);
        return false;
      }
      if (!old) {
        group.classList.add('ds-toolbar');
        observer.observe(group,{box:'border-box'});
      } else {
        if (buttons.length===old.length && buttons.every((el,i)=>el===old[i])) return true;
        for (const b of old) if (!buttons.includes(b)) { observer.unobserve(b); clear(b); }
      }
      for (const b of buttons) observer.observe(b,{box:'border-box'});
      groups.set(group,buttons);
      // Removing a button can change the ends without resizing the group.
      if (old) measure(group);
      return true;
    }
    function remove(group) {
      const buttons=groups.get(group);
      if (!buttons) return;
      observer.unobserve(group);
      for (const b of buttons) { observer.unobserve(b); clear(b); }
      clear(group);
      group.classList.remove('ds-toolbar');
      delete group.dataset.layout;
      groups.delete(group);
    }
    let ratio;
    function resolution() {
      ratio?.removeEventListener('change',resolution);
      ratio=matchMedia('(resolution: '+devicePixelRatio+'dppx)');
      ratio.addEventListener('change',resolution);
      groups.forEach((_,group)=>measure(group));
    }
    resolution();
    document.querySelectorAll(barSelector).forEach(watch);
    return {watch, remove, refresh(){groups.forEach((_,g)=>measure(g));}};
  }


  function observeSurfaces() {
    if (!window.ResizeObserver || !window.CSS?.supports('clip-path', 'path("M 0 0 L 1 1 Z")')) return;
    const bars=toolbarSurfaces();
    const {scrollHint}=NoteControls;
    const strips='.code-window pre,main .table-wrap,main .math.display';
    const scan=()=>document.querySelectorAll(strips).forEach(scrollHint);
    scan();
    document.fonts?.ready.then(scan);
    document.addEventListener('notes:mathrendered',({detail:math})=>{
      if (!math.isConnected) return;
      if (math.matches('.display')) scrollHint(math);
      else if (math.closest('table')) scrollHint(math.closest('.table-wrap'));
    });
    // A classic horizontal scrollbar consumes part of the final line. Measure
    // its actual thickness on both listings and editable XML / script panes.
    // Content size can change while the outer dimensions stay the same.
    const codeViewport = new ResizeObserver(entries=>{
      for (const {target:el} of entries) {
        if (!el.clientWidth) continue;
        if (el.matches('pre')) {
          const scrollable=el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1;
          if (scrollable) el.tabIndex=0; else el.removeAttribute('tabindex');
        }
        const s=getComputedStyle(el);
        const bar=Math.max(0,el.offsetHeight-el.clientHeight-parseFloat(s.borderTopWidth)-parseFloat(s.borderBottomWidth));
        if (bar!==(parseFloat(el.style.getPropertyValue('--code-bar'))||0)) {
          requestAnimationFrame(()=>el.style.setProperty('--code-bar',bar+'px'));
        }
      }
    });
    document.querySelectorAll('.code-window pre').forEach(el=>codeViewport.observe(el));

    // Observe the outside of each surface. Never clip its scrolling content a second time.
    const sizes = [
      ['.directory .chapter-card', [32,6]],
      ...extra.shapes,
      ['.code-tools button', [20,6]],
      ['.notes-formula-drag,.notes-formula-bar button:last-child', [28,8]],
      ['.equation-preview-header button', [28,8]],
      ['.equation-preview-jump', 13],
      ['.equation-preview-panel', 28],
      ['.notes-formula-actions,.notes-formula-actions button', 'capsule'],
      ['.notes-formula-copy-source', [20,4]],
      ['.notes-formula-saved button', [20,4]],
      ['.notes-formula-shell', 28],
      ['.lab-figure,.reading-routes,.directory .chapter-list', 32],
      ['.example,.derivation,.checkpoint,.notes-formula-saved,.notes-draft-toast,.code-window,.callout,.roadmap', 20],
      ['.brand-mark,.toc-search,.directory-search', 16],
      ['.series-chapter,#toc a,.site-header button,.sidebar button,#notes-editor button,#equation-preview button,main button:not(.note-choice),.chapter-navigation a', 13]
    ];
    const query = sizes.map(([sel])=>sel).join(',');
    const distance = new WeakMap();
    // Keep sizes from ResizeObserver. During an angle drag only update the
    // viewport and its small overscan. Other blocks refresh before entering.
    const nearby = new Set();
    const visibility = window.IntersectionObserver && new IntersectionObserver(entries=>{
      for (const {target:el,isIntersecting} of entries) {
        const shape=distance.get(el);
        if (!shape || !isIntersecting) nearby.delete(el);
        else {
          nearby.add(el);
          if (shape.profile!==window.NoteCorners.profile) drawSurface(el,shape);
        }
      }
    },{rootMargin:'400px'});
    const frameSelector='.lab-figure,.reading-routes,.directory .chapter-list,.code-window,.example,.callout,.derivation,.checkpoint,.roadmap';
    // Only outermost blocks receive a stroke. The same geometry drives the
    // clip and a 2px SVG path with just its inner half visible.
    function frameStroke(el, w, h, curve) {
      if (document.documentElement.dataset.arch!=='hairline' || !w || !h || !curve) {
        el.removeAttribute('data-note-frame');
        el.style.removeProperty('--frame-stroke');
        return;
      }
      const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><path d="'+curve+'" fill="none" stroke="black" stroke-width="2"/></svg>';
      el.style.setProperty('--frame-stroke','url("data:image/svg+xml,'+encodeURIComponent(svg)+'")');
      el.setAttribute('data-note-frame','');
    }
    let arch=document.documentElement.dataset.arch;
    document.addEventListener('notes:preferencechange',()=>{
      if (arch===document.documentElement.dataset.arch) return;
      arch=document.documentElement.dataset.arch;
      for (const el of document.querySelectorAll(frameSelector)) {
        if (!distance.has(el)||el.parentElement.closest(frameSelector)) continue;
        const {width:w,height:h}=el.getBoundingClientRect();
        frameStroke(el,w,h,el.style.getPropertyValue('--note-outline').slice(6,-2));
      }
    });
    function drawSurface(el,shape) {
      let {w,h,d}=shape;
      if (!w || !h || !el.isConnected) return;
      shape.profile=window.NoteCorners.profile;
      // A refused clipboard opens a multiline, selectable source panel.
      if (el.matches('.notes-formula-actions') && el.querySelector('textarea:not([hidden])')) d=20;
      const curve=path(w,h,d==='badge'?'capsule':d);
      const outline = 'path("' + curve + '")';
      if (el.matches(frameSelector) && !el.parentElement?.closest(frameSelector)) frameStroke(el,w,h,curve);
      if (el.style.getPropertyValue('--note-outline') !== outline) el.style.setProperty('--note-outline', outline);
      if (!el.hasAttribute('data-smooth')) el.setAttribute('data-smooth','');
    }
    const observer = new ResizeObserver(entries=>{
      for (const entry of entries) {
        const el = entry.target, box = entry.borderBoxSize?.[0], shape=distance.get(el);
        if (!shape) continue;
        shape.w=box?.inlineSize ?? el.offsetWidth;
        shape.h=box?.blockSize ?? el.offsetHeight;
        drawSurface(el,shape);
      }
    });
    let lastCapsule=window.NoteCorners.capsuleProfile;
    window.addEventListener('note:cornerschange',()=>{
      const current=window.NoteCorners.capsuleProfile;
      if (lastCapsule!==current) bars?.refresh();
      lastCapsule=current;
      for (const el of nearby) drawSurface(el,distance.get(el));
    });
    function watch(node) {
      if (node.matches('button') && bars?.watch(node.parentElement)) return;
      if (distance.has(node) || node.hasAttribute('data-control-shape')) return;
      const def = sizes.find(([sel])=>node.matches(sel));
      if (!def) return;
      distance.set(node, {d:def[1]});
      if (visibility) visibility.observe(node); else nearby.add(node);
      observer.observe(node, {box:'border-box'});
      if(extra.codeView && node.matches(extra.codeView) && node.querySelector('textarea')) codeViewport.observe(node.querySelector('textarea'));
    }
    document.querySelectorAll(query).forEach(watch);
    // KaTeX and telemetry replace many spans per frame. Only mount controls
    // added to the labs and never rescan the whole document on a range input.
    function release(node) {
      bars?.remove(node);
      if (distance.delete(node)) {
        nearby.delete(node);
        visibility?.unobserve(node);
        observer.unobserve(node);
      }
      if (node.matches('textarea,pre')) codeViewport.unobserve(node);
    }
    const dynamic = new MutationObserver(changes=>{
      for (const change of changes) {
        if (change.target.isConnected && change.target.matches(barSelector)) bars?.watch(change.target);
        for (const node of change.removedNodes) {
          if (node.nodeType!==1 || node.isConnected) continue;
          release(node);
          if (node.childElementCount) node.querySelectorAll('.ds-toolbar,[data-smooth],textarea,pre').forEach(release);
        }
        for (const node of change.addedNodes) {
          if (node.nodeType!==1 || !node.isConnected) continue;
          if (node.tagName==='SPAN' && !node.matches(query)) continue;
          if (node.matches('.notes-formula-editor')) {
            const saved=node.querySelector('.notes-formula-saved');
            if(saved)dynamic.observe(saved,{childList:true});
          }
          if (node.matches(query)) watch(node);
          if (node.childElementCount) node.querySelectorAll(query).forEach(watch);
        }
      }
    });
    dynamic.observe(document.body,{childList:true}); // editor and floating tools
    document.querySelectorAll('.lab-figure').forEach(el=>dynamic.observe(el,{childList:true,subtree:true}));
  }

  // Keep the source linear. The marker is attached after math, numbering
  // and table wrappers are ready, never inside the rendered formula.
  function marginNotes() {
    const notes=document.querySelectorAll('aside.reader-note');
    if (!notes.length) return;
    const wide=matchMedia('(min-width:1280px)');
    const arrange=()=>notes.forEach(note=>{note.querySelector('details').open=wide.matches;});
    arrange();
    wide.addEventListener('change',arrange);
    const beside=new Map();
    const follow=(link,target,details)=>{
      link.addEventListener('click',e=>{
        if (e.ctrlKey||e.shiftKey||e.altKey||e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        if (details) details.open=true;
        target.focus({preventScroll:true});
        const block=details||target;
        block.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      });
    };
    for (const note of notes) {
      const details=note.querySelector('details'), label=details.querySelector('summary > span');
      const number=label.textContent.trim();
      note.id ||= 'reader-note-'+number;
      const source=note.previousElementSibling;
      const point=[...note.closest('section').querySelectorAll('[data-note-ref]')]
        .find(node=>node.dataset.noteRef===note.id);
      if (!point && !source) continue;
      const ref=document.createElement('a'), back=document.createElement('a');
      ref.id=note.id+'-ref';
      ref.className='reader-ref';
      back.className='reader-back';
      ref.href='#'+encodeURIComponent(note.id);
      back.href='#'+encodeURIComponent(ref.id);
      ref.setAttribute('aria-label','阅读注释 '+number+' '+label.parentElement.textContent.slice(number.length));
      back.setAttribute('aria-label','返回正文 '+number);
      ref.setAttribute('aria-controls',note.id);
      ref.textContent=back.textContent=number;
      label.replaceWith(back);
      if (point) point.replaceWith(ref);
      else if (source.matches('p,h2,h3,h4,figcaption')) source.append(ref);
      else if (source.matches('.equation') && source.querySelector(':scope > .eq-no')) {
        source.classList.add('reader-cited');
        source.append(ref);
      } else {
        // Give independent scrollports (figures, listings and unnumbered
        // formulas) a marker outside their scrollable or clipped contents.
        const slot=document.createElement('div');
        slot.className='reader-block-ref';
        slot.append(ref);
        note.before(slot);
      }
      follow(ref,back,details);
      follow(back,ref);
      if (source && !note.matches('.reader-note ~ .reader-note')) beside.set(source,note);
    }
    // Pull the wide note up alongside the last lines of its reference.
    // Reading order and the mobile disclosure stay untouched.
    if (window.ResizeObserver) {
      const observer=new ResizeObserver(entries=>{
        // Changing a float margin can resize its section. Write after all
        // observers have finished, without another layout read in this pass.
        const lifts=entries.map(({target,contentRect,borderBoxSize})=>{
          const height=borderBoxSize?.[0]?.blockSize??contentRect.height;
          const gap=parseFloat(getComputedStyle(target).marginBottom)||0;
          return [beside.get(target),Math.min(116,height+gap)+'px'];
        });
        requestAnimationFrame(()=>{
          for (const [note,lift] of lifts) note.style.setProperty('--reader-lift',lift);
        });
      });
      for (const node of beside.keys()) observer.observe(node,{box:'border-box'});
    }
  }

  window.addEventListener('DOMContentLoaded',()=>{
    marginNotes();
    NoteControls.appearance();
    extra.init?.();
    observeSurfaces();
  },{once:true});
})();
