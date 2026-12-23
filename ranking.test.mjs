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
  assert.equal(r.matched, 20);
  assert.equal(r.persistence, 20 / 24);
  assert.ok(r.high < 15);
});
test("score components reach half their allocated weight at each midpoint", () => {
  assert.deepEqual(weights, {
    profit: 32,
    volume: 24,
    persistence: 16,
    gold: 8,
    reliability: 20,
  });
  const trade = { profit: 2, q: 5, gold: 3200 };
  assert.deepEqual(scoreParts(trade, 300, 0.5, 8, 0), {
    profit: 16,
    volume: 12,
    persistence: 8,
    gold: 4,
    reliability: 10,
  });
  assert.ok(scoreParts(trade, 600, 0.5, 8, 0).volume > 12);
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
    volume: 11,
    persistence: 7,
    gold: 3,
    reliability: 9,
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
    coverage: 1,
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
  assert.equal(first.matched, 1);
  const twins = [0, 100].map((smax, i) => ({
    ...list[0],
    id: String(i),
    a: [{ l: 1, h: 25, q: 100, smax, bmax: 100 }],
  }));
  assert.equal(rank(twins, s)[0].id, "1");
  assert.equal(
    rank(twins, { ...s, mix: rebalance(weights, "reliability", 0) })[0].id,
    "0",
  );
  assert.equal(
    rank(twins, { ...s, mix: rebalance(weights, "reliability", 100) })[0].id,
    "1",
  );
});

import { reliability, bridgeRates } from "./site/reliability.mjs";
function fixture(outcomes, skip = -1) {
  const hours = {};
  for (let i = 0; i < 24 + outcomes.length; i++) {
    if (i === skip) continue;
    const m = i < 24 ? 10 : outcomes[i - 24];
    hours[START + i * HOUR] = m
      ? [
          [
            0,
            1,
            100 * m,
            100,
            m === 30 ? 29 : 7,
            m === 30 ? 31 : 13,
            0,
            2,
            0,
            13,
          ],
        ]
      : [];
  }
  return markets(
    {
      ids: ["CurrencyRerollRare", "TalismanRabbit"],
      hours,
      end: START + (24 + outcomes.length) * HOUR,
    },
    0,
    outcomes.length,
  ).items[0];
}
test("held-out tests use the preceding day only and skip history gaps", () => {
  const item = fixture([30]);
  assert.equal(item.a.length, 1);
  assert.equal(item.price, 30);
  const v = reliability(item, 1, 12);
  assert.equal(v.count, 1);
  assert.equal(v.hits, 0);
  assert.equal(v.cross, 0.5);
  assert.equal(reliability(fixture([10], 5), 1, 12).count, 0);
  assert.equal(reliability(fixture([10, 0]), 1, 12).hits, 1);
  assert.equal(reliability(fixture([10, 0]), 1, 12).count, 2);
});
test("repeated extremes are rewarded, proximity only adds a bonus for both sides", () => {
  const v = reliability(fixture(Array(24).fill(10)), 1, 12);
  assert.equal(v.count, 24);
  assert.equal(v.hits, 24);
  assert.equal(v.support, 0.5);
  assert.ok(v.forward > 0.9);
  assert.equal(v.enough, 24);
  const item = fixture([8, 12]);
  const both = reliability(item, 1, 12);
  assert.equal(both.buySide, 1);
  assert.equal(both.sellSide, 1);
  assert.ok(both.support > 0.5);
  assert.equal(reliability(item, 3, 36).enough, 0);
  assert.equal(reliability(item, 11, 132).count, 0);
  assert.equal(
    v.value,
    0.4 * v.forward + 0.35 * v.support + 0.15 * v.cross + 0.1 * v.depth,
  );
});
test("same-hour bridge rates account for both orientations and exclude direct trades", () => {
  const ids = ["CurrencyRerollRare", "TalismanRabbit", "CurrencyModValues"];
  const prices = bridgeRates(
    [
      [0, 1, 999, 1],
      [0, 2, 100, 1],
      [2, 1, 1, 10],
    ],
    ids,
    ids[0],
  );
  assert.equal(prices(ids[1]), 10);
  assert.equal(prices(ids[2]), null);
  assert.equal(prices("absent"), null);
  const v = reliability(
    { a: [{ m: 10, indirect: 11 }, { m: 20, indirect: 10 }, { m: 10 }] },
    1,
    10,
  );
  assert.equal(v.agree, 1);
  assert.equal(v.paired, 2);
  assert.equal(v.depth, 0.5);
});
test("legacy slider preferences keep their proportions", () => {
  assert.deepEqual(
    restoreWeights({ profit: 50, volume: 25, persistence: 15, gold: 10 }),
    { profit: 40, volume: 20, persistence: 12, gold: 8, reliability: 20 },
  );
});
