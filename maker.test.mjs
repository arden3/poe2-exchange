import test from "node:test";
import assert from "node:assert/strict";
import {
  scanPairs,
  rankPairs,
  makerDefaults,
  economics,
} from "./site/maker.mjs";

const ids = ["CurrencyRerollRare", "TalismanRabbit", "CurrencyModValues"];
function sample(n = 6) {
  const hours = {};
  for (let h = 0; h < n; h++) {
    hours[(23 - h) * 3600] = [
      h % 2 ? [0, 1, 1200, 100, 9, 15] : [1, 0, 100, 1200, 1 / 15, 1 / 9],
      [0, 2, 2500, 100, 24, 26],
    ];
  }
  return { ids, end: 24 * 3600, hours };
}
test("scan merges reversed rows and enforces all four limits", () => {
  const scan = scanPairs(sample());
  assert.equal(scan.count, 2);
  assert.equal(scan.pairs.size, 4);
  const [row] = rankPairs(scan, makerDefaults);
  assert.deepEqual(
    [row.id, row.buy, row.sell, row.volume, row.six, row.day],
    [ids[1], 10, 14, 100, 6, 6],
  );
  for (const limit of [
    { maxInvestment: 0.39 },
    { minMargin: 30 },
    { maxGoldDiv: 100 },
    { minTurnover: 101 },
  ]) {
    assert.equal(rankPairs(scan, { ...makerDefaults, ...limit }).length, 0);
  }
});
test("missing recent hours, weak coverage and stale conversion rates fail closed", () => {
  for (const mode of ["coverage", "conversion", "missing", "narrow"]) {
    const db = sample(mode === "coverage" ? 3 : 6);
    if (mode === "conversion") db.hours[23 * 3600].pop();
    if (mode === "missing") delete db.hours[22 * 3600];
    if (mode === "narrow") db.hours[22 * 3600][0] = [0, 1, 1200, 100, 11, 13];
    assert.equal(rankPairs(scanPairs(db), makerDefaults).length, 0, mode);
  }
});
test("sale margin and both legs of gold per divine", () => {
  const result = economics(ids[0], ids[1], 25, 9, 14);
  assert.equal(result.margin, 5 / 14);
  assert.equal(result.rawGold, 3090 * 5 + 800);
  assert.equal(result.goldDiv, result.rawGold * 1.9);
});
