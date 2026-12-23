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
  const now = Date.now();
  const check = { time: now, qty: 1, target: 75 };
  const checks = {
    a: [{ ...check, observed: 10 }],
    b: [{ ...check, observed: 75 }],
  };
  const twins = [list[0], { ...list[0], id: "b" }];
  assert.equal(rank(twins, s)[0].id, "a");
  assert.equal(rank(twins, { ...s, checks, now })[0].id, "b");
  assert.equal(
    rank(twins, {
      ...s,
      checks,
      now,
      mix: rebalance(weights, "reliability", 0),
    })[0].id,
    "a",
  );
});

import { reliability } from "./site/reliability.mjs";
test("checks reward consistent wide spreads and limit extreme or repeated observations", () => {
  const hour = 3600000,
    now = 200 * hour + 500;
  const c = { qty: 16, target: (100 * 6) / 9, observed: 10, time: now };
  assert.deepEqual(
    reliability(
      [null, { ...c, time: now - 168 * hour }, { ...c, target: 0 }],
      now,
    ),
    { value: 0.5, count: 0 },
  );
  assert.ok(
    Math.abs(
      reliability([{ ...c, time: now - 1, observed: 100 }, c], now).value -
        1.15 / 3,
    ) < 1e-10,
  );
  const repeated = Array.from({ length: 6 }, (_, i) => ({
    ...c,
    time: now - i * hour,
    observed: i === 0 ? 500 : c.target,
  }));
  assert.deepEqual(reliability(repeated, now), { value: 0.875, count: 6 });
});
test("legacy slider preferences keep their proportions", () => {
  assert.deepEqual(
    restoreWeights({ profit: 50, volume: 25, persistence: 15, gold: 10 }),
    { profit: 40, volume: 20, persistence: 12, gold: 8, reliability: 20 },
  );
});
