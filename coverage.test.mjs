import { test } from "node:test";
import assert from "node:assert/strict";
import { catalog, identify, byPath } from "./site/items.mjs";
import { markets, quote, rank } from "./site/model.mjs";
import { START, HOUR, LEAGUE } from "./site/constants.mjs";
import { digest } from "./archive.mjs";
const a = "Metadata/Items/Currency/CurrencyAddModToRare";
const b = "Metadata/Items/SoulCores/TalismanRabbit";
const m = {
  league: LEAGUE,
  market_pair: [a, b],
  volume_traded: { [a]: 2000, [b]: 100 },
  lowest_ratio: { [a]: 22, [b]: 1 },
  highest_ratio: { [a]: 18, [b]: 1 },
  lowest_stock: { [a]: 80, [b]: 4 },
  highest_stock: { [a]: 90, [b]: 6 },
};
test("catalogue resolves exact paths and prices", () => {
  assert.ok(catalog.size >= 724);
  for (const id of byPath.values()) assert.ok(catalog.get(id).gold > 0);
  assert.equal(catalog.get(identify(b)).gold, 850);
  assert.equal(catalog.get("SoulCoreChaos").gold, 500);
  assert.equal(catalog.get("TalismanSpecial4").name, "Idol of Eeshta");
});
test("non-chaos pair and inverse preserve units, price, stock and gold", () => {
  const paths = [];
  const rows = digest(
    [
      m,
      { ...m, league: "HC " + LEAGUE },
      { ...m, volume_traded: { [a]: 0, [b]: 0 } },
    ],
    paths,
  );
  assert.equal(rows.length, 1);
  const db = {
    ids: paths.map(identify),
    end: START + HOUR,
    hours: { [START]: rows },
  };
  const f = markets(db, 2, "max"),
    rev = markets(db, "TalismanRabbit", "max");
  assert.equal(markets(db, 0, "max").items.length, 0);
  assert.ok(f.partners.get("TalismanRabbit").has("CurrencyAddModToRare"));
  const p = f.items[0].a[0],
    q = rev.items[0].a[0];
  assert.deepEqual(
    [p.q, p.m, p.l, p.h, p.smin, p.smax],
    [100, 20, 18, 22, 4, 6],
  );
  assert.deepEqual(
    [q.q, q.m, q.l, q.h, q.smin, q.smax],
    [2000, 0.05, 1 / 22, 1 / 18, 80, 90],
  );
  assert.equal(quote(2, f.items[0], 1, 18, 22).gold, 850 + 120 * 22);
  assert.equal(
    quote("TalismanRabbit", rev.items[0], 20, 1, 2).gold,
    120 * 20 + 2 * 850,
  );
});
test("unknown metadata remains visible without assumed costs", () => {
  const id = identify("Metadata/Items/New/TalismanRabbit");
  assert.notEqual(id, "TalismanRabbit");
  const db = {
    ids: ["CurrencyRerollRare", id],
    end: START + HOUR,
    hours: { [START]: [[0, 1, 1000, 100, 8, 12]] },
  };
  const { items } = markets(db, 0, "max");
  assert.equal(items.length, 1);
  assert.equal(quote(0, items[0], 1, 9, 11).eff, null);
  assert.deepEqual(
    rank(items, {
      base: 0,
      balance: 50,
      share: 100,
      minVolume: 1,
      minProfit: 1,
      gold: 99999,
    }),
    [],
  );
});
