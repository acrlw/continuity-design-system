// Levenberg–Marquardt for small, dense systems. No platform BLAS or workers.
function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

// Cholesky factorization of JᵀJ + λ diag(JᵀJ). Never invert the matrix.
function step(columns, r) {
  const n = columns.length,
    rhs = columns.map((col) => -dot(col, r));
  const normal = columns.map((col, i) => columns.slice(0, i + 1).map((other) => dot(col, other)));
  return (lambda) => {
    const a = normal.map((row) => row.slice()),
      x = rhs.slice();
    for (let i = 0; i < n; i++) {
      a[i][i] += lambda * Math.max(1e-12, a[i][i]);
      for (let j = 0; j <= i; j++) {
        let d = a[i][j];
        for (let k = 0; k < j; k++) d -= a[i][k] * a[j][k];
        a[i][j] = j === i ? Math.sqrt(d) : d / a[j][j];
      }
      for (let j = 0; j < i; j++) x[i] -= a[i][j] * x[j];
      x[i] /= a[i][i];
    }
    for (let i = n - 1; i >= 0; i--) {
      for (let j = i + 1; j < n; j++) x[i] -= a[j][i] * x[j];
      x[i] /= a[i][i];
    }
    return x;
  };
}

export function minimize(residual, seed, iterations, { limit = 0.6, h = 2e-6, trace } = {}) {
  let x = seed.slice(),
    r = residual(x),
    cost = dot(r, r),
    lambda = 0.0004;
  if (!Number.isFinite(cost)) return { x, cost: Infinity };
  trace?.(cost, x);
  for (let it = 0; it < iterations; it++) {
    const columns = x.map((v, i) => {
      const probe = x.slice(),
        delta = h * (1 + Math.abs(v));
      probe[i] += delta;
      const rp = residual(probe);
      for (let j = 0; j < rp.length; j++) rp[j] = (rp[j] - r[j]) / delta;
      return rp;
    });
    const solve = step(columns, r);
    let accepted = false;
    for (let retry = 0; retry < 10; retry++) {
      const d = solve(lambda);
      const factor = Math.min(1, limit / Math.max(...d.map(Math.abs)));
      const next = x.map((v, i) => v + factor * d[i]);
      const rn = residual(next),
        value = dot(rn, rn);
      if (Number.isFinite(value) && value < cost) {
        trace?.(value, next);
        if (cost - value < Math.max(1e-17, 1e-9 * cost)) return { x: next, cost: value };
        x = next;
        r = rn;
        cost = value;
        lambda = Math.max(1e-10, lambda * 0.4);
        accepted = true;
        break;
      }
      lambda *= 6;
    }
    if (!accepted) break;
  }
  return { x, cost };
}
