// These are contracts for the numerical solvers, not a second copy of their data.
// Validate before writing any generated files, including during a local rebuild.
import assert from 'node:assert/strict';

function matrix(rows, height, width, name) {
  assert.ok(Array.isArray(rows) && rows.length === height, name + ': expected ' + height + ' rows');
  for (const [i, row] of rows.entries()) {
    assert.ok(
      Array.isArray(row) && row.length === width && row.every(Number.isFinite),
      name + '[' + i + ']: expected ' + width + ' finite numbers'
    );
  }
}

export function checkRampTable(fit, name) {
  for (const n of [3, 4, 8, 16]) {
    const groups = fit.blocks?.[n];
    const cuts = [0, ...(fit.cuts?.[n] ?? []), 1];
    const label = name + ' ' + n + 'C';
    assert.equal(groups?.length, Math.ceil(n / 4), label + ': wrong group count');
    assert.equal(cuts.length, groups.length + 1, label + ': wrong number of cuts');
    for (const [i, rows] of groups.entries()) {
      const key = label + ' group ' + i;
      assert.ok(Number.isFinite(cuts[i]) && cuts[i] < cuts[i + 1], key + ': cuts must increase');
      assert.ok(
        rows.length >= 4 && rows[0][0] === 0.5 && rows.at(-1)[0] === 88,
        key + ': expected coverage from 0.5 to 88 degrees'
      );
      matrix(
        rows.map((row) => row[1]),
        rows.length,
        n === 3 ? 8 : 12,
        key
      );
      for (const [j, row] of rows.entries()) {
        assert.ok(
          row.length === 2 && Number.isFinite(row[0]) && (!j || row[0] > rows[j - 1][0]),
          key + '[' + j + ']: angles must increase'
        );
      }
      if (fit.splitAt != null && n !== 3) {
        const pivot = rows.findIndex((row) => row[0] === fit.splitAt);
        assert.ok(
          pivot >= 3 && rows.length - pivot >= 4,
          key + ': need four samples on each side of splitAt'
        );
      }
    }
  }
}

export function checkPureTable(rows, name) {
  if (rows?.[0]?.length === 5) return matrix(rows, 42, 5, name);
  assert.ok(
    rows?.length >= 2 && rows[0][0] === 4 && rows.at(-1)[0] === 45,
    name + ': expected 4 to 45 degrees'
  );
  for (const [i, row] of rows.entries()) {
    assert.ok(
      row.length === 2 && Number.isFinite(row[0]) && (!i || row[0] > rows[i - 1][0]),
      name + ': invalid angle'
    );
  }
  matrix(
    rows.map((r) => r[1]),
    rows.length,
    5,
    name
  );
}

export function checkControlTable(table, name, counts) {
  for (const n of counts) matrix(table[n], n, 6, name + ' ' + n + 'C');
}

export function validateFitTables(read, rampIds) {
  const pure = read('pure-double');
  assert.deepEqual(Object.keys(pure).sort(), [...rampIds].sort(), 'pure-double: inconsistent curve IDs');
  for (const id of rampIds) {
    checkPureTable(pure[id], 'pure-double ' + id);
    checkRampTable(read('ramp/' + id), id);
  }
  for (const [name, counts] of [
    ['exp-default-27', [4, 8, 16]],
    ['whole-peak', [2, 4, 8, 16]],
  ]) {
    const table = read(name);
    checkControlTable(table, name, counts);
  }
  matrix(read('squircle-3c'), 120, 3, 'squircle-3c');
  matrix(read('squircle-4c-low'), 4, 4, 'squircle-4c-low');
  matrix(read('squircle-4c'), 118, 4, 'squircle-4c');
  const high = read('squircle-high');
  for (const n of [4, 8, 16]) {
    const rows = high[n],
      name = 'squircle-high ' + n;
    matrix(rows, rows?.length, 5 * n - 2, name);
    assert.ok(rows[0]?.[0] === 2.005 && rows.at(-1)[0] === 8, name + ': expected exponents from 2.005 to 8');
    // An equal exponent marks the boundary of two branches.
    for (let i = 1; i < rows.length; i++)
      assert.ok(rows[i][0] >= rows[i - 1][0], name + ': exponents must not decrease');
  }
}
