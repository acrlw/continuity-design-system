// Classic scripts are built from a small ESM subset. Reject new module syntax at build time.
import { Script } from 'node:vm';

export function classicBody(source) {
  const body = source.replace(/^export (?=(?:function|const) )/gm, '').trimEnd();
  new Script('"use strict";\n' + body);
  return body;
}

function marker(source, line) {
  const at = source.indexOf(line);
  if (at < 0 || at !== source.lastIndexOf(line) || (at && source[at-1] !== '\n') ||
      !/^(?:\r?\n|$)/.test(source.slice(at + line.length))) {
    throw new Error('Expected one standalone marker: ' + line);
  }
  return at;
}

export function embedProfiles(text, lines) {
  const start = '// BEGIN generated profiles';
  const first = marker(text, start), last = marker(text, '// END generated profiles');
  if (first >= last) throw new Error('Invalid profile boundaries');
  return text.slice(0, first) + [start, ...lines, text.slice(last)].join('\n');
}

export function embedGeometry(html, source) {
  return embedScript(html, 'geometry', source.slice(0, marker(source, '// END shared geometry')));
}

export function embedScript(html, label, source) {
  const begin = '// BEGIN generated ' + label;
  const start = marker(html, begin) + begin.length;
  const end = marker(html, '// END generated ' + label);
  const body = classicBody(source);
  if (start >= end || !body || /<\/?script\b/i.test(body) || /<\/?script\b/i.test(html.slice(start, end))) {
    throw new Error('Invalid inline boundaries for ' + label);
  }
  return html.slice(0, start) + '\n' + body + '\n' + html.slice(end);
}
