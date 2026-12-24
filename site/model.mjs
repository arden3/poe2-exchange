import { catalog, baseId } from "./items.mjs";
import { HOUR, START } from "./constants.mjs";
export function median(a) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2;
}
export function boundsFor(a, price) {
  return {
    low: price * median(a.map((p) => p.lo / p.m)),
    high: price * median(a.map((p) => p.hi / p.m)),
  };
}
export function targets({ low, high }, q) {
  const step = (high - low) * 0.1;
  return [Math.ceil(q * (low + step)), Math.floor(q * (high - step))];
}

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
  const hours = Object.keys(db.hours)
    .map(Number)
    .filter((t) => t >= first && t < db.end)
    .sort((a, b) => a - b);
  const series = new Map();
  const baseKey = baseId(base);
  const partners = new Map();
  for (const t of hours) {
    for (const row of db.hours[t]) {
      const [left, right] = row;
      const a = db.ids[left],
        b = db.ids[right];
      if (a === b) continue;

      if (!partners.has(a)) partners.set(a, new Set());
      if (!partners.has(b)) partners.set(b, new Set());
      partners.get(a).add(b);
      partners.get(b).add(a);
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
  for (const [id, a] of series) {
    const recent = a.filter((p) => p.t >= db.end - 3 * HOUR),
      prior = a.filter(
        (p) => p.t < db.end - 3 * HOUR && p.t >= db.end - 6 * HOUR,
      );
    const avg = (points) => median(points.map((p) => p.m));
    const price = avg(recent) || a.at(-1).m;
    const trend =
      prior.length && recent.length ? (price / avg(prior) - 1) * 100 : null;
    const { low, high } = boundsFor(a, price);
    const latest = a.at(-1);
    const current = latest.t === db.end - HOUR;
    const day = a.filter((p) => p.t >= db.end - 24 * HOUR).map((p) => p.m);
    const reported = a.filter((p) => p.l !== null);
    items.push({
      latestVWAP: current ? latest.m : null,
      dayVWAP: {
        hours: day.length,
        low: day.length ? Math.min(...day) : null,
        high: day.length ? Math.max(...day) : null,
      },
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
      price,
      trend,
      historical: { low, high },
      low: latest.lo,
      high: latest.hi,
      volume: current ? latest.q : 0,
      current,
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
  profit: 50,
  volume: 38,
  gold: 12,
});
const keys = Object.keys(weights);
export function validWeights(values) {
  return (
    keys.every((k) => Number.isInteger(values?.[k]) && values[k] >= 0) &&
    keys.reduce((s, k) => s + values[k], 0) === 100
  );
}
export function restoreWeights(saved) {
  if (
    !keys.every(
      (k) => Number.isInteger(saved?.[k]) && saved[k] >= 0 && saved[k] <= 100,
    )
  )
    return weights;
  const total = keys.reduce((sum, k) => sum + saved[k], 0);
  if (
    !total ||
    total > 100 ||
    (total < 100 &&
      total + (saved.persistence ?? 0) + (saved.reliability ?? 0) !== 100)
  )
    return weights;
  // Keep the remaining priorities proportional when migrating older preferences.
  const raw = keys.map((k) => ({ k, value: (100 * saved[k]) / total }));
  const mix = Object.fromEntries(
    raw.map(({ k, value }) => [k, Math.floor(value)]),
  );
  const remaining = 100 - keys.reduce((s, k) => s + mix[k], 0);
  for (const { k } of raw
    .sort((a, b) => (b.value % 1) - (a.value % 1))
    .slice(0, remaining))
    mix[k]++;
  return mix;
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
export function scoreParts(trade, volume, cap, base, mix = weights) {
  const saturate = (x, half) => x / (x + half);
  return {
    profit: mix.profit * saturate(trade.profit, Math.max(1, cap / 4)),
    volume: mix.volume * saturate(volume / trade.q, 60),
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
      !(item.high > item.low && item.low > 0)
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
      const activity = (60 * q) / item.volume;
      const parts = scoreParts(trade, item.volume, cap, base, mix);
      const score =
        sort === "time"
          ? trade.profit / activity
          : sort === "gold"
            ? trade.eff
            : sort === "profit"
              ? trade.profit
              : parts.profit + parts.volume + parts.gold;
      if (
        !best ||
        score > best.score + 1e-8 ||
        (Math.abs(score - best.score) < 1e-8 && activity < best.activity)
      )
        best = {
          ...item,
          ...trade,
          goldPerItem: item.gold,
          score,
          parts,
          activity,
        };
    }
    if (best) {
      // Historical comparisons run only after the latest-hour proposal is fixed.
      const [buy, sell] = targets(item.historical, best.q);
      best.historyOrder = { buy, sell, profit: Math.max(0, sell - buy) };
      result.push(best);
    }
  }
  return result.sort(
    (a, b) =>
      b.score - a.score || a.activity - b.activity || a.id.localeCompare(b.id),
  );
}
