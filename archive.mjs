import { LEAGUE } from "./site/constants.mjs";
export function digest(markets, paths, league = LEAGUE) {
  const index = new Map(paths.map((k, i) => [k, i]));
  function code(k) {
    if (!index.has(k)) index.set(k, paths.push(k) - 1);
    return index.get(k);
  }
  const rows = [];
  for (const m of markets) {
    if (m.league !== league) continue;
    const [a, b] = m.market_pair,
      v = m.volume_traded[a],
      q = m.volume_traded[b];
    if (!v || !q) continue;
    const ratios = [m.lowest_ratio, m.highest_ratio]
      .map((x) => x[a] / x[b])
      .sort((x, y) => x - y);
    // Preserve volume even if a digest has no usable extremes.
    const [l, h] = ratios.every((x) => Number.isFinite(x) && x > 0)
      ? ratios
      : [null, null];
    rows.push([
      code(a),
      code(b),
      v,
      q,
      l,
      h,
      m.lowest_stock[b],
      m.highest_stock[b],
      m.lowest_stock[a],
      m.highest_stock[a],
    ]);
  }
  return rows;
}
export const dayKey = (t) => new Date(t * 1000).toISOString().slice(0, 10);
