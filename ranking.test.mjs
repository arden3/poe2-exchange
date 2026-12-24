import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rebalance,
  restoreWeights,
  validWeights,
  hits,
  markets,
  quote,
  rank,
  scoreParts,
  weights,
} from "./site/model.mjs";
import { START, HOUR, games } from "./site/constants.mjs";
import { digest } from "./archive.mjs";
test("only same-hour coverage counts, including the exact endpoints", () => {
  const a = [
    { l: 3, h: 6 },
    { l: 1, h: 5 },
    { l: 4, h: 12 },
    { l: 2, h: 8 },
    { l: null, h: null },
  ];
  assert.equal(hits({ a }, 2, 6, 12), 2);
  assert.equal(hits({ a }, 2, 6, 14), 1);
});
test("raw extremes are separate from model bounds and empty hours count as misses", () => {
  const rows = Array.from({ length: 24 }, (_, i) => [
    START + i * HOUR,
    i < 4 ? [] : [[0, 1, 1000, 100, i === 6 ? 1 : 6, i === 8 ? 400 : 14]],
  ]);
  const db = {
    end: START + 24 * HOUR,
    hours: Object.fromEntries(rows),
    ids: ["CurrencyRerollRare", "TalismanRabbit"],
  };
  const { items } = markets(db, 0, 24);
  const [r] = rank(items, {
    base: 0,
    share: 20,
    balance: 50,
    gold: 30000,
    minVolume: 1,
    minProfit: 1,
    sort: "weighted",
  });
  assert.equal(r.historyLow, 1);
  assert.equal(r.historyHigh, 400);
  assert.equal(hits(r, r.q, r.buy, r.sell), 20);
  assert.equal(r.historyOrder.profit, r.profit);
  assert.ok(r.high < 15);
});
test("score components reach half their allocated weight at each midpoint", () => {
  assert.deepEqual(weights, { profit: 50, volume: 38, gold: 12 });
  const trade = { profit: 2, q: 5, gold: 3200 };
  assert.deepEqual(scoreParts(trade, 300, 8, 0), {
    profit: 25,
    volume: 19,
    gold: 6,
  });
  assert.ok(scoreParts(trade, 600, 8, 0).volume > 19);
});
test("separate league selection and fractional acquisition fees", () => {
  const m = {
    league: "Covens",
    market_pair: ["a", "b"],
    volume_traded: { a: 1, b: 3 },
    lowest_ratio: { a: 1, b: 4 },
    highest_ratio: { a: 1, b: 2 },
    lowest_stock: {},
    highest_stock: {},
  };
  assert.equal(digest([m], [], games.poe2.league).length, 0);
  assert.equal(digest([m], [], games.poe1.league).length, 1);
  assert.equal(quote(0, { gold: 1 / 1000 }, 885, 8, 14).gold, 2241);
});
test("slider changes preserve the edited value and sum to 100 including endpoints", () => {
  let values = weights;
  for (const key of Object.keys(weights)) {
    for (const amount of [0, 1, 33, 79, 99, 100]) {
      values = rebalance(values, key, amount);
      assert.equal(values[key], amount);
      assert.ok(validWeights(values));
    }
  }
  assert.equal(validWeights({}), false);
  assert.equal(validWeights({ ...weights, profit: -10 }), false);
  assert.deepEqual(rebalance(weights, "profit", 70), {
    profit: 70,
    volume: 23,
    gold: 7,
  });
});
test("custom weights re-rank items without changing price range coverage", () => {
  const s = {
    base: 0,
    share: 100,
    balance: 10,
    minProfit: 1,
    minVolume: 0,
    gold: 30000,
    sort: "weighted",
  };
  const item = {
    current: true,
    historical: { low: 4, high: 12 },
    saved: 1,
    gold: 100,
    a: [{ l: 1, h: 25 }],
    price: 10,
    low: 7,
  };
  const list = [
    { ...item, id: "a", volume: 100, high: 16 },
    { ...item, id: "b", volume: 5000, high: 12 },
  ];
  assert.equal(
    rank(list, { ...s, mix: rebalance(weights, "profit", 100) })[0].id,
    "a",
  );
  const [first] = rank(list, { ...s, mix: rebalance(weights, "volume", 100) });
  assert.equal(first.id, "b");
  assert.equal(first.parts.profit, 0);
  assert.equal(hits(first, first.q, first.buy, first.sell), 1);
});
test("legacy preferences discard removed factors and renormalize", () => {
  assert.deepEqual(
    restoreWeights({
      profit: 32,
      volume: 24,
      persistence: 16,
      reliability: 20,
      gold: 8,
    }),
    weights,
  );
  assert.deepEqual(
    restoreWeights({ profit: 45, volume: 10, persistence: 40, gold: 5 }),
    { profit: 75, volume: 17, gold: 8 },
  );
  assert.deepEqual(
    restoreWeights({
      profit: 0,
      volume: 0,
      persistence: 0,
      reliability: 100,
      gold: 0,
    }),
    weights,
  );
});
const settings = {
  base: 0,
  share: 20,
  balance: 50,
  minProfit: 1,
  minVolume: 30,
  gold: 30000,
  sort: "weighted",
};
function series(latest) {
  const hours = {};
  for (let i = 0; i < 72; i++)
    hours[START + i * HOUR] =
      i === 71
        ? latest
        : [[0, 1, 10000, 1000, i < 48 ? 6 : 9, i < 48 ? 14 : 11]];
  return {
    end: START + 72 * HOUR,
    ids: ["CurrencyRerollRare", "TalismanRabbit", "SoulCoreChaos"],
    hours,
  };
}
test("changing history only changes the comparison, even for a newly active market", () => {
  const db = series([
    [0, 1, 1000, 100, 6, 14],
    [0, 2, 1000, 100, 6, 14],
  ]);
  const run = (span) => rank(markets(db, 0, span).items, settings);
  const summary = (rows) =>
    rows.map(({ id, q, buy, sell, score, volume, gold, eff }) => ({
      id,
      q,
      buy,
      sell,
      score,
      volume,
      gold,
      eff,
    }));
  const short = run(24),
    long = run(72);
  assert.equal(short.length, 2);
  assert.deepEqual(summary(short), summary(long));
  assert.deepEqual(summary(short), summary(run("max")));
  const rabbit = (rows) => rows.find((r) => r.id === "TalismanRabbit");
  assert.equal(rabbit(short).profit, 4);
  assert.equal(rabbit(short).historyOrder.profit, 0);
  assert.equal(rabbit(long).historyOrder.profit, 4);
  assert.equal(rabbit(long).volume, 100);
});
test("no fallback to earlier prices or volume when the ranked hour fails", () => {
  for (const rows of [
    [],
    [[0, 1, 100, 10, 6, 14]],
    [[0, 1, 1000, 100, null, null]],
    [[0, 1, 1000, 100, 10, 10]],
  ]) {
    assert.deepEqual(rank(markets(series(rows), 0, 72).items, settings), []);
  }
});
