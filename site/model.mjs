import { catalog, baseId } from "./items.mjs";
import {
  reliability,
  bridgeRates,
  boundsFor,
  median,
  targets,
} from "./reliability.mjs";
export { median };
import { HOUR, START } from "./constants.mjs";
export function quote(base, item, q, buy, sell, extra = 0) {
  const fee = catalog.get(baseId(base))?.gold;
  const gold =
    item.gold && fee
      ? Math.ceil(item.gold * q) + Math.ceil(fee * sell) + extra
      : null;
  return {
    q,
    buy,
    sell,
    gold,
    profit: sell - buy,
    eff: gold ? ((sell - buy) * 1000) / gold : null,
  };
}
export function markets(db, base, span) {
  const first = span === "max" ? START : db.end - Number(span) * HOUR;
  const count = (db.end - first) / HOUR;
  const timeline = Object.keys(db.hours)
    .map(Number)
    .filter((t) => t >= first - 24 * HOUR && t < db.end)
    .sort((a, b) => a - b);
  const hours = timeline.filter((t) => t >= first);
  const series = new Map();
  const baseKey = baseId(base);
  const partners = new Map();
  for (const t of timeline) {
    const indirect =
      t >= first ? bridgeRates(db.hours[t], db.ids, baseKey) : null;
    for (const row of db.hours[t]) {
      const [left, right] = row;
      const a = db.ids[left],
        b = db.ids[right];
      if (a === b) continue;
      if (t >= first) {
        if (!partners.has(a)) partners.set(a, new Set());
        if (!partners.has(b)) partners.set(b, new Set());
        partners.get(a).add(b);
        partners.get(b).add(a);
      }
      if (a !== baseKey && b !== baseKey) continue;
      const [id, v, q, l, h, smin, smax, bmin, bmax] = orient(
        row,
        a,
        b,
        baseKey,
      );
      if (!series.has(id)) series.set(id, []);
      const m = v / q;
      const valid = l > 0 && h > 0 && Number.isFinite(h);
      series.get(id).push({
        t,
        m,
        indirect: indirect?.(id),
        q,
        l: valid ? l : null,
        h: valid ? h : null,
        smin,
        smax,
        bmin,
        bmax,
        lo: Math.max(0.65 * m, Math.min(valid ? l : m, m)),
        hi: Math.min(1.35 * m, Math.max(valid ? h : m, m)),
      });
    }
  }
  const items = [];
  for (const [id, history] of series) {
    const a = history.filter((p) => p.t >= first);
    if (!a.length) continue;
    const recent = a.filter((p) => p.t >= db.end - 3 * HOUR),
      prior = a.filter(
        (p) => p.t < db.end - 3 * HOUR && p.t >= db.end - 6 * HOUR,
      );
    const avg = (points) => median(points.map((p) => p.m));
    const price = avg(recent) || a.at(-1).m;
    const trend =
      prior.length && recent.length ? (price / avg(prior) - 1) * 100 : null;
    const { low, high } = boundsFor(a, price);
    const volume = Math.min(
      median(a.map((p) => p.q)),
      median(recent.map((p) => p.q)),
    );
    const reported = a.filter((p) => p.l !== null);
    items.push({
      historyLow: reported.length
        ? Math.min(...reported.map((p) => p.l))
        : null,
      historyHigh: reported.length
        ? Math.max(...reported.map((p) => p.h))
        : null,
      averageLow: Math.min(...a.map((p) => p.m)),
      averageHigh: Math.max(...a.map((p) => p.m)),
      repeatedBounds:
        reported.length > 1 &&
        reported.every((p) => p.l === reported[0].l && p.h === reported[0].h),
      saved: hours.length,
      ...catalog.get(id),
      a,
      history,
      timeline,
      first,
      price,
      trend,
      low,
      high,
      volume,
      coverage: a.length / hours.length,
      current: a.at(-1).t === db.end - HOUR,
    });
  }
  return { items, count, hours: hours.length, partners };
}
function orient([, , v, q, l, h, smin, smax, bmin, bmax], a, b, base) {
  return a === base
    ? [b, v, q, l, h, smin, smax, bmin, bmax]
    : [a, q, v, 1 / h, 1 / l, bmin, bmax, smin, smax];
}
// The endpoints can occur in either order, including at different times within the hour.
export function hits(item, q, buy, sell) {
  let count = 0;
  for (const p of item.a)
    if (
      p.l != null &&
      p.h != null &&
      p.l * q <= buy + 1e-9 &&
      p.h * q >= sell - 1e-9
    )
      count++;
  return count;
}
export const weights = Object.freeze({
  profit: 32,
  volume: 24,
  persistence: 16,
  gold: 8,
  reliability: 20,
});
const keys = Object.keys(weights);
export function validWeights(values) {
  return (
    keys.every((k) => Number.isInteger(values?.[k]) && values[k] >= 0) &&
    keys.reduce((s, k) => s + values[k], 0) === 100
  );
}
export function restoreWeights(saved) {
  if (validWeights(saved)) return saved;
  const legacy = { ...saved, reliability: 0 };
  if (saved?.reliability === undefined && validWeights(legacy))
    return rebalance(legacy, "reliability", weights.reliability);
  return weights;
}
// Redistribute the remainder proportionally, preserving whole percentage points.
export function rebalance(previous, key, amount) {
  const others = keys.filter((k) => k !== key);
  const source = previous[key] === 100 ? weights : previous;
  const result = { ...source, [key]: amount };
  const fractions = others
    .map((k) => {
      const raw = (source[k] * (100 - amount)) / (100 - source[key]);
      result[k] = Math.floor(raw);
      return { k, rem: raw - result[k] };
    })
    .sort((a, b) => b.rem - a.rem);
  const left = 100 - keys.reduce((s, k) => s + result[k], 0);
  for (const { k } of fractions.slice(0, left)) result[k]++;
  return result;
}
export function scoreParts(
  trade,
  volume,
  persistence,
  cap,
  base,
  mix = weights,
  support = 0.5,
) {
  const saturate = (x, half) => x / (x + half);
  return {
    profit: mix.profit * saturate(trade.profit, Math.max(1, cap / 4)),
    volume: mix.volume * saturate(volume / trade.q, 60),
    persistence: mix.persistence * persistence,
    reliability: mix.reliability * support,
    gold:
      mix.gold *
      saturate(
        (trade.profit * catalog.get(baseId(base)).gold) / trade.gold,
        0.1,
      ),
  };
}
export function rank(
  items,
  { base, balance, share, gold, minVolume, minProfit, sort, mix = weights },
) {
  const cap = Math.floor((balance * share) / 100);
  const result = [];
  for (const item of items) {
    if (
      !item.gold ||
      !catalog.get(baseId(base))?.gold ||
      !item.current ||
      item.volume < minVolume ||
      item.coverage < 0.5
    )
      continue;

    let best;
    const max = Math.min(
      1000,
      Math.max(1, Math.floor(item.volume / 10)),
      Math.floor(cap / item.low),
    );
    for (let q = 1; q <= max; q++) {
      // Improve both bounds by at least 10% of the modelled gap.
      const [b, s] = targets(item, q);
      if (b > cap || b <= 0 || s - b < Math.max(1, minProfit)) continue;
      const trade = quote(base, item, q, b, s);
      if (trade.gold > gold) continue;
      const matched = hits(item, q, b, s);
      if (!matched) continue;
      const persistence = matched / item.saved;
      const activity = (60 * q) / item.volume;
      const parts = scoreParts(
        trade,
        item.volume,
        persistence,
        cap,
        base,
        mix,
        0,
      );
      const score =
        sort === "time"
          ? trade.profit / activity
          : sort === "gold"
            ? trade.eff
            : sort === "profit"
              ? trade.profit
              : parts.profit +
                parts.volume +
                parts.persistence +
                parts.gold +
                parts.reliability;
      // At 100% reliability all lots of an item tie. Keep the default lot preference.
      let tieBreak = 0;
      if (sort === "weighted" && mix.reliability === 100) {
        const p = scoreParts(trade, item.volume, persistence, cap, base);
        tieBreak = p.profit + p.volume + p.persistence + p.gold;
      }
      if (
        !best ||
        score > best.score + 1e-8 ||
        (Math.abs(score - best.score) < 1e-8 &&
          (tieBreak > best.tieBreak ||
            (tieBreak === best.tieBreak && persistence > best.persistence)))
      )
        best = {
          ...item,
          ...trade,
          goldPerItem: item.gold,
          tieBreak,
          score,
          parts,
          matched,
          persistence,
          activity,
        };
    }
    if (best) {
      // Pick a lot before testing it to avoid optimizing the quantity on past outcomes.
      best.validation = reliability(item, best.q, best.sell);
      best.parts.reliability = mix.reliability * best.validation.value;
      if (sort === "weighted") best.score += best.parts.reliability;
      if (best.score > 0) result.push(best);
    }
  }
  return result.sort(
    (a, b) =>
      b.score - a.score || b.tieBreak - a.tieBreak || a.activity - b.activity,
  );
}
