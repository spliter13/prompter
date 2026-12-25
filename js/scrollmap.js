// Zamienia pozycję czytania na przesunięcie tekstu i odwrotnie.
// Linie mają różną długość, więc sam tekst jechałby skokami. Wygładzenie rozkłada to na płynny ruch.
export function scrollMap(lines, total, yEnd, win) {
  const n = Math.max(2, Math.min(30000, Math.ceil(total * 2)) + 1), step = (total || 1) / (n - 1);
  const pts = [...lines, { p: total, y: yEnd }];
  if (!lines.length || pts[0].p > 0) pts.unshift({ p: 0, y: lines.length ? lines[0].y : 0 });
  let raw = new Float64Array(n);
  for (let i = 0, k = 0; i < n; i++) {
    const p = Math.min(total, i * step);
    while (k < pts.length - 2 && pts[k + 1].p <= p) k++;
    const a = pts[k], b = pts[k + 1], w = b.p - a.p;
    raw[i] = w > 0 ? a.y + (b.y - a.y) * Math.min(1, (p - a.p) / w) : b.y;
  }
  const h = Math.min(Math.floor(n / 2) - 1, Math.round(win / step));
  if (h > 0) for (let pass = 0; pass < 2; pass++) {
    // średnia krocząca; na brzegach odbicie, żeby początek i koniec zostały na miejscu
    const at = i => i < 0 ? 2 * raw[0] - raw[Math.min(n - 1, -i)] : i >= n ? 2 * raw[n - 1] - raw[Math.max(0, 2 * (n - 1) - i)] : raw[i];
    const out = new Float64Array(n);
    let sum = 0;
    for (let i = -h; i <= h; i++) sum += at(i);
    for (let i = 0; i < n; i++) { out[i] = sum / (2 * h + 1); sum += at(i + h + 1) - at(i - h); }
    raw = out;
  }
  const y = p => { const f = Math.max(0, Math.min(n - 1, p / step)), i = Math.min(n - 2, Math.floor(f)); return raw[i] + (raw[i + 1] - raw[i]) * (f - i); };
  const p = v => {
    if (v <= raw[0]) return 0;
    if (v >= raw[n - 1]) return total;
    let a = 0, b = n - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (raw[m] <= v) a = m; else b = m; }
    return Math.min(total, (a + (raw[b] > raw[a] ? (v - raw[a]) / (raw[b] - raw[a]) : 0)) * step);
  };
  return { y, p };
}
