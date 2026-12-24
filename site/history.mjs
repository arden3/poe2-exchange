import { HOUR, START } from "./constants.mjs";
import { identify } from "./items.mjs";
export async function openHistory(version = "") {
  const r = await fetch("data/index.json" + version, { cache: "no-store" });
  if (!r.ok) throw Error("History index unavailable");
  const index = await r.json();
  const ids = index.paths.map(identify);
  const pages = new Map();
  async function page(day) {
    const response = await fetch("data/" + day + ".json.gz?v=" + index.end);
    if (!response.ok) throw Error("History unavailable for " + day);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const blob = new Blob([bytes]);
    return new Response(
      bytes[0] === 31
        ? blob.stream().pipeThrough(new DecompressionStream("gzip"))
        : blob,
    ).json();
  }
  async function windowData(view) {
    const first =
      view === "max" ? START : index.end - Math.max(168, Number(view)) * HOUR;
    const hours = {};
    const relevant = Object.entries(index.hours).filter(
      ([t]) => t >= first && t < index.end,
    );
    await Promise.all(
      [...new Set(relevant.map(([, day]) => day))].map(async (day) => {
        if (!pages.has(day)) pages.set(day, page(day));
        try {
          await pages.get(day);
        } catch (err) {
          pages.delete(day);
          throw err;
        }
      }),
    );
    for (const [t, day] of relevant) {
      hours[t] = (await pages.get(day))[t];
      if (!hours[t]) throw Error("Incomplete history. Reload the page.");
    }
    return { ids, hours, end: index.end };
  }
  return { windowData, end: index.end, count: Object.keys(index.hours).length };
}
