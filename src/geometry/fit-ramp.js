import { registeredFits } from './registered-fits.js';
import { rampParameters, fitGraphBlock } from './graph.js';
import { resolveSmoothLaw } from './laws.js';
import { smoothCubicPoint, solveG2HandlesXY, withEndpointData, toRectCubics } from './bezier.js';
import { sourceAtArc } from './integrate.js';
import expDefault27 from './data/exp-default-27.json' with { type: 'json' };
import tableExpDefault from './data/ramp/exp-default.json' with { type: 'json' };
import tableExpSoft from './data/ramp/exp-soft.json' with { type: 'json' };
import tableExpSteep from './data/ramp/exp-steep.json' with { type: 'json' };
import tablePolyG2 from './data/ramp/poly-g2.json' with { type: 'json' };
import tablePolyG3 from './data/ramp/poly-g3.json' with { type: 'json' };
import tablePolyG4 from './data/ramp/poly-g4.json' with { type: 'json' };
import tablePolyG5 from './data/ramp/poly-g5.json' with { type: 'json' };

const RAMP_FITS = {
  'exp-default': tableExpDefault,
  'exp-soft': tableExpSoft,
  'exp-steep': tableExpSteep,
  'poly-g2': tablePolyG2,
  'poly-g3': tablePolyG3,
  'poly-g4': tablePolyG4,
  'poly-g5': tablePolyG5
};

// 指数商 a = √3/2 在 27° 的专用控制点，坐标以圆弧半径为单位。历史表来自 ginf-svg。
function preparedRamp27(pts,n,lawKey,alpha){
  if(lawKey!=='exp-default'||alpha!==27)return null;
  const rows=expDefault27[n];
  if(!Array.isArray(rows))return null;
  const last=pts[pts.length-1],end=rows[n-1];
  const dx=last.x-end[4],dy=last.y-end[5];
  if(Math.hypot(dx,dy)>1e-9)return null;
  let p0={x:0,y:0};
  return rows.map(([x1,y1,x2,y2,x3,y3],i)=>{
    const c={p0,p1:{x:x1,y:y1},p2:{x:x2,y:y2},p3:{x:x3,y:y3}};
    if(i===n-1){c.p2.x+=dx;c.p2.y+=dy;c.p3={x:last.x,y:last.y};}
    const a=smoothCubicPoint(c,0),b=smoothCubicPoint(c,1);
    p0=c.p3;
    return {...c,th0:a.th,th1:b.th,k0:a.k,k1:b.k};
  });
}

function optimizedRamp(pts, n, lawKey, alpha) {
  const fit = RAMP_FITS[lawKey] ?? registeredFits[lawKey]?.ramp;
  const groups = fit.blocks[n];
  const splitAt = n === 3 ? null : fit.splitAt;
  const fractions = fit.cuts[n] ?? [];
  const last=pts[pts.length-1];
  const cuts=fractions.map(u=>({...sourceAtArc(pts,u*last.s),k:resolveSmoothLaw(lawKey).F(u)}));
  cuts.unshift(pts[0]);
  cuts.push(last);
  const curves=groups.flatMap((rows,i)=>
    fitGraphBlock(cuts[i],cuts[i+1],rampParameters(rows,alpha,splitAt,fit.interpolation==='linear')));
  curves[0].p1.y=curves[0].p2.y=0;
  return curves.map(withEndpointData);
}

export function fitRampSegsUnitR(pts, nSegs, lawKey, alpha, optimize = true) {
  const prepared=preparedRamp27(pts,nSegs,lawKey,alpha);
  if(prepared)return prepared;
  if (optimize && (RAMP_FITS[lawKey] ?? registeredFits[lawKey]?.ramp)?.blocks[nSegs] && alpha >= 0.5 && alpha <= 88) {
    return optimizedRamp(pts,nSegs,lawKey,alpha);
  }
  const totalS = pts[pts.length - 1].s;
  const cubics = [];
  for (let j = 0; j < nSegs; j++) {
    const A = j === 0 ? pts[0] : sourceAtArc(pts, (totalS * j) / nSegs);
    const B = j === nSegs - 1 ? pts[pts.length - 1] : sourceAtArc(pts, (totalS * (j + 1)) / nSegs);
    const [h0, h1] = solveG2HandlesXY(A, B);
    const t0x = Math.cos(A.th), t0y = Math.sin(A.th);
    const t3x = Math.cos(B.th), t3y = Math.sin(B.th);
    cubics.push({
      p0: { x: A.x, y: A.y },
      p1: { x: A.x + t0x * h0, y: A.y + t0y * h0 },
      p2: { x: B.x - t3x * h1, y: B.y - t3y * h1 },
      p3: { x: B.x, y: B.y },
      th0: A.th, th1: B.th, k0: A.k ?? 0, k1: B.k ?? 1
    });
  }
  return cubics;
}

export function fitRampSegs(pts, nSegs, D1, lawKey, alpha, optimize = true) {
  return toRectCubics(fitRampSegsUnitR(pts, nSegs, lawKey, alpha, optimize), D1);
}
