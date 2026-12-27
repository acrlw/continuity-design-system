// The build and the fitter use the same definition parser. Only the validated
// numerical expression is evaluated. No algorithm module is imported.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { Script } from 'node:vm';
import { compileCurves } from '../lib/curve-definitions.mjs';
import { EXP_QUOT, SMOOTH_LAWS } from '../../src/geometry/laws.js';
import { checkControlTable, checkPureTable, checkRampTable } from '../lib/fit-tables.mjs';

export const root = new URL('../../', import.meta.url);
export const data = 'src/geometry/data/';
export const digest = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const formatVersion = 1;

export function catalog() {
  const laws = new Map(),
    names = new Set();
  for (const [id, law] of Object.entries(SMOOTH_LAWS)) {
    if (law.custom) continue;
    names.add(id);
    if (law.kind !== 'ramp' && law.kind !== 'whole') continue;
    const code = String(law.F);
    const fingerprint = digest([law.kind, code, code.includes('EXP_QUOT') ? String(EXP_QUOT) : '']);
    laws.set(id, { id, kind: law.kind, F: law.F, fingerprint });
  }
  const profiles = compileCurves(
    new URL('src/algorithms/', root),
    ({ id, label, kind, parameters }, code) => {
      if (names.has(id)) throw new Error('Reserved curve id: ' + id);
      const fingerprint = digest([
        kind,
        code,
        Object.entries(parameters).map(([k, p]) => [k, p.min, p.max, p.step, p.default]),
      ]);
      const F = new Script('"use strict";(' + code + ')').runInNewContext();
      laws.set(id, { id, label, kind, parameters, custom: true, F, fingerprint });
    }
  );
  return { laws, profiles };
}

// Match curveKey() exactly. An optimized slider position must never replace
// another. Reject misspellings or off-grid requests instead of rounding them.
export function bind(law, requested = {}) {
  const parameters = law.parameters ?? {},
    params = {};
  for (const key of Object.keys(requested)) {
    if (!Object.hasOwn(parameters, key)) throw new Error(law.id + ': unknown parameter ' + key);
  }
  let isDefault = true;
  for (const [key, control] of Object.entries(parameters)) {
    const v = requested[key] ?? control.default;
    const ticks = (v - control.min) / control.step;
    const i = Math.round(ticks);
    const actual = Math.min(
      control.max,
      Math.max(control.min, +(control.min + i * control.step).toPrecision(14))
    );
    // Use a fraction of a tick, matching the curve compiler, not a fixed
    // tolerance in the user's units. Accept the exact quantized UI value too.
    if (
      !Number.isFinite(v) ||
      !Number.isSafeInteger(i) ||
      i < 0 ||
      i > Math.round((control.max - control.min) / control.step) ||
      (v !== actual && Math.abs(ticks - i) >= 1e-8)
    )
      throw new Error(law.id + ': ' + key + ' outside the slider grid');
    params[key] = actual;
    if (i !== Math.round((control.default - control.min) / control.step)) isDefault = false;
  }
  const key = isDefault ? law.id : law.id + '~' + Object.values(params).join(',');
  const F = law.custom ? (u) => law.F(u, params) : law.F;
  return { ...law, F, params, key };
}

export function builtinData(profile, read) {
  const { id, kind } = profile;
  if (kind === 'whole') return { whole: read('whole-peak') };
  const result = { ramp: read('ramp/' + id), pure: read('pure-double')?.[id] };
  if (id === 'exp-default') result.entry27 = read('exp-default-27');
  return result;
}

export function checkResults(profile, results) {
  if (profile.kind === 'whole') checkControlTable(results.whole, profile.id, [2, 4, 8, 16]);
  else {
    checkRampTable(results.ramp, profile.id);
    checkPureTable(results.pure, profile.id);
    if (profile.id === 'exp-default') checkControlTable(results.entry27, profile.id, [4, 8, 16]);
  }
}

export function lockEntry(profile, results, origin = 'solver-v' + formatVersion) {
  return { origin, definition: profile.fingerprint, values: digest(results) };
}

// Show the actual table keys, including parameter combinations. A newly
// registered curve remains drawable before it has dedicated coefficients.
export function inventory(laws) {
  const read = (file) => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
  const records = read('scripts/fit/provenance.json');
  return [...laws.values()].map((profile) => {
    const { id, kind, custom, fingerprint } = profile;
    const path = data + 'profiles/' + id + '.json';
    const record = custom ? (existsSync(new URL(path, root)) ? read(path) : null) : records[id];
    const status = !record ? 'runtime' : record.definition === fingerprint ? record.origin : 'stale';
    const keys = record?.variants?.map((row) => row.key).join(' ') ?? '';
    return [id, kind, status, keys].filter(Boolean).join('  ');
  });
}

export function validateRecord(profile, results, record) {
  const stale = (detail) =>
    new Error(profile.id + ': ' + detail + '. Run npm run fit -- ' + profile.id + ' --write');
  if (record?.definition !== profile.fingerprint) throw stale('curve definition changed');
  if (record.values !== digest(results)) throw stale('fitted data changed');
  if (profile.custom) {
    if (record.origin !== 'solver-v' + formatVersion || !Array.isArray(results) || !results.length)
      throw stale('invalid fit record');
    const seen = new Set();
    for (const variant of results) {
      const { key } = bind(profile, variant.params);
      if (key !== variant.key || seen.has(key)) throw stale('invalid parameter key');
      checkResults(profile, variant);
      seen.add(key);
    }
  } else checkResults(profile, results);
}

// Each fitted custom law has one file. Register only the parameter values
// actually optimized. Other positions keep the live, monotone fallback.
export function assembleFits(laws, lock, read, files) {
  const imports = [],
    entries = [];
  for (const profile of laws.values()) {
    if (!profile.custom) {
      validateRecord(profile, builtinData(profile, read), lock[profile.id]);
      continue;
    }
    if (!files.has(profile.id)) continue;
    const { variants, ...record } = read('profiles/' + profile.id);
    validateRecord(profile, variants, record);
    const name = 'optimizedProfile' + imports.length;
    imports.push('import ' + name + " from './data/profiles/" + profile.id + ".json' with { type: 'json' };");
    variants.forEach(({ key }, i) =>
      entries.push('  ' + JSON.stringify(key) + ': ' + name + '.variants[' + i + ']')
    );
  }
  return [
    '// Generated by npm run build:ui. Run npm run fit to update data.',
    ...imports,
    'export const registeredFits = {' + (entries.length ? '\n' + entries.join(',\n') + '\n' : '') + '};',
    '',
  ].join('\n');
}
