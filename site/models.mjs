import { HOUR } from "./constants.mjs";
import { baseId } from "./items.mjs";
import { median, rank } from "./model.mjs";

export const labels = {
  three: "3h detrended",
  five: "5h detrended",
  baseline: "6-day baseline",
  latest: "Latest hourly extremes",
};
export const alternatives = ["three", "five", "baseline"];

// Each day is a fixed 24-hour block. Never smooth across a missing hour.
export function band(logs, radius) {
  const residuals = [];
  for (let j = 0; j < logs.length; j++) {
    const part = logs.slice(Math.max(0, j - radius), j + radius + 1);
    if (part.every(Number.isFinite)) {
      residuals.push(
        logs[j] - part.reduce((sum, x) => sum + x, 0) / part.length,
      );
    }
  }
  if (residuals.length < 12) return null;
  residuals.sort((a, b) => a - b);
  function percentile(p) {
    const t = p * (residuals.length - 1),
      i = Math.floor(t);
    return (
      residuals[i] +
      (t - i) * ((residuals[i + 1] ?? residuals[i]) - residuals[i])
    );
  }
  return Math.expm1(percentile(0.9) - percentile(0.1));
}

export function prepareModels(db, base, items) {
  const index = db.ids
    .map((id, i) => (id === baseId(base) ? i : -1))
    .filter((i) => i >= 0);
  const logs = new Map(
    items.filter((i) => i.current).map((i) => [i.id, Array(168).fill(null)]),
  );
  for (let t = 0; t < 168; t++) {
    for (const [a, b, v, q] of db.hours[db.end - (168 - t) * HOUR] ?? []) {
      const direct = index.includes(a);
      if (!direct && !index.includes(b)) continue;
      const series = logs.get(db.ids[direct ? b : a]);
      if (series && v > 0 && q > 0)
        series[t] = Math.log(direct ? v / q : q / v);
    }
  }
  const sets = { latest: items, three: [], five: [], baseline: [] };
  for (const i of items) {
    const a = logs.get(i.id);
    if (!a) continue;
    const prior = Array.from({ length: 6 }, (_, j) =>
      band(a.slice(j * 24, j * 24 + 24), 1),
    ).filter(Number.isFinite);
    const widths = {
      three: band(a.slice(-24), 1),
      five: band(a.slice(-24), 2),
      baseline: prior.length >= 3 ? median(prior) : null,
    };
    for (const k of alternatives) {
      const w = widths[k];
      if (w === null) continue;
      const factor = Math.sqrt(1 + w);
      sets[k].push({
        ...i,
        low: i.latestVWAP / factor,
        high: i.latestVWAP * factor,
        days: prior.length,
      });
    }
  }
  return sets;
}

export function compare(sets, settings, category = "") {
  const positions = {},
    lists = {};
  for (const key of Object.keys(labels)) {
    const rows = rank(sets[key], settings);
    lists[key] = rows;
    const scoped = category
      ? rows.filter((r) => r.category === category)
      : rows;
    positions[key] = new Map(
      scoped.map((r, n) => [r.id, { row: r, rank: n + 1 }]),
    );
  }
  const ranked = lists[settings.model] ?? lists.three;
  const agreement = (id) =>
    alternatives.filter((k) => positions[k].get(id)?.rank <= 10);
  return { ranked, positions, agreement };
}
