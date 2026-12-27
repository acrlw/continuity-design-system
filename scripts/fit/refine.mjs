// Rows are independent knots of a piecewise-linear parameter table. After a
// split, recheck both halves, including every global grid tick in the interval.
export function refine(rows, { label, accept, midpoint, step }) {
  rows.sort((a, b) => a[0] - b[0]);
  const result = [rows[0]];
  function interval(left, right, depth) {
    const [a, p] = left,
      [b, q] = right;
    const check = (angle, mid = false) => {
      const t = (angle - a) / (b - a);
      return accept(
        angle,
        p.map((v, j) => v + t * (q[j] - v)),
        left,
        right,
        mid
      );
    };
    function split() {
      const m = (a + b) / 2;
      if (depth >= 20 || result.length >= 640)
        throw new RangeError(label + ' at ' + m + '°: unresolved interpolation');
      const r = [
        m,
        midpoint(
          m,
          p.map((v, i) => (v + q[i]) / 2),
          depth
        ),
      ];
      interval(left, r, depth + 1);
      interval(r, right, depth + 1);
    }
    if (!check((a + b) / 2, true)) return split();
    for (const f of [1 / 8, 1 / 4, 3 / 4, 7 / 8]) if (!check(a + (b - a) * f)) return split();
    const scale = Math.round(1 / step);
    for (let i = Math.floor(a * scale) + 1; i < b * scale; i++) {
      if (!check(i / scale)) return split();
    }
    result.push(right);
  }
  for (let i = 1; i < rows.length; i++) interval(rows[i - 1], rows[i], 0);
  return result;
}
