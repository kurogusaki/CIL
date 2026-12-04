export function diffLines(before = [], after = []) {
  const n = before.length;
  const m = after.length;
  const table = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i][j] = before[i] === after[j]
        ? table[i + 1][j + 1] + 1
        : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) { out.push({ type: "same", text: before[i] }); i += 1; j += 1; }
    else if (table[i + 1][j] >= table[i][j + 1]) { out.push({ type: "remove", text: before[i] }); i += 1; }
    else { out.push({ type: "add", text: after[j] }); j += 1; }
  }
  while (i < n) { out.push({ type: "remove", text: before[i] }); i += 1; }
  while (j < m) { out.push({ type: "add", text: after[j] }); j += 1; }
  return out;
}
