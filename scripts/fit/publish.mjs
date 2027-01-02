import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { root, data, bind, lockEntry, builtinData, digest, validateRecord } from './catalog.mjs';
import { formatTable } from './format.mjs';
import { solve } from './solve.mjs';

const project = fileURLToPath(root);
const read = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const readIfPresent = (path) => (existsSync(new URL(path, root)) ? read(path) : undefined);
const lockFile = 'scripts/fit/provenance.json';
const pureFile = data + 'pure-double.json';

export function plan(profiles, params, progress, { keepArchive = false } = {}) {
  const files = new Map(),
    lock = read(lockFile);
  const pure = readIfPresent(pureFile) ?? {};
  const table = (name, value) => files.set(data + name + '.json', formatTable(value) + '\n');
  for (const profile of profiles) {
    const { id, kind } = profile;
    const run = (law) => {
      progress({ law });
      return solve(law, { progress });
    };
    if (!profile.custom) {
      const law = bind(profile, params);
      const current = lock[id];
      // Keep released shapes byte-for-byte when updating a library of custom
      // laws. An edit to F (or a missing/damaged table) always requires a fit.
      if (
        keepArchive &&
        current?.origin === 'archive-26b0759' &&
        current.definition === profile.fingerprint
      ) {
        const existing = builtinData(profile, (name) => readIfPresent(data + name + '.json'));
        if (current.values === digest(existing)) {
          progress({ preserved: id });
          continue;
        }
      }
      const results = run(law);
      if (kind === 'whole') table('whole-peak', results.whole);
      else {
        table('ramp/' + id, results.ramp);
        pure[id] = results.pure;
        files.set(pureFile, formatTable(pure) + '\n');
        if (results.entry27) table('exp-default-27', results.entry27);
      }
      lock[id] = lockEntry(profile, results);
      files.set(lockFile, JSON.stringify(lock, null, 2) + '\n');
      continue;
    }
    const name = 'profiles/' + id;
    const old = readIfPresent(data + name + '.json');
    const definitions = new Map();
    const add = (p) => {
      const law = bind(profile, p);
      definitions.set(law.key, law);
    };
    add({});
    for (const { params: values } of old?.variants ?? []) {
      try {
        add(values);
      } catch (error) {
        if (old.definition === profile.fingerprint) throw error;
        console.warn(id + ' · dropped obsolete slider setting ' + JSON.stringify(values));
      }
    }
    add(params);
    // Adding another slider stop does not require fitting every prior stop.
    // Never reuse a table when the expression or the slider grid changed.
    const reuse = new Map();
    if (Object.keys(params).length && old?.definition === profile.fingerprint) {
      try {
        validateRecord(profile, old.variants, old);
        for (const variant of old.variants) reuse.set(variant.key, variant);
        reuse.delete(bind(profile, params).key);
      } catch {
        // An obsolete solver version or edited values require a fresh solve.
        reuse.clear();
      }
    }
    const variants = [...definitions.keys()].sort().map((key) => {
      const law = definitions.get(key);
      if (reuse.has(key)) return reuse.get(key);
      return { key, params: law.params, ...run(law) };
    });
    table(name, { ...lockEntry(profile, variants), variants });
  }
  return files;
}

function replace(path, text) {
  if (text === undefined) {
    rmSync(path, { force: true });
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  const scratch = path + '.fit-' + process.pid;
  try {
    writeFileSync(scratch, text, { flag: 'wx' });
    renameSync(scratch, path);
  } finally {
    rmSync(scratch, { force: true });
  }
}

// Run the existing builders only after numerical validation has succeeded.
// A failed build restores existing sources, including local uncommitted edits.
export function publish(files) {
  const artifacts = [
    'spec.json',
    'src/geometry/registered.js',
    'src/geometry/registered-fits.js',
    'standalone/smooth-corner.js',
    'standalone/lite.js',
    'src/smooth-corner.d.ts',
    'src/continuous-ui.global.js',
    'specimen.html',
    'docs/continuous-corners.svg',
    'templates/reader/src/design-shapes.js',
    'templates/reader/src/theme.js',
    'templates/reader/src/v2-surface.css',
  ];
  const originals = new Map();
  for (const file of [...files.keys(), ...artifacts]) {
    const path = resolve(project, file);
    originals.set(path, existsSync(path) ? readFileSync(path, 'utf8') : undefined);
  }
  const exec = (bin, ...args) => execFileSync(bin, args, { cwd: project, stdio: 'inherit' });
  try {
    for (const [file, body] of files) replace(resolve(project, file), body);
    exec(process.execPath, 'scripts/build-ui.mjs');
    exec(process.execPath, 'scripts/art.mjs');
    if (existsSync(resolve(project, 'templates/reader/design_tokens.py'))) {
      exec('python3', '-B', 'templates/reader/design_tokens.py');
    }
  } catch (error) {
    for (const [path, value] of originals) {
      if ((existsSync(path) ? readFileSync(path, 'utf8') : undefined) !== value) replace(path, value);
    }
    throw error;
  }
}

export function exportCopy(files, folder) {
  const target = resolve(folder);
  mkdirSync(dirname(target), { recursive: true });
  mkdirSync(target, { recursive: false });
  for (const [file, text] of files) {
    const path = resolve(target, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text, { flag: 'wx' });
  }
}
