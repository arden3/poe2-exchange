import { catalog, baseId } from "./items.mjs";
import { HOUR, START } from "./constants.mjs";
export function median(a) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2;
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
  for (const t of hours)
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
    const low = price * median(a.map((p) => p.lo / p.m)),
      high = price * median(a.map((p) => p.hi / p.m));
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
      saved: hours.length,
      ...catalog.get(id),
      a,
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
export const weights = { profit: 40, volume: 30, persistence: 20, gold: 10 };
export function scoreParts(trade, volume, persistence, cap, base) {
  const saturate = (x, half) => x / (x + half);
  return {
    profit: weights.profit * saturate(trade.profit, Math.max(1, cap / 4)),
    volume: weights.volume * saturate(volume / trade.q, 60),
    persistence: weights.persistence * persistence,
    gold:
      weights.gold *
      saturate(
        (trade.profit * catalog.get(baseId(base)).gold) / trade.gold,
        0.1,
      ),
  };
}
export function rank(
  items,
  { base, balance, share, gold, minVolume, minProfit, sort },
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
      const step = (item.high - item.low) * 0.1;
      const b = Math.ceil(q * (item.low + step)),
        s = Math.floor(q * (item.high - step));
      if (b > cap || b <= 0 || s - b < Math.max(1, minProfit)) continue;
      const trade = quote(base, item, q, b, s);
      if (trade.gold > gold) continue;
      const matched = hits(item, q, b, s);
      if (!matched) continue;
      const persistence = matched / item.saved;
      const activity = (60 * q) / item.volume;
      const parts = scoreParts(trade, item.volume, persistence, cap, base);
      const score =
        sort === "time"
          ? trade.profit / activity
          : sort === "gold"
            ? trade.eff
            : sort === "profit"
              ? trade.profit
              : parts.profit + parts.volume + parts.persistence + parts.gold;
      if (
        !best ||
        score > best.score + 1e-8 ||
        (Math.abs(score - best.score) < 1e-8 && persistence > best.persistence)
      )
        best = {
          ...item,
          ...trade,
          goldPerItem: item.gold,
          score,
          parts,
          matched,
          persistence,
          activity,
        };
    }
    if (best?.score > 0) result.push(best);
  }
  return result.sort((a, b) => b.score - a.score || a.activity - b.activity);
}
