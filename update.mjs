import fs from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { START, LEAGUE, HOUR } from "./site/constants.mjs";

const span = process.argv[2];
if (!["24", "72", "max"].includes(span)) throw Error("Choose 24, 72 or max");
const end = Math.floor(Date.now() / 3600000) * HOUR;
const start =
  span === "max" ? START : Math.max(START, end - Number(span) * HOUR);
const file = "site/data/history.json.gz";
const db = fs.existsSync(file)
  ? JSON.parse(gunzipSync(fs.readFileSync(file)))
  : { hours: {} };
const prefix = "Metadata/Items/Currency/";
const bases = [prefix + "CurrencyRerollRare", prefix + "CurrencyModValues"];
async function load(t) {
  for (let attempt = 0; ; attempt++) {
    try {
      const result = execFileSync(
        "curl",
        [
          "-fsS",
          "--compressed",
          "--max-time",
          "45",
          "-A",
          "ExchangeLedger/1.0 (+https://github.com/arden3/poe2-exchange)",
          "https://web.poecdn.com/api/currency-exchange/poe2/" + t,
        ],
        { maxBuffer: 50e6 },
      );
      const data = JSON.parse(result);
      if (data.next_change_id === t && t === end - HOUR) return null;
      if (data.next_change_id !== t + HOUR || !Array.isArray(data.markets))
        throw Error("Unexpected hour");
      const rows = [];
      for (const m of data.markets) {
        if (m.league !== LEAGUE) continue;
        for (const [i, b] of bases.entries()) {
          if (!m.market_pair.includes(b)) continue;
          const k = m.market_pair.find((x) => x !== b),
            v = m.volume_traded[b],
            q = m.volume_traded[k];
          if (!v || !q) continue;
          const ratios = [m.lowest_ratio, m.highest_ratio]
            .map((x) => x[b] / x[k])
            .sort((a, b) => a - b);
          if (!ratios.every((x) => Number.isFinite(x) && x > 0)) continue;
          rows.push([
            i,
            k.split("/").pop(),
            v,
            q,
            ...ratios,
            m.lowest_stock[k],
            m.highest_stock[k],
            m.lowest_stock[b],
            m.highest_stock[b],
          ]);
        }
      }
      return rows;
    } catch (err) {
      if (attempt >= 3) throw err;
      await wait(15000 * 2 ** attempt);
    }
  }
}
for (let t = end - HOUR; t >= start; t -= HOUR) {
  if (Array.isArray(db.hours[t])) continue;
  console.log(new Date(t * 1000).toISOString());
  const rows = await load(t);
  if (!rows) throw Error("Latest digest unavailable. Retry later.");
  // Published hours can have stock but no completed direct trades at launch.
  db.hours[t] = rows;
  await wait(1100);
}
db.end = end;
db.span = span;
db.updated = new Date().toISOString();
db.hours = Object.fromEntries(
  Object.entries(db.hours).filter(([t]) => +t >= START),
);
fs.writeFileSync(file + ".tmp", gzipSync(JSON.stringify(db)));
fs.renameSync(file + ".tmp", file);
console.log(Object.keys(db.hours).length, "hours stored");
