import { registeredCurves } from './registered.js';
import { createGeometryCache } from './cache.js';

/**
 * 默认用三次多项式定义曲率。界面每侧用两段七次 Bézier，SVG 单独拟合三次曲线。
 * 矩形内缩传外框尺寸，胶囊内缩传内框尺寸。两种路径都使用内框局部坐标。
 */
export const EXP_QUOT = (u, a) => u <= 0 ? 0 : (u >= 1 ? 1 : 1 / (1 + Math.exp(-a * (1 / (1 - u) - 1 / u))));
export const SMOOTH_LAWS = {
  'exp-default': { label:'G∞ 指数商 · a = √3/2', kind:'ramp', F: u => EXP_QUOT(u, Math.sqrt(3)/2) },
  'exp-soft':    { label:'G∞ 缓肩指数商（a = 0.45）',   kind:'ramp', F: u => EXP_QUOT(u, 0.45) },
  'exp-steep':   { label:'G∞ 陡肩指数商（a = 2.0）',    kind:'ramp', F: u => EXP_QUOT(u, 2.0) },
  'bump':        { label:'G∞ 整角单峰（无圆弧平台）',   kind:'whole', F: v => (v <= 0 || v >= 1) ? 0 : Math.exp(-0.55 * (1 / (v * (1 - v)) - 4)) },
  'poly-g5':     { label:'G⁵ 七次多项式（order = 5）',  kind:'ramp', F: u => u<=0?0:u>=1?1:Math.pow(u,4)*(35+u*(-84+u*(70-20*u))) },
  'poly-g4':     { label:'G⁴ 五次多项式（order = 4）',  kind:'ramp', F: u => u<=0?0:u>=1?1:u*u*u*(10+u*(-15+6*u)) },
  'poly-g3':     { label:'G³ 三次多项式（order = 3）',  kind:'ramp', F: u => u<=0?0:u>=1?1:u*u*(3-2*u) },
  'poly-g2':     { label:'G² 欧拉回旋曲线（Clothoid）', kind:'ramp', F: u => Math.max(0,Math.min(1,u)) },
  'cubic-g3':    { label:'G²/G³ 单段贝塞尔 1C+1A+1C（圆心内移 k*）', kind:'cubic_g3', shiftK:null, F: u => u },
  'cubic-g3-k5': { label:'G² 单段贝塞尔 1C+1A+1C（工程推荐 k = 1/5）', kind:'cubic_g3', shiftK:0.2,  F: u => u },
  'cubic-g2':    { label:'G² 单段贝塞尔 1C+1A+1C (Blog 1)', kind:'cubic_g2', F: u => u },
  'squircle-4':  { label:'超椭圆 Squircle（Lamé）', kind:'squircle', n: 4, F: u => u },
  'circle':      { label:'G¹ 传统 1/4 圆弧（对照）',    kind:'circle', F: () => 1 },
  'micro':       { label:'纸感微圆角（5px）',           kind:'micro', F: () => 1 }
};

// A curve definition is immutable. Two canvases can use the same id with different controls.
const normalizedKeys = new WeakMap();
function curveParams(id, values) {
  const law = SMOOTH_LAWS[id];
  if (!law?.custom) return undefined;
  const params = {};
  for (const [name, field] of Object.entries(law.parameters)) {
    const { min, max, step } = field;
    const raw = values?.[name] ?? field.default;
    if (!Number.isFinite(raw)) throw new RangeError('Expected a finite curve parameter: ' + name);
    const tick = Math.round((Math.max(min, Math.min(max, raw)) - min) / step);
    params[name] = Math.min(max, Math.max(min, +(min + tick * step).toPrecision(14)));
  }
  return Object.freeze(params);
}

for (const { id, label, kind, parameters, F } of registeredCurves) {
  if (id in SMOOTH_LAWS) throw new Error('Duplicate curve id: ' + id);
  for (const field of Object.values(parameters)) Object.freeze(field);
  const law = { id, label, kind, parameters: Object.freeze(parameters), custom: true, evaluate: F };
  SMOOTH_LAWS[id] = law;
  law.defaults = curveParams(id);
  law.F = u => F(u, law.defaults);
}

// Keep variant keys out of exports. Reconstruct evicted variants from ordered values without changing the registry.
const curveVariants = createGeometryCache(256);
export function curveKey({ law, params }) {
  if (!params || !SMOOTH_LAWS[law]?.custom) return law;
  const def = SMOOTH_LAWS[law];
  const cached = normalizedKeys.get(params);
  if (cached?.id === law) return cached.key;
  const normalized = curveParams(law, params);
  const names = Object.keys(def.parameters);
  const key = names.every(k => normalized[k] === def.defaults[k]) ? law
    : law + '~' + names.map(k => normalized[k]).join(',');
  if (Object.isFrozen(params) && typeof params === 'object') normalizedKeys.set(params, { id: law, key });
  return key;
}
export function resolveSmoothLaw(key) {
  if (typeof key !== 'string') return undefined;
  if (Object.hasOwn(SMOOTH_LAWS, key)) return SMOOTH_LAWS[key];
  if (!key.includes('~')) return undefined;
  const known = curveVariants.get(key);
  if (known) return known;
  const parts = key.split('~'), [id, encoded] = parts, def = SMOOTH_LAWS[id];
  if (parts.length !== 2 || !def?.custom) return undefined;
  const names = Object.keys(def.parameters), fields = encoded.split(',');
  if (fields.length !== names.length || fields.some(value => !value.trim())) return undefined;
  const params = curveParams(id, Object.fromEntries(names.map((k, i) => [k, Number(fields[i])])));
  if (curveKey({law:id, params}) !== key) return undefined;
  const bound = Object.freeze({ ...def, F: u => def.evaluate(u, params) });
  curveVariants.set(key, bound);
  return bound;
}
for (const law of Object.values(SMOOTH_LAWS)) Object.freeze(law);
Object.freeze(SMOOTH_LAWS);
