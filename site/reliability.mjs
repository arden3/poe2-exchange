// An in-game check compares equal quantities on both sides of a market.
// Retain the target at the time of the check, even if a subsequent rank picks a different lot.
const hour = 3600000;
export function recentChecks(entries, now = Date.now()) {
  if (!Array.isArray(entries)) return [];
  const slots = new Map();
  for (const row of entries) {
    if (
      !row ||
      !Number.isFinite(row.time) ||
      row.time > now ||
      now - row.time >= 7 * 24 * hour ||
      !Number.isFinite(row.target) ||
      row.target <= 0 ||
      !Number.isFinite(row.observed) ||
      row.observed < 0 ||
      !Number.isSafeInteger(row.qty) ||
      row.qty < 1
    )
      continue;
    const slot = Math.floor(row.time / hour);
    if (!slots.has(slot) || slots.get(slot).time <= row.time)
      slots.set(slot, row);
  }
  return [...slots.values()].sort((a, b) => a.time - b.time);
}
export function reliability(entries, now = Date.now()) {
  const checks = recentChecks(entries, now);
  // Two neutral checks reduce the influence of a small sample.
  const support = checks.reduce(
    (sum, c) => sum + Math.min(c.observed / c.target, 1),
    0,
  );
  return { value: (1 + support) / (2 + checks.length), count: checks.length };
}
