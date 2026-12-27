// Keep numerical rows on one line. Preserve the full precision of a JS number.
export function formatTable(value, depth = 0) {
  const array = Array.isArray(value);
  if (value === null || typeof value !== 'object' || (array && typeof value[0] === 'number')) {
    return JSON.stringify(value, (_, x) => {
      if (typeof x === 'number' && !Number.isFinite(x)) throw new Error('Non-finite fit coefficient');
      return x;
    });
  }
  const indent = '  '.repeat(depth);
  const lines = Object.entries(value).map(
    ([key, item]) => indent + '  ' + (array ? '' : JSON.stringify(key) + ': ') + formatTable(item, depth + 1)
  );
  if (!lines.length) return array ? '[]' : '{}';
  return (array ? '[' : '{') + '\n' + lines.join(',\n') + '\n' + indent + (array ? ']' : '}');
}
