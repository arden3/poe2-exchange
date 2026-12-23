import { START, HOUR, GAME } from "./constants.mjs";
import { catalog, baseId, bases, suffix } from "./items.mjs";
import { openHistory } from "./history.mjs";
import {
  markets,
  rank,
  quote,
  hits,
  weights,
  restoreWeights,
  rebalance,
} from "./model.mjs";
import { recentChecks, reliability } from "./reliability.mjs";
const $ = (id) => document.getElementById(id);
const repo = "arden3/poe2-exchange",
  workflow = "https://github.com/" + repo + "/actions/workflows/update.yml";
const dispatch =
  "https://api.github.com/repos/" +
  repo +
  "/actions/workflows/update.yml/dispatches";
const fmt = (n) =>
  n.toLocaleString(
    "en-US",
    n && Math.abs(n) < 1
      ? { maximumSignificantDigits: 3 }
      : { maximumFractionDigits: 2 },
  );
const date = (t) =>
  new Date(t * 1000).toLocaleString("en-GB", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
const spanText = (n) => Math.floor(n / 24) + "d " + (n % 24) + "h";
const syncButtons = [...document.querySelectorAll("[data-sync]")];
let db,
  view = "24",
  current,
  top,
  token = "",
  unit,
  settings;
function message(msg) {
  $("notice").hidden = !msg;
  $("notice").textContent = msg;
}
function modal(html) {
  $("content").innerHTML = html;
  if (!$("dialog").open) $("dialog").showModal();
}
$("close").onclick = () => $("dialog").close();
$("dialog").onclose = () => {
  $("content").oninput = null;
  $("content").replaceChildren();
};
$("dialog").onclick = (e) => {
  if (e.target === $("dialog")) $("dialog").close();
};
function icon(id) {
  const i = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 0) >>> 0;
  const [light, mid, dark] = [
    ["#fff0b0", "#dfa446", "#88491d"],
    ["#cdf9fc", "#4aa2b9", "#1b5077"],
    ["#e5d9ff", "#9875d5", "#503483"],
    ["#ffdac1", "#ed885a", "#9d3d29"],
    ["#bbf5db", "#43ae91", "#146452"],
  ][i % 5];
  const shape = /Talisman/.test(id)
    ? "M16 1 28 8 24 25 16 31 8 25 4 8Z"
    : /Currency/.test(id)
      ? "M16 2 26 6 31 16 26 26 16 30 6 26 1 16 6 6Z"
      : "M16 1 29 15 16 31 3 15Z";
  return `<svg width="31" height="31" viewBox="0 0 32 32" aria-hidden="true"><path fill="${dark}" d="${shape}"/><path fill="${mid}" d="${shape}" transform="translate(2 2) scale(.875)"/><path fill="${light}" d="M16 4 6 15 16 12 25 15Z"/><path fill="${dark}" d="m16 9 6 7-6 10-6-10z"/><path fill="${light}" d="m16 12 3 4-3 5-3-5z"/><path fill="white" opacity=".6" d="m16 3-8 10 3 9 5 5z"/></svg>`;
}
function plot(item, large = false) {
  const a = item.a,
    w = large ? 480 : 72,
    h = large ? 140 : 28;
  const min = Math.min(...a.map((p) => (large ? p.lo : p.m))),
    max = Math.max(...a.map((p) => (large ? p.hi : p.m)));
  const x = (p) =>
    2 + ((w - 4) * (p.t - a[0].t)) / Math.max(HOUR, a.at(-1).t - a[0].t);
  const y = (v) => h - 3 - ((v - min) / (max - min || 1)) * (h - 6);
  const points = (key) => a.map((p) => x(p) + "," + y(p[key]));
  const color = item.trend < 0 ? "#c35340" : "#078872";
  const range = large
    ? `<polygon points="${points("lo").concat(points("hi").reverse()).join(" ")}" fill="#dcece9"/>`
    : "";
  return `<svg class="${large ? "chart" : ""}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${range}<polyline points="${points("m").join(" ")}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
}
const storageKey = GAME === "poe1" ? "ledger-poe1" : "ledger";
const checkKey = () => storageKey + "-checks-" + baseId(settings.base);
function loadChecks() {
  try {
    return JSON.parse(localStorage.getItem(checkKey())) || {};
  } catch {
    return {};
  }
}
function bounds(lo, hi, q = 1) {
  return lo == null ? "—" : fmt(lo * q) + "–" + fmt(hi * q) + unit;
}
const pct = (n, total) => fmt(Math.round((n * 1000) / total) / 10) + "%";
const idList = ["balance", "share", "gold", "minVolume", "minProfit", "base"];
let amounts = [50, 10, 100],
  historyStore,
  ranked = [],
  page = 0,
  scopeBase,
  loading = 0;
const titles = {
  profit: "Profit",
  volume: "Volume",
  persistence: "Range coverage",
  gold: "Gold efficiency",
  reliability: "Spread reliability",
};
let mix = weights,
  origin,
  activeKey,
  frame;
function showWeights() {
  for (const key of Object.keys(weights)) {
    const control = $("w-" + key);
    control.value = mix[key];
    control.setAttribute("aria-valuetext", mix[key] + "%");
    $("out-" + key).value = mix[key] + "%";
  }
}
function resetWeights() {
  activeKey = null;
  mix = weights;
  showWeights();
  draw();
}
function setupFilters() {
  for (const [key, title] of Object.entries(titles)) {
    const label = document.createElement("label");
    label.innerHTML = `${title}<output id="out-${key}"></output><input type="range" min="0" max="100" step="1" aria-label="${title} weight" id="w-${key}">`;
    $("sliders").append(label);
    $("w-" + key).oninput = (e) => {
      // Use a stable origin while dragging to avoid cumulative rounding drift.
      if (key !== activeKey) {
        activeKey = key;
        origin = mix;
      }
      mix = rebalance(origin, key, e.target.valueAsNumber);
      showWeights();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    };
  }
  $("resetWeights").onclick = resetWeights;
  const entries = [...catalog.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const group = document.createElement("optgroup");
  group.label = "Other settlement items";
  for (const item of entries) {
    if (!bases.includes(item.id)) bases.push(item.id);
    const idx = bases.indexOf(item.id);
    if (idx >= 3) group.append(new Option(item.name, String(idx)));
  }
  $("base").append(group);
  for (const cat of [...new Set(entries.map((x) => x.category))].sort())
    for (const id of ["category", "shortCategory"])
      $(id).add(new Option(cat, cat));
}
setupFilters();
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved) {
    for (const id of idList)
      if (Number.isFinite(saved[id])) $(id).value = saved[id];
    mix = restoreWeights(saved.mix);
    amounts = saved.amounts || amounts;
    amounts[2] ??= 100;
    if (saved.settlement)
      $("base").value = String(Math.max(0, bases.indexOf(saved.settlement)));
  }
} catch {}
showWeights();
function draw() {
  if (!db) return;
  settings = Object.fromEntries(idList.map((id) => [id, Number($(id).value)]));
  settings.sort = $("sort").value;
  settings.mix = mix;
  $("weights").hidden = settings.sort !== "weighted";
  amounts[settings.base] = settings.balance;
  try {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        ...settings,
        amounts,
        settlement: baseId(settings.base),
      }),
    );
  } catch {}
  unit = suffix(settings.base);
  $("percent").textContent = settings.share + "%";
  const cap = Math.floor((settings.balance * settings.share) / 100);
  $("cap").textContent = fmt(cap) + unit + " max per trade";
  $("eff").textContent = unit + " / 1k";
  document.querySelectorAll("[data-view]").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
    b.setAttribute("aria-pressed", b.dataset.view === view);
  });
  if (!current || scopeBase !== settings.base) {
    current = markets(db, settings.base, view);
    scopeBase = settings.base;
  }
  ranked = $("filters").checkValidity()
    ? rank(current.items, { ...settings, checks: loadChecks() })
    : [];
  const filteredRanks = ranked.filter(
    (r) => !$("shortCategory").value || r.category === $("shortCategory").value,
  );
  top = filteredRanks.slice(0, 10);
  $("summary").textContent =
    current.items.length +
    " direct markets · " +
    filteredRanks.length +
    " eligible · " +
    current.hours +
    "/" +
    current.count +
    " hours saved · Verify in-game";
  $("list").innerHTML =
    top
      .map(
        (r, i) =>
          `<tr data-id="${r.id}"><td>${i + 1}</td><td><button>${icon(r.id)}${r.name}</button></td><td>${r.q}</td><td class="range" title="Per unit: ${bounds(r.historyLow, r.historyHigh)}">${bounds(r.historyLow, r.historyHigh, r.q)}</td><td class="orders">${r.buy}${unit} <span class="faint">→</span> ${r.sell}${unit}</td><td><strong>+${r.profit}${unit}</strong></td><td>${fmt(r.volume)}</td><td class="persist"><b>${pct(r.matched, r.saved)}</b><small>${r.matched}/${r.saved} h</small></td><td>${fmt(r.gold)}</td><td><span class="eff">${r.eff.toFixed(2)}</span></td><td class="reliable">${r.validation.count ? `<b>${pct(r.validation.value, 1)}</b><small>${r.validation.count} check${r.validation.count === 1 ? "" : "s"}</small>` : `<span class="muted">Unchecked</span>`}</td><td><div class="trend ${r.trend < 0 ? "down" : "up"}">${plot(r)}<span>${r.trend === null ? "—" : (r.trend >= 0 ? "+" : "") + r.trend.toFixed(1) + "%"}</span></div></td></tr>`,
      )
      .join("") ||
    `<tr><td colspan="12">${!cap ? "Increase your balance or per-trade share to allow one whole orb." : "No matching orders. Check the limits or explore all items."}</td></tr>`;
  explore();
}
function explore(reset = true) {
  if (reset) page = 0;
  if (!current || $("explorer").hidden) return;
  const query = $("search").value.trim().toLowerCase();
  const scope = $("scope").value;
  const active = new Map(current.items.map((item) => [item.id, item]));
  const eligible = new Map(ranked.map((r, i) => [r.id, i]));
  const filtered = [...catalog.values()]
    .filter(
      (r) =>
        (!query ||
          r.name.toLowerCase().includes(query) ||
          r.id.toLowerCase().includes(query)) &&
        (!$("category").value || r.category === $("category").value) &&
        (scope === "all" ||
          (scope === "active" && current.partners.has(r.id)) ||
          (scope === "direct" && active.has(r.id)) ||
          (scope === "eligible" && eligible.has(r.id))),
    )
    .sort((a, b) =>
      scope === "eligible"
        ? eligible.get(a.id) - eligible.get(b.id)
        : a.name.localeCompare(b.name),
    );
  const per = 24,
    pages = Math.max(1, Math.ceil(filtered.length / per));
  page = Math.min(pages - 1, Math.max(0, page));
  $("count").textContent =
    filtered.length +
    " results · " +
    catalog.size +
    " catalogue entries · " +
    current.partners.size +
    " traded across all pairs · " +
    (view === "max" ? "All saved" : view + "h") +
    " · Prices in " +
    catalog.get(baseId(settings.base)).name;
  $("all").innerHTML =
    filtered
      .slice(page * per, (page + 1) * per)
      .map((item) => {
        const r = active.get(item.id),
          n = current.partners.get(item.id)?.size || 0;
        const trade = ranked[eligible.get(item.id)];
        const label =
          scope === "eligible" && trade
            ? "#" +
              (eligible.get(item.id) + 1) +
              " · ×" +
              trade.q +
              " · " +
              trade.buy +
              unit +
              " → " +
              trade.sell +
              unit +
              " · " +
              trade.eff.toFixed(2) +
              unit +
              "/1k"
            : r
              ? fmt(r.price) +
                unit +
                " · " +
                fmt(r.volume) +
                "/h" +
                (r.current ? "" : " · inactive")
              : n
                ? n + " other markets"
                : "No trades in window";
        return `<button data-id="${item.id}">${icon(item.id)}<span>${item.name}<small>${item.category} · ${item.gold ? fmt(item.gold) + " gold" : "Fee unknown"}</small><small>${label}</small></span></button>`;
      })
      .join("") || "No items match these filters.";
  $("prev").disabled = page === 0;
  $("next").disabled = page === pages - 1;
  $("page").textContent = page + 1 + " / " + pages;
}
function showCatalogue() {
  $("explorer").hidden = false;
  explore();
  $("search").focus({ preventScroll: true });
  $("explorer").scrollIntoView({ block: "start" });
}
$("browse").onclick = $("catalogue").onclick = showCatalogue;
$("search").oninput =
  $("category").onchange =
  $("scope").onchange =
    () => explore();
for (const [id, delta] of [
  ["prev", -1],
  ["next", 1],
])
  $(id).onclick = () => {
    page += delta;
    explore(false);
    $("explorer").scrollIntoView({ block: "start" });
  };
$("filters").onsubmit = (e) => e.preventDefault();
$("filters").oninput = (e) => {
  if (e.target.id === "base")
    $("balance").value = amounts[+$("base").value] ?? 0;
  draw();
};
$("shortCategory").onchange = $("sort").onchange = draw;
$("reset").onclick = () => {
  amounts = [50, 10, 100];
  $("filters").reset();
  $("sort").value = "weighted";
  $("shortCategory").value = "";
  resetWeights();
};
document.querySelectorAll("[data-view]").forEach(
  (b) =>
    (b.onclick = () => {
      changeWindow(b.dataset.view);
    }),
);
function verification(item, scenario) {
  const key = checkKey();
  const box = $("verification");
  function refresh(msg = "") {
    const entries = recentChecks(loadChecks()[item.id]);
    const result = reliability(entries);
    const last = entries.at(-1);
    const target =
      scenario?.profit > 0 ? (100 * scenario.profit) / scenario.buy : null;
    box.innerHTML = `<div class="row"><b>Spread reliability</b><strong>${result.count ? pct(result.value, 1) + " · " + result.count + " check" + (result.count === 1 ? "" : "s") : "Unchecked"}</strong></div>
 ${last ? `<p class="muted">Last check · ${date(last.time / 1000)} UTC · ×${last.qty} · ${fmt(last.observed)}% observed vs ${fmt(last.target)}% suggested</p>` : ""}
 ${
   target
     ? `<p>For ×${scenario.q}, the suggested ${scenario.buy}${unit} → ${scenario.sell}${unit} implies <b>${fmt(target)}%</b>. Compare both live quotes for this quantity. Use (sell − buy) ÷ buy × 100.</p>
 <div class="check-entry"><label>In-game margin (%)<input type="number" id="observed" min="0" step="any" required placeholder="e.g. 10"></label><button id="record">Save check</button></div>`
     : "<p>Checks require an eligible suggested order.</p>"
 }
 <p class="muted">Saved in this browser for 7 days. A new check replaces the previous one in the same UTC hour.</p>
 ${last ? '<button id="undo" class="link">Remove last check</button>' : ""}
 <div role="status" class="check-status">${msg}</div>`;
    function save(next) {
      try {
        const all = loadChecks();
        all[item.id] = recentChecks(next);
        localStorage.setItem(key, JSON.stringify(all));
      } catch {
        box.querySelector(".check-status").textContent =
          "Browser storage unavailable. Check not saved.";
        return;
      }
      draw();
      refresh(
        next.length > entries.length
          ? "Saved. Shortlist updated."
          : "Removed. Shortlist updated.",
      );
      if ($("scoreNote"))
        $("scoreNote").textContent =
          "The shortlist has been recalculated. Reopen the item for its latest proposal.";
    }
    if (target)
      $("record").onclick = () => {
        const input = $("observed");
        if (!input.reportValidity()) return;
        save([
          ...entries,
          {
            target,
            qty: scenario.q,
            observed: input.valueAsNumber,
            time: Date.now(),
          },
        ]);
      };
    if (last) $("undo").onclick = () => save(entries.slice(0, -1));
  }
  refresh();
}
function detail(id) {
  $("content").oninput = null;
  const item = catalog.get(id);
  const r =
    ranked.find((x) => x.id === id) || current.items.find((x) => x.id === id);
  const alternatives = [...(current.partners.get(id) || [])]
    .filter((other) => baseId(settings.base) !== other)
    .sort((a, b) => bases.indexOf(a) - bases.indexOf(b));
  function pairs() {
    if (!alternatives.length) return;
    const label = document.createElement("label");
    label.textContent = "Inspect another market";
    const select = document.createElement("select");
    select.add(new Option("Choose trading currency…", ""));
    for (const key of alternatives)
      select.add(new Option(catalog.get(key).name, key));
    select.onchange = () => {
      if (!select.value) return;
      const idx = bases.indexOf(select.value);
      $("base").value = String(idx);
      $("balance").value = amounts[idx] ?? 0;
      draw();
      detail(id);
    };
    label.append(select);
    $("content").append(label);
  }
  if (!r) {
    modal(
      `<h2>${item.name}</h2><p>${item.category} · ${item.gold ? fmt(item.gold) + " gold per item" : "Unknown fee"}</p><p>${alternatives.length ? "No direct pair with this settlement item. Choose a market below." : "No trades reported in this window. Try All saved."}</p>`,
    );
    pairs();
    return;
  }
  const p = r.a.at(-1);
  const field = (name, label, v) =>
    `<label>${label}<input type="number" min="${name === "extra" ? 0 : 1}" step="1" id="${name}" value="${v}"></label>`;
  modal(`<div class="label">DIRECT ${catalog.get(baseId(settings.base)).name.toUpperCase()} MARKET</div><h2>${r.name}</h2>
 <p>${r.a.length} active hours · Average price and clipped hourly range</p>${plot(r, true)}
 <div class="row muted"><span>${date(r.a[0].t)}</span><span>${date(p.t)} UTC</span></div>
 <p>Raw low–high per unit · <b>${bounds(r.historyLow, r.historyHigh)}</b> over ${r.saved} saved hours<br>Hourly averages per unit · <b>${bounds(r.averageLow, r.averageHigh)}</b></p>
 ${r.repeatedBounds ? "<p><b>Identical extremes in every reported hour.</b> Even a few small trades can set these bounds. The data cannot show how much traded at either price.</p>" : ""}
 ${r.parts && settings.sort === "weighted" ? `<p id="scoreNote">Original score ${r.score.toFixed(1)}/100 · Profit ${r.parts.profit.toFixed(1)} · Volume ${r.parts.volume.toFixed(1)} · Range coverage ${r.parts.persistence.toFixed(1)} · Gold ${r.parts.gold.toFixed(1)} · Reliability ${r.parts.reliability.toFixed(1)}</p>` : ""}
 <section id="verification"></section><h3>Latest active hour</h3><div class="stats"><span>Average <b>${fmt(p.m)}${unit}</b></span><span>Raw range <b>${bounds(p.l, p.h)}</b></span><span>Units traded <b>${fmt(p.q)}</b></span><span>Item stock <b>${fmt(p.smin)}–${fmt(p.smax)}</b></span><span>Currency stock <b>${fmt(p.bmin)}–${fmt(p.bmax)}${unit}</b></span><span>Gold per item <b>${item.gold ? fmt(item.gold) : "Unknown"}</b></span></div>
 <h3>Check your in-game orders</h3><p>Enter totals for the same quantity on both legs. Historical ranges can include price moves and isolated trades.</p>
 <div class="pair">${field("qty", "Units", r.q || 1)}${field("buy", "Buy (" + unit + ")", r.buy || Math.max(1, Math.ceil(r.low)))}${field("sell", "Sell (" + unit + ")", r.sell || Math.max(1, Math.floor(r.high)))}</div>
 ${field("extra", "Extra gold spent on cancelled orders", 0)}<div id="calc"></div>
 <p id="hitRate"></p><p class="muted">Range coverage counts hours spanning both targets. It does not measure the live spread, duration or probability of filling.</p>`);
  function calc() {
    $("hitRate").textContent = "";
    const inputs = ["qty", "buy", "sell", "extra"].map($);
    if (inputs.some((x) => !x.value || !x.validity.valid))
      return ($("calc").textContent = "Enter valid whole numbers.");
    const t = quote(
      settings.base,
      catalog.get(id),
      ...inputs.map((x) => +x.value),
    );
    const n = hits(r, t.q, t.buy, t.sell);
    $("hitRate").textContent =
      t.sell > t.buy
        ? `Range coverage · ${n}/${r.saved} hours (${pct(n, r.saved)}) · Observed range for ×${t.q}: ${bounds(r.historyLow, r.historyHigh, t.q)}`
        : "No positive margin.";
    if (t.gold === null) {
      $("calc").textContent =
        fmt(t.profit) + unit + " profit · Unknown gold cost";
      return;
    }
    $("calc").innerHTML =
      `<strong>${fmt(t.profit)}${unit} potential profit · ${t.eff.toFixed(2)}${unit} / 1k gold</strong><br>${fmt(t.gold)} gold · ${fmt((100 * t.profit) / t.buy)}% ROI ${t.buy > Math.floor((settings.balance * settings.share) / 100) ? "· Above trade cap" : ""} ${t.gold > settings.gold ? "· Above gold budget" : ""}`;
  }
  verification(item, r);
  $("content").oninput = (e) => {
    if (!e.target.closest("#verification")) calc();
  };
  calc();
  pairs();
}
for (const el of [$("list"), $("all")])
  el.onclick = (e) => {
    const r = e.target.closest("[data-id]");
    if (r) detail(r.dataset.id);
  };

$("how").onclick = () =>
  modal(`<h2>How the shortlist works</h2>
<h3>What you’re seeing</h3><p>Same-currency trades only. GGG reports completed hours, not a live order book. The hourly extremes may never have coexisted. Check both sides in-game before committing gold.</p>
<h3>Order estimates</h3><p>For each hour we divide currency traded by units traded. We limit the low and high ratios to ±35% around that average, then apply their median relative offsets to the median price of the last three hours. Each order moves 10% inside that estimated range, rounded inward to whole orbs.</p>
<p>We test lots up to 10% of hourly volume (minimum one, maximum 1,000), within your per-trade balance and gold limits. The table shows totals for the entire lot. Each row is a separate alternative.</p>
<h3>Raw history and range coverage</h3><p>Low–high shows the lowest and highest reported ratios across the window, scaled to the order quantity. These extremes may be isolated trades days apart. Coverage counts saved hours whose low was at or below your buy and high at or above your sell, regardless of sequence. Hours without trades count as misses. Unavailable digests are excluded.</p>
<h3>Spread reliability</h3><p>Use an item’s Save check button to compare the live margin with the original suggested margin for the same quantity. Each check earns observed ROI divided by suggested ROI, capped at 1. The score is (1 + sum of checks) / (2 + count). This gives unchecked items neutral credit and limits the impact of a single observation.</p><p>Only the latest check per UTC hour counts over seven days, separately for each game and market direction. Checks compare against the proposal at the time, even if the lot size later changes. This is a measure of how closely suggestions matched your quotes, not a fill probability. Repeated price levels carry no penalty.</p>
<h3>Weighted ranking</h3><p>Weights default to profit 32%, volume 24%, range coverage 16%, gold efficiency 8% and spread reliability 20%. Drag a slider to rebalance the others. Coverage earns its weight times the fraction of matching hours. Profit, volume and gold earn their weight times x/(x + midpoint), so extreme values have diminishing returns. Midpoints are a quarter of your trade cap (at least one orb), 60 lots of this size per hour and profit worth 10% of gold spent at the settlement item's gold fee.</p>
<p>Other sorts use only the chosen metric. Turnover proxy divides profit by the estimated market time to trade this lot. It cannot predict fills. Each proposal needs at least one matching hour.</p>
<p>Units/h uses the lower of the recent three-hour and selected-window medians. Items need activity in the latest saved hour and at least half the saved hours. Trend compares the last three hourly averages with the prior three using medians. No volatility penalty.</p>
<h3>Coverage</h3><p>All reported pairs with completed trades are collected. ${[...catalog.values()].filter((x) => x.gold).length} named items have mapped gold costs. Unmapped IDs are visible but excluded from ranking. Select a trading currency to compare direct markets. For other settlement items, u means units of the selected item. The public database is shared. Trade limits stay in this browser. Analysis windows only read saved history. Updates require GitHub owner access.</p>`);
async function changeWindow(next, store = historyStore) {
  if (!store) return;
  const seq = ++loading;
  $("summary").textContent = "Reading saved history…";
  try {
    const loaded = await store.windowData(next);
    if (seq !== loading) return;
    view = next;
    db = loaded;
    current = null;
    historyStore = store;
    $("stamp").textContent =
      "Through " + date(db.end) + " UTC · " + spanText(store.count) + " saved";
    draw();
  } catch (e) {
    if (seq === loading) {
      message(e.message);
      if (db) draw();
      else $("stamp").textContent = "History unavailable";
    }
  }
}
async function read(version = "") {
  const store = await openHistory(version);
  for (const [key, item] of catalog)
    if (!bases.includes(key)) {
      bases.push(key);
      $("base").add(new Option(item.name, String(bases.length - 1)));
    }
  if (
    [...catalog.values()].some((x) => !x.gold) &&
    !$("category").querySelector('[value="Unmapped"]')
  )
    $("category").add(new Option("Unmapped", "Unmapped"));
  await changeWindow(view, store);
}
$("max").textContent =
  "Max · " + spanText(Math.floor(Date.now() / 3600000) - START / HOUR);
read().catch(() => {
  $("stamp").textContent = "Unable to load saved history. Please reload.";
});
function access(span) {
  modal(`<h2>${span ? "Update " + (span === "max" ? "league history" : span + "h") : "Owner access"}</h2>
 <p>Only repository maintainers can publish data. Use <a href="${workflow}" target="_blank" rel="noopener">Run workflow on GitHub ↗</a>, select <b>${GAME}</b> and <b>${span || "24"}</b> and reload this page after deployment. No token needed for this option.</p>
 <h3>One-click updates in this tab</h3><p>Or use a short-lived <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained GitHub token</a> restricted to <b>poe2-exchange</b> with Actions read and write. Sent only to GitHub. Kept in memory until reload or disconnect.</p>
 <label>Fine-grained token<input id="key" type="password" autocomplete="off" placeholder="github_pat_…"></label><button id="connect" class="primary">${span ? "Connect and update" : "Connect"}</button> <button id="clear">Disconnect</button>`);
  $("clear").onclick = () => {
    token = "";
    $("dialog").close();
    message("Disconnected.");
  };
  $("connect").onclick = () => {
    const k = $("key").value.trim();
    $("key").setCustomValidity(
      k.startsWith("github_pat_")
        ? ""
        : "Use a fine-grained token for this repository.",
    );
    if (!$("key").reportValidity()) return;
    token = k;
    $("key").value = "";
    $("dialog").close();
    if (span) update(span);
    else message("Token in memory. Access is checked when you update.");
  };
}
$("access").onclick = () => access();
async function update(span) {
  if (!token) return access(span);
  syncButtons.forEach((b) => (b.disabled = true));
  message("Requesting manual update…");
  try {
    const r = await fetch(dispatch, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2026-03-10",
      },
      body: JSON.stringify({
        ref: "main",
        inputs: { history: span, game: GAME },
      }),
    });
    if (!r.ok) {
      token = "";
      throw Error(
        "GitHub declined the update (" + r.status + "). Check owner access.",
      );
    }
    const runId = r.status === 204 ? null : (await r.json()).workflow_run_id;
    message(
      runId
        ? "Updating saved history… "
        : "Update requested. Reload after deployment.",
    );
    const a = document.createElement("a");
    a.href = runId
      ? "https://github.com/" + repo + "/actions/runs/" + runId
      : workflow;
    a.textContent = " View run ↗";
    a.target = "_blank";
    a.rel = "noopener";
    $("notice").append(a);
    if (!runId) return;
    // Only follow this explicit request. No background exchange updates.
    for (let i = 0; i < 360; i++) {
      await new Promise((done) => setTimeout(done, 15000));
      const status = await fetch(
        "https://api.github.com/repos/" + repo + "/actions/runs/" + runId,
        {
          cache: "no-store",
          headers: token ? { Authorization: "Bearer " + token } : {},
        },
      );
      if (!status.ok) break;
      const run = await status.json();
      $("notice").firstChild.textContent =
        "Manual update · " +
        run.status.replaceAll("_", " ") +
        " · " +
        Math.round(((i + 1) / 4) * 10) / 10 +
        " min ";
      if (run.status !== "completed") continue;
      if (run.conclusion !== "success") {
        $("notice").firstChild.textContent =
          "Update " + run.conclusion + ". Previous data retained. ";
        return;
      }
      view = span;
      await read("?run=" + runId);
      message(
        "Update complete. Viewing " +
          (span === "max" ? "all saved history" : span + " hours") +
          ".",
      );
      return;
    }
    $("notice").firstChild.textContent =
      "Check the workflow for progress and reload after deployment. ";
  } catch (e) {
    message(e.message);
  } finally {
    syncButtons.forEach((b) => (b.disabled = false));
  }
}
syncButtons.forEach((b) => (b.onclick = () => update(b.dataset.sync)));
