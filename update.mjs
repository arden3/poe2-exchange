import fs from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { digest, dayKey } from "./archive.mjs";
import { games, HOUR } from "./site/constants.mjs";

const game = process.argv[3] ?? "poe2";
if (!Object.hasOwn(games, game)) throw Error("Choose poe1 or poe2");
const { start: START, league, root, realm } = games[game];
fs.mkdirSync(root, { recursive: true });
const span = process.argv[2];
if (!["24", "72", "168", "max"].includes(span))
  throw Error("Choose 24, 72, 168 or max");
const end = Math.floor(Date.now() / 3600000) * HOUR;
const start =
  span === "max" ? START : Math.max(START, end - Number(span) * HOUR);
const file = root + "/index.json";
const db = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file))
  : { paths: [], hours: {} };
const dirty = new Map();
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
          "https://web.poecdn.com/api/currency-exchange/" + realm + t,
        ],
        { maxBuffer: 50e6 },
      );
      const data = JSON.parse(result);
      if (data.next_change_id === t && t === end - HOUR) return null;
      if (data.next_change_id !== t + HOUR || !Array.isArray(data.markets))
        throw Error("Unexpected hour");
      return digest(data.markets, db.paths, league);
    } catch (err) {
      if (attempt >= 3) throw err;
      await wait(15000 * 2 ** attempt);
    }
  }
}
for (let t = end - HOUR; t >= start; t -= HOUR) {
  if (db.hours[t]) continue;
  console.log(new Date(t * 1000).toISOString());
  const rows = await load(t);
  if (!rows) throw Error("Latest digest unavailable. Retry later.");
  // Published hours can have stock but no completed direct trades at launch.
  const day = dayKey(t);
  const path = root + "/" + day + ".json.gz";
  if (!dirty.has(path))
    dirty.set(
      path,
      fs.existsSync(path) ? JSON.parse(gunzipSync(fs.readFileSync(path))) : {},
    );
  dirty.get(path)[t] = rows;
  db.hours[t] = day;
  await wait(1100);
}
for (const [path, rows] of dirty) {
  fs.writeFileSync(path + ".tmp", gzipSync(JSON.stringify(rows)));
  fs.renameSync(path + ".tmp", path);
}
db.end = end;
fs.writeFileSync(file + ".tmp", JSON.stringify(db));
fs.renameSync(file + ".tmp", file);
console.log(
  Object.keys(db.hours).length,
  "hours stored",
  db.paths.length,
  "item ids",
);
