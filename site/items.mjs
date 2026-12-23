import { GAME } from "./constants.mjs";
const { default: rows } = await import(
  GAME === "poe1" ? "./poe1/reference.mjs" : "./reference.mjs"
);
export const catalog = new Map(),
  byPath = new Map();
for (const [name, gold, category, ...paths] of rows) {
  const id = paths.at(-1).split("/").pop();
  if (catalog.has(id) || !/^\w+$/.test(id))
    throw Error("Invalid or duplicate id: " + id);
  catalog.set(id, { id, name, gold, category });
  for (const path of paths) byPath.set(path, id);
}
export const bases = [
  "CurrencyRerollRare",
  "CurrencyModValues",
  "CurrencyAddModToRare",
];
export const baseId = (base) => bases[base] ?? base;
export const suffix = (base) => ["c", "d", "ex"][base] ?? " u";
export function identify(path) {
  const match = byPath.get(path);
  if (match) return match;
  const id = "unknown_" + encodeURIComponent(path).replaceAll("'", "%27");
  const name = path
    .split("/")
    .pop()
    .replace(/[^\w -]/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2");
  if (!catalog.has(id))
    catalog.set(id, { id, name, gold: null, category: "Unmapped" });
  return id;
}
