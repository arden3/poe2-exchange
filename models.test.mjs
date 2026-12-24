import { test } from "node:test";
import assert from "node:assert/strict";
import { markets } from "./site/model.mjs";
import { compare, prepareModels, band } from "./site/models.mjs";
import { HOUR, START } from "./site/constants.mjs";

test("centred bands preserve the 24h test and skip missing neighbours", () => {
  const a = [
    0.7808, 0.7984, 0.8093, 0.8158, 0.8144, 0.8163, 0.7878, 0.7015, 0.7324,
    0.7151, 0.6988, 0.7156, 0.7213, 0.7107, 0.6934, 0.6996, 0.6935, 0.6812,
    0.6953, 0.7072, 0.711, 0.7419, 0.7178, 0.7116,
  ].map(Math.log);
  assert.ok(Math.abs(band(a, 1) - 0.0325) < 0.0002);
  assert.ok(Math.abs(band(a, 2) - 0.0435) < 0.0002);
  assert.equal(
    band(
      a.map((p, i) => (i % 3 ? p : null)),
      1,
    ),
    null,
  );
  assert.equal(band(Array(24).fill(0), 2), 0);
});
const settings = {
  base: 0,
  balance: 50,
  share: 20,
  gold: 30000,
  minProfit: 1,
  minVolume: 30,
  sort: "weighted",
};
function fixture(days) {
  const db = {
    end: START + 168 * HOUR,
    hours: {},
    ids: ["CurrencyRerollRare", "TalismanRabbit"],
  };
  for (let i = 0; i < days * 24; i++)
    db.hours[db.end - (i + 1) * HOUR] = [
      [0, 1, i % 2 ? 600 : 1200, 100, 5, 14],
    ];
  return db;
}
test("baseline needs three prior days and model rankings ignore display window", () => {
  const run = (days, view) => {
    const db = fixture(days);
    return prepareModels(db, 0, markets(db, 0, view).items);
  };
  assert.equal(run(3, 24).baseline.length, 0);
  assert.equal(run(4, 24).baseline.length, 1);
  for (const view of [24, 72, "max"]) {
    const result = compare(run(7, view), { ...settings, model: "three" });
    assert.equal(result.ranked[0].days, 6);
    assert.deepEqual(result.agreement("TalismanRabbit"), [
      "three",
      "five",
      "baseline",
    ]);
  }
});
test("agreement counts only the first ten within category, excluding hourly extremes", () => {
  const rows = Array.from({ length: 11 }, (_, j) => ({
    id: String(j),
    current: true,
    volume: 100 + j,
    category: j ? "A" : "B",
    gold: 100,
    low: 5,
    high: 12,
    historical: { low: 5, high: 12 },
  }));
  const sets = { three: rows, five: rows, baseline: [], latest: [rows[0]] };
  const opts = { ...settings, model: "latest" };
  const all = compare(sets, opts);
  assert.equal(all.positions.three.get("0").rank, 11);
  assert.deepEqual(all.agreement("0"), []);
  assert.deepEqual(compare(sets, opts, "B").agreement("0"), ["three", "five"]);
  assert.equal(compare(sets, { ...opts, minVolume: 200 }).ranked.length, 0);
});
