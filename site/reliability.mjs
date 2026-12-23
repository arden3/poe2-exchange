import { HOUR } from "./constants.mjs";
import { baseId } from "./items.mjs";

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

// Each bridge stores units of the intermediary per one unit of the other item.
export function bridgeRates(rows, ids, base) {
  const hubs = new Map(
    [0, 1, 2]
      .map(baseId)
      .filter((id) => id !== base)
      .map((id) => [id, new Map()]),
  );
  for (const [left, right, v, q] of rows) {
    const a = ids[left],
      b = ids[right];
    if (hubs.has(a)) hubs.get(a).set(b, v / q);
    if (hubs.has(b)) hubs.get(b).set(a, q / v);
  }
  return (id) => {
    const prices = [];
    for (const [hub, rates] of hubs) {
      if (hub !== id && rates.has(id) && rates.get(base) > 0)
        prices.push(rates.get(id) / rates.get(base));
    }
    return prices.length ? median(prices) : null;
  };
}

const trials = new WeakMap();
function forecasts(item) {
  if (trials.has(item)) return trials.get(item);
  const history = new Map((item.history ?? item.a).map((p) => [p.t, p]));
  const rows = [];
  let streak = 0,
    previous;
  for (const t of item.timeline ?? []) {
    streak = t === previous + HOUR ? streak + 1 : 1;
    previous = t;
    if (streak < 25 || t < item.first || !history.has(t - HOUR)) continue;
    const train = [];
    for (let i = 1; i <= 24; i++) {
      const p = history.get(t - i * HOUR);
      if (p) train.push(p);
    }
    if (train.length < 12) continue;
    const recent = train.filter((p) => p.t >= t - 3 * HOUR);
    const price = median(recent.map((p) => p.m));
    const volume = Math.min(
      median(train.map((p) => p.q)),
      median(recent.map((p) => p.q)),
    );
    rows.push({
      ...boundsFor(train, price),
      max: Math.max(1, Math.floor(volume / 10)),
      actual: history.get(t),
    });
  }
  trials.set(item, rows);
  return rows;
}

// Four neutral observations limit the effect of thin samples.
const rate = (hits, n) => (hits + 2) / (n + 4);
export function reliability(item, q, sell) {
  let count = 0,
    hits = 0,
    buySide = 0,
    sellSide = 0,
    active = 0;
  for (const f of forecasts(item)) {
    if (q > f.max) continue;
    const [b, s] = targets(f, q);
    if (b <= 0 || s <= b) continue;
    const p = f.actual;
    if (p && (p.l == null || p.h == null)) continue;
    count++;
    if (!p) continue; // A saved but inactive hour missed both targets.
    if (p.l * q <= b + 1e-9 && p.h * q >= s - 1e-9) hits++;
    active++;
    const total = p.m * q,
      mid = (b + s) / 2;
    if (total < mid && total <= b * 1.05) buySide++;
    if (total > mid && total >= s * 0.95) sellSide++;
  }
  let paired = 0,
    agree = 0,
    stock = 0,
    enough = 0;
  for (const p of item.a) {
    if (p.indirect > 0) {
      paired++;
      if (Math.abs(p.indirect / p.m - 1) <= 0.1 + 1e-9) agree++;
    }
    if ([p.smax, p.bmax, p.q].every(Number.isFinite)) {
      stock++;
      if (p.smax >= q && p.bmax >= sell && p.q >= 2 * q) enough++;
    }
  }
  const forward = rate(hits, count);
  const support =
    0.5 +
    (0.5 *
      Math.sqrt(
        Math.min(1, (4 * buySide) / (active || 1)) *
          Math.min(1, (4 * sellSide) / (active || 1)),
      ) *
      active) /
      (active + 4);
  const cross = rate(agree, paired),
    depth = rate(enough, stock);
  const value = 0.4 * forward + 0.35 * support + 0.15 * cross + 0.1 * depth;
  return {
    value,
    forward,
    support,
    cross,
    depth,
    count,
    hits,
    active,
    buySide,
    sellSide,
    paired,
    agree,
    stock,
    enough,
  };
}
