// Offline build from public factual reference tables. See README for URLs.
import fs from "node:fs";
import assert from "node:assert/strict";
const poe1 = process.argv[2] === "poe1";
const items = JSON.parse(
  fs.readFileSync(poe1 ? "cache/items1.json" : "cache/items.json"),
);
const fees = new Map(
  [
    ...fs
      .readFileSync(poe1 ? "cache/fees1.html" : "cache/fees.html", "utf8")
      .matchAll(/>([^<>]+)<\/a><span>(\d+(?:\/\d+)?)<\/span>/g),
  ].map(([, name, g]) => {
    const [n, d = 1] = g.split("/");
    return [name, n / d];
  }),
);
const groups = new Map();
for (const [path, item] of Object.entries(items)) {
  const { name, item_class: kind } = item;
  if (!fees.has(name) || kind === "QuestItem" || (!poe1 && /Quest/.test(path)))
    continue;
  assert.ok(!/[<>&"]/.test(name) && fees.get(name) > 0);
  const id = path.split("/").pop();
  let group = kind;
  if (kind === "DivinationCard") group = "Divination cards";
  else if (/Scarab/.test(name)) group = "Scarabs";
  else if (/Fossil|Resonator/.test(name)) group = "Delve";
  else if (/Oil$/.test(name)) group = "Oils";
  else if (/Tattoo/.test(name)) group = "Tattoos";
  else if (/Lifeforce/.test(name)) group = "Harvest";
  else if (kind === "SoulCore")
    group = /Idol|Talisman/.test(id)
      ? "Idols"
      : /Rune/.test(id)
        ? "Runes"
        : "Soul cores";
  else if (/Essence/.test(id)) group = "Essences";
  else if (/Catalyst/.test(name)) group = "Catalysts";
  else if (/Uncut/.test(kind)) group = "Uncut gems";
  else if (/Support Skill Gem/.test(kind)) group = "Support gems";
  else if (kind === "Omen") group = "Omens";
  else if (/Verisium/.test(id)) group = "Metals";
  else if (/DistilledEmotion/.test(id)) group = "Emotions";
  else if (/Fragment|Pinnacle|VaultKey|Breachstone|Expedition/.test(kind))
    group = "Fragments & keys";
  else group = "Currency & other";
  if (!groups.has(name)) groups.set(name, [name, fees.get(name), group]);
  groups.get(name).push(path);
}
assert.equal(groups.size, fees.size);
assert.ok(groups.size >= 724);
const rows = [...groups.values()].sort((a, b) =>
  a[0].localeCompare(b[0], "en"),
);
fs.writeFileSync(
  poe1 ? "site/poe1/reference.mjs" : "site/reference.mjs",
  "// Generated with build-catalog.mjs from PoEDB or PoE2DB and RePoE.\nexport default [\n" +
    rows.map((r) => JSON.stringify(r)).join(",\n") +
    "\n];\n",
);
console.log(groups.size, "names with gold costs");
