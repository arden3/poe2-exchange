import { test } from "node:test";
import assert from "node:assert/strict";
import { quote, rank, markets } from "./site/model.mjs";
import { START, HOUR } from "./site/constants.mjs";
const db = {
  ids: [
    "CurrencyRerollRare",
    "CurrencyModValues",
    "TalismanRabbit",
    "SoulCoreChaos",
  ],
  end: START + 72 * HOUR,
  hours: {},
};
for (let i = 0; i < 72; i++)
  db.hours[START + i * HOUR] = [
    [0, 2, 1000, 100, 6, 14],
    [1, 3, 50, 100, 0.3, 0.7],
  ];
const s = {
  balance: 50,
  share: 20,
  minProfit: 1,
  gold: 30000,
  minVolume: 30,
  base: 0,
};
test("VWAP and raw prices stay per unit across lots and windows", () => {
  const sample = structuredClone(db);
  sample.hours[db.end - 25 * HOUR] = [[0, 2, 5000, 100, 4, 55]];
  sample.hours[db.end - 2 * HOUR] = [];
  sample.hours[db.end - HOUR] = [[0, 2, 13631, 1495, 5, 35 / 3]];
  for (const span of [24, 72, "max"]) {
    const [item] = markets(sample, 0, span).items;
    assert.equal(item.latestVWAP, 13631 / 1495);
    assert.deepEqual(item.dayVWAP, { low: 13631 / 1495, high: 10, hours: 23 });
    const [r] = rank([item], { ...s, balance: 300 });
    assert.equal(r.q, 9);
    assert.equal(r.historyLow, span === 24 ? 5 : 4);
    assert.equal(r.historyHigh, span === 24 ? 14 : 55);
    assert.equal(r.latestVWAP, item.latestVWAP);
  }
  const [inverse] = markets(sample, "TalismanRabbit", 24).items;
  assert.equal(inverse.latestVWAP, 1495 / 13631);
});
test("missing hours never borrow a stale VWAP", () => {
  const sample = structuredClone(db);
  for (let i = 1; i <= 24; i++) sample.hours[db.end - i * HOUR] = [];
  const [item] = markets(sample, 0, 72).items;
  assert.equal(item.latestVWAP, null);
  assert.deepEqual(item.dayVWAP, { low: null, high: null, hours: 0 });
});
test("windows, cap, costs and filters", () => {
  const m = markets(db, 0, 24);
  assert.equal(m.hours, 24);
  assert.equal(markets(db, 0, "max").hours, 72);
  const [t] = rank(m.items, s);
  assert.equal(t.buy, 8);
  assert.equal(t.sell, 12);
  assert.equal(t.gold, 850 + 12 * 160);
  for (const opt of [
    { gold: 100 },
    { minVolume: 101 },
    { balance: 30 },
    { minProfit: 6 },
  ])
    assert.equal(rank(m.items, { ...s, ...opt }).length, 0);
});
test("divine rounds whole orders and charges gold on proceeds", () => {
  const [t] = rank(markets(db, 1, 72).items, { ...s, base: 1 });
  assert.ok(t.q > 1 && t.buy <= 10 && t.sell > t.buy);
  assert.equal(t.gold, t.q * 500 + t.sell * 800);
  assert.equal(quote(1, { gold: 500 }, 2, 1, 2, 100).gold, 2700);
});
test("missing current market is excluded", () => {
  const old = structuredClone(db);
  delete old.hours[db.end - HOUR];
  assert.deepEqual(rank(markets(old, 0, 24).items, s), []);
});
test("a published empty hour counts toward history without adding a price", () => {
  const launch = structuredClone(db);
  launch.hours[START] = [];
  const result = markets(launch, 0, "max");
  assert.equal(result.hours, 72);
  assert.equal(result.items[0].a.length, 71);
});
