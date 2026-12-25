import { catalog, baseId } from "./items.mjs";
import { median, quote } from "./model.mjs";
import { GAME, HOUR } from "./constants.mjs";
export const makerDefaults = Object.freeze({
  maxGoldDiv: 240000,
  minMargin: GAME === "poe2" ? 27 : 20,
  maxInvestment: 0.55,
  minTurnover: GAME === "poe2" ? 60 : 30,
});
export const allowance = GAME === "poe2" ? 1.9 : 1;
const divine = baseId(1);

// Build both order directions in one pass. Empty or missing hours never become hits.
export function scanPairs(db) {
  const pairs = new Map(),
    rates = new Map([[divine, 1]]),
    partners = new Map();
  function add(x, y, h, v, q, l, u) {
    const key = x + "|" + y;
    if (!pairs.has(key))
      pairs.set(key, { base: x, id: y, hours: Array(24).fill(null) });
    pairs.get(key).hours[h] = { l, u, m: v / q, q };
    if (h === 0 && y === divine && q >= 30) rates.set(x, v / q);
    if (!partners.has(x)) partners.set(x, new Set());
    partners.get(x).add(y);
  }
  for (let h = 0; h < 24; h++) {
    for (const [a, b, v, q, l, u] of db.hours[db.end - (h + 1) * HOUR] ?? []) {
      const x = db.ids[a],
        y = db.ids[b];
      if (x === y || !(v > 0 && q > 0)) continue;
      add(x, y, h, v, q, l, u);
      add(y, x, h, q, v, u > 0 ? 1 / u : null, l > 0 ? 1 / l : null);
    }
  }
  const ready = [];
  for (const pair of pairs.values()) {
    const { base, id, hours } = pair,
      fx = rates.get(base),
      item = catalog.get(id);
    const recent = hours.slice(0, 3);
    if (
      !fx ||
      !item?.gold ||
      !catalog.get(base)?.gold ||
      recent.some((t) => !t || !(t.u > t.l && t.l > 0))
    )
      continue;
    const volume = Math.min(
      hours[0].q,
      median(
        hours
          .slice(0, 6)
          .filter(Boolean)
          .map((t) => t.q),
      ),
    );
    ready.push({
      ...pair,
      volume,
      fx,
      category: item.category,
      name: item.name,
      low: Math.max(...recent.map((t) => t.l)),
      high: Math.min(...recent.map((t) => t.u)),
    });
  }
  return { count: pairs.size / 2, ready, partners, rates, pairs };
}

export function economics(base, id, fx, buy, sell, extra = 0) {
  const trade = quote(base, catalog.get(id), 1, buy, sell, extra);
  if (!trade.gold || !(fx > 0 && buy > 0 && sell > buy)) return null;
  const cycles = fx / trade.profit;
  const rawGold =
    trade.gold * cycles + (base === divine ? 0 : catalog.get(divine).gold);
  return {
    ...trade,
    cycles,
    rawGold,
    goldDiv: rawGold * allowance,
    investment: buy / fx,
    profitDiv: trade.profit / fx,
    margin: trade.profit / sell,
  };
}
export function rankPairs(scan, limits) {
  const { minMargin, maxGoldDiv, maxInvestment, minTurnover } = limits;
  const results = [];
  for (const pair of scan.ready) {
    const { id, base, volume, hours, low, high, fx } = pair;
    if (volume < minTurnover) continue;
    const mid = hours[0].m;
    let buy = Math.max(Math.floor(low + 1e-8) + 1, Math.ceil(0.76 * mid));
    let sell = Math.min(Math.ceil(high - 1e-8) - 1, Math.floor(1.28 * mid));
    if (!(buy < mid && sell > mid)) continue;
    // Prefer the benchmark's ~32% sale margin. Allow higher user floors.
    const target = Math.max(0.35, minMargin / 100 + 0.03);
    if ((sell - buy) / sell > target && target < 1) {
      buy = Math.max(
        buy,
        Math.round(((2 * (1 - target)) / (2 - target)) * mid),
      );
      sell = Math.min(sell, Math.floor(buy / (1 - target) + 1e-9));
      buy = Math.ceil(sell * (1 - target) - 1e-9);
    }
    if (
      buy <= low ||
      sell >= high ||
      hours.slice(0, 3).some((t) => t.m <= buy || t.m >= sell)
    )
      continue;
    const stats = economics(base, id, fx, buy, sell);
    if (
      !stats ||
      stats.investment > maxInvestment ||
      stats.margin * 100 + 1e-8 < minMargin ||
      stats.goldDiv > maxGoldDiv
    )
      continue;
    // Avoid tiny-denomination noise while allowing smaller user budgets.
    if (
      GAME === "poe2" &&
      (stats.investment < Math.min(0.12, maxInvestment * 0.22) ||
        stats.profitDiv <
          Math.min(0.07, maxInvestment * 0.13, minMargin * 0.0026))
    )
      continue;
    const hits = (n) =>
      hours.slice(0, n).filter((t) => t && t.l > 0 && t.l <= buy && t.u >= sell)
        .length;
    const six = hits(6),
      day = hits(24);
    if (six < 4) continue;
    const score =
      (stats.profitDiv *
        Math.sqrt(Math.min(volume, 400) / 400) *
        (six / 6) ** 0.6 *
        (0.6 + (0.4 * day) / 24) *
        Math.max(0.1, 1.15 - Math.abs(stats.margin - 0.32) * 3)) /
      stats.goldDiv;
    results.push({ ...pair, ...stats, six, day, score });
  }
  return results.sort(
    (a, b) =>
      b.score - a.score ||
      a.id.localeCompare(b.id) ||
      a.base.localeCompare(b.base),
  );
}
