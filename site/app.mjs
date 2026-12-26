import { START, HOUR, GAME } from "./constants.mjs";
import { catalog, baseId, bases, suffix } from "./items.mjs";
import { openHistory } from "./history.mjs";
import {
  markets,
  quote,
  hits,
  weights,
  restoreWeights,
  rebalance,
} from "./model.mjs";
import { labels, prepareModels, compare } from "./models.mjs";
import {
  scanPairs,
  rankPairs,
  economics,
  makerDefaults,
  allowance,
} from "./maker.mjs";
let comparison, scan, eligiblePairs;
const $ = (id) => document.getElementById(id);
const repo = "arden3/poe2-exchange",
  workflow = "https://github.com/" + repo + "/actions/workflows/update.yml";
import { owner, canRemember } from "./owner-session.mjs";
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
function bounds(lo, hi) {
  return lo == null ? "—" : fmt(lo) + "–" + fmt(hi) + unit;
}
const pct = (n, total) => fmt(Math.round((n * 1000) / total) / 10) + "%";
const idList = [
  "balance",
  "share",
  "gold",
  "minVolume",
  "minProfit",
  "base",
  ...Object.keys(makerDefaults),
];
let amounts = [50, 10, 100],
  historyStore,
  ranked = [],
  page = 0,
  scopeBase,
  loading = 0;
const titles = {
  profit: "Model profit",
  volume: "Volume",
  gold: "Gold efficiency",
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
  $("model").add(
    new Option("Gold-efficient market making", "maker", true, true),
  );
  for (const [key, name] of Object.entries(labels))
    $("model").add(new Option(name, key));
  for (const [key, value] of Object.entries(makerDefaults))
    $(key).defaultValue = value;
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
    if (saved.makerVersion === 1 && Object.hasOwn(labels, saved.model))
      $("model").value = saved.model;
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
  settings.model = $("model").value;
  settings.mix = mix;
  const maker = settings.model === "maker";
  settings.makerVersion = 1;
  $("singleLimits").disabled = $("singleLimits").hidden = maker;
  $("makerLimits").disabled = $("makerLimits").hidden = !maker;
  for (const id of ["sort", "singleResults", "singleNote", "scope"])
    $(id).hidden = maker;
  for (const id of ["makerResults", "makerNote", "pairScope"])
    $(id).hidden = !maker;
  $("catalogueTitle").textContent = maker
    ? "Pair catalogue"
    : "Exchange catalogue";
  $("search").placeholder = maker ? "Find item or currency" : "Find an item";
  $("weights").hidden = maker || settings.sort !== "weighted";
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
  if (maker) return drawMaker();
  if (!current || scopeBase !== settings.base) {
    current = markets(db, settings.base, view);
    current.models = prepareModels(db, settings.base, current.items);
    scopeBase = settings.base;
  }
  comparison = $("filters").checkValidity()
    ? compare(current.models, settings, $("shortCategory").value)
    : null;
  ranked = comparison?.ranked ?? [];
  const filteredRanks = ranked.filter(
    (r) => !$("shortCategory").value || r.category === $("shortCategory").value,
  );
  top = filteredRanks.slice(0, 10);
  $("summary").textContent =
    labels[settings.model] +
    " · " +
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
          `<tr data-id="${r.id}"><td>${i + 1}</td><td><button>${icon(r.id)}${r.name}</button></td><td>${r.q}</td><td class="range">${bounds(r.historyLow, r.historyHigh)}</td><td class="vwap" title="24h hourly VWAP range per unit · ${bounds(r.dayVWAP.low, r.dayVWAP.high)} · ${r.dayVWAP.hours}/24 hours">${fmt(r.latestVWAP)}${unit}</td><td class="orders">${r.buy}${unit} <span class="faint">→</span> ${r.sell}${unit}</td><td class="latest"><strong>+${r.profit}${unit}</strong><small>${pct(r.profit, r.buy)}</small></td><td class="historical" title="Same quantity · ${r.historyOrder.buy}${unit} → ${r.historyOrder.sell}${unit}">${r.historyOrder.profit ? `+${r.historyOrder.profit}${unit}<small>${pct(r.historyOrder.profit, r.historyOrder.buy)}</small>` : "—"}</td><td>${fmt(r.volume)}</td><td>${fmt(r.gold)}</td><td><span class="eff">${r.eff.toFixed(2)}</span></td><td class="agreement" title="${
            comparison
              .agreement(r.id)
              .map((k) => labels[k])
              .join(", ") || "No detrended top-ten appearances"
          }"><b>${comparison.agreement(r.id).length}/3</b></td><td><div class="trend ${r.trend < 0 ? "down" : "up"}">${plot(r)}<span>${r.trend === null ? "—" : (r.trend >= 0 ? "+" : "") + r.trend.toFixed(1) + "%"}</span></div></td></tr>`,
      )
      .join("") ||
    `<tr><td colspan="13">${!cap ? "Increase your balance or per-trade share to allow one whole orb." : !current.models[settings.model].length ? "Insufficient history for this model. Check saved hours or choose another model." : "No matching orders. Check the limits or explore all items."}</td></tr>`;
  explore();
}
const currencyName = (base) => catalog.get(base).name;
function drawMaker() {
  scan ??= scanPairs(db);
  const valid = $("filters").checkValidity();
  const category = $("shortCategory").value;
  ranked = valid ? rankPairs(scan, settings) : [];
  eligiblePairs = new Map(
    ranked.map((r, i) => [r.base + "|" + r.id, { ...r, position: i + 1 }]),
  );
  const filtered = ranked.filter((r) => !category || category === r.category);
  const equiv = [0, 2]
    .map((n) =>
      scan.rates.get(baseId(n))
        ? fmt(settings.maxInvestment * scan.rates.get(baseId(n))) + suffix(n)
        : "",
    )
    .filter(Boolean);
  $("equivalent").textContent = valid
    ? "Order cap ≈ " +
      (equiv.join(" or ") || fmt(settings.maxInvestment) + " div")
    : "Check the four limits.";
  $("summary").textContent =
    fmt(scan.count) +
    " pairs scanned both ways · " +
    filtered.length +
    " eligible · Single-item orders";
  $("makerNote").textContent =
    "Targets use the last 24 saved hours. Range hits show how often both prices occurred within an hourly range. " +
    (allowance > 1 ? "Gold/div includes a 1.9× safety factor. " : "") +
    "Select a pair to test live prices.";
  $("makerRows").innerHTML =
    filtered
      .slice(0, 10)
      .map(
        (r, n) => `<tr data-id="${r.id}" data-base="${r.base}">
  <td>${n + 1}</td><td><button>${icon(r.id)}${r.name}</button></td><td>${currencyName(r.base)}</td>
  <td>${fmt(r.buy)} → ${fmt(r.sell)}</td><td><strong>+${fmt(r.profit)}</strong></td>
  <td>${pct(r.profit, r.sell)}</td><td><b class="eff">${fmt(Math.ceil(r.goldDiv))}</b></td>
  <td>${fmt(r.cycles)}</td><td>${fmt(r.volume)}</td><td>${r.six}/6</td></tr>`,
      )
      .join("") ||
    `<tr><td colspan="10">${valid ? "No pairs qualify. Try a lower margin or turnover, or raise the order or gold limit." : "Complete all four trade limits with valid numbers."}</td></tr>`;
  explore();
}
function exploreMaker() {
  if (!scan) return;
  const text = $("search").value.trim().toLowerCase(),
    cat = $("category").value;
  const entries = (
    $("pairScope").value === "eligible"
      ? [...eligiblePairs.values()]
      : [...scan.pairs.values()]
  ).filter((r) => {
    const item = catalog.get(r.id);
    return (
      (!cat || cat === item.category) &&
      (!text ||
        (item.name + " " + currencyName(r.base)).toLowerCase().includes(text))
    );
  });
  const pages = Math.max(1, Math.ceil(entries.length / 24));
  page = Math.min(page, pages - 1);
  $("count").textContent =
    fmt(entries.length) + " directed pairs · item priced in the named currency";
  $("all").innerHTML =
    entries
      .slice(page * 24, page * 24 + 24)
      .map((r) => {
        const item = catalog.get(r.id),
          match = eligiblePairs.get(r.base + "|" + r.id);
        return `<button data-id="${item.id}" data-base="${r.base}">${icon(item.id)}<span>${item.name}<small>in ${currencyName(r.base)}</small><small>${match ? `#${match.position} · ${match.buy} → ${match.sell} · ${fmt(Math.ceil(match.goldDiv))} gold/div` : "Outside shortlist limits or insufficient data"}</small></span></button>`;
      })
      .join("") || "No matching pairs.";
  $("prev").disabled = page === 0;
  $("next").disabled = page === pages - 1;
  $("page").textContent = page + 1 + " / " + pages;
}
function makerDetail(id, base) {
  const key = base + "|" + id,
    r = eligiblePairs.get(key),
    pair = scan.pairs.get(key),
    fx = scan.rates.get(base);
  const item = markets(db, base, view).items.find((i) => i.id === id);
  if (!item) return;
  const p = pair.hours[0],
    currency = currencyName(base);
  modal(`<div class="label">GOLD-EFFICIENT MARKET MAKING</div><h2>${item.name}</h2>
 <p>One item priced in <b>${currency}</b> · ${fx ? fmt(fx) + " per divine" : "No liquid direct divine rate"}</p>
 ${r ? `<div class="stats"><span>Buy → Sell <b>${r.buy} → ${r.sell}</b></span><span>Margin <b>${pct(r.profit, r.sell)}</b></span><span>Capital <b>${fmt(r.investment)} div</b></span><span>Trades per divine <b>${fmt(r.cycles)}</b></span><span>Range hits <b>${r.six}/6 · ${r.day}/24</b></span><span>Turnover <b>${fmt(r.volume)} units/h</b></span></div>` : "<p>No eligible proposal for this direction under the current limits.</p>"}
 <p>Latest hourly VWAP · ${p ? fmt(p.m) + " · " + fmt(p.q) + " units traded" : "No trades"}<br>Raw low–high · ${item.historyLow === null ? "Unavailable" : fmt(item.historyLow) + "–" + fmt(item.historyHigh)} over ${item.saved} saved hours</p>
 ${plot(item, true)}<div class="row muted"><span>${date(item.a[0].t)}</span><span>${date(item.a.at(-1).t)} UTC</span></div>
 <h3>Check your in-game orders</h3><p>Enter prices in ${currency} for one item. Leave total gold blank to use the fee estimate.</p>
 <div class="pair"><label>Buy<input id="buy" type="number" min="1" step="1" value="${r?.buy ?? ""}" required></label><label>Sell<input id="sell" type="number" min="1" step="1" value="${r?.sell ?? ""}" required></label></div>
 <label>Actual gold for both orders, including cancellations<input id="paid" type="number" min="1" step="1" placeholder="Optional"></label>
 <div id="calc" role="status"></div>
 <p id="hitRate"></p><p class="muted">Hourly extremes can occur at different times. Turnover is market volume and cannot predict your fill time. Gold per divine includes the estimated conversion fee when applicable.</p>
 <button id="flipPair" class="link">Inspect reverse direction</button>`);
  function calc() {
    const b = $("buy").valueAsNumber,
      s = $("sell").valueAsNumber,
      paid = $("paid").valueAsNumber;
    $("hitRate").textContent = "";
    if (["buy", "sell", "paid"].some((k) => !$(k).validity.valid) || !(s > b))
      return ($("calc").textContent =
        "Enter whole prices with sell above buy.");
    const stat = economics(base, id, fx, b, s);
    const cost =
      paid && fx
        ? (paid * fx) / (s - b) +
          (base === baseId(1) ? 0 : catalog.get(baseId(1)).gold)
        : stat?.goldDiv;
    const raw =
      stat && !paid
        ? `<br>${fmt(stat.gold)} gold per cycle · ${fmt(Math.ceil(stat.rawGold))} gold/div before allowance`
        : "";
    $("calc").innerHTML =
      `<strong>+${fmt(s - b)} · ${pct(s - b, s)} sale margin · ${pct(s - b, b)} ROI</strong>${raw}<br>${cost ? `<b>${fmt(Math.ceil(cost))} gold/div</b> · ${paid ? "Entered fees" : allowance > 1 ? "1.9× estimate" : "Estimated fees"} · ${cost <= settings.maxGoldDiv ? "Within gold limit" : "Above gold limit"}` : "Gold/div unavailable"}${fx && b / fx > settings.maxInvestment ? " · Above order cap" : ""}`;
    $("hitRate").textContent =
      "Range coverage · " + hits(item, 1, b, s) + "/" + item.saved + " hours";
  }
  $("flipPair").onclick = () => makerDetail(base, id);
  $("content").oninput = calc;
  calc();
}
function explore(reset = true) {
  if (reset) page = 0;
  if ($("explorer").hidden || !settings) return;
  if (settings.model === "maker") return exploreMaker();
  if (!current) return;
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
              ? fmt(r.a.at(-1).m) +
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
$("pairScope").onchange = () => explore();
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
  $("pairScope").value = "eligible";
  resetWeights();
};
document.querySelectorAll("[data-view]").forEach(
  (b) =>
    (b.onclick = () => {
      changeWindow(b.dataset.view);
    }),
);
function modelDetails(item) {
  if (!comparison) return "";
  if ($("shortCategory").value && item.category !== $("shortCategory").value)
    return "<p>Clear the shortlist category to compare ranks for this item.</p>";
  const lines = Object.entries(labels)
    .map(([key, name]) => {
      const entry = comparison.positions[key].get(item.id);
      const r = entry?.row;
      const available = current.models[key].some((i) => i.id === item.id);
      return `<div class="modelLine ${settings.model === key ? "chosen" : ""}"><span>${name}</span><b>${entry ? "#" + entry.rank : "—"}</b><span>${r ? `×${r.q} · ${r.buy}${unit} → ${r.sell}${unit}` : available ? "No eligible lot" : "Insufficient history"}</span></div>`;
    })
    .join("");
  return `<h3>Model agreement · ${comparison.agreement(item.id).length}/3</h3>${lines}<p class="muted">Agreement counts top-ten ranks in the first three lists. Latest hourly extremes is shown for comparison.</p>`;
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
 <p><b>Latest hourly VWAP / unit · ${r.latestVWAP === null ? "No trades" : fmt(r.latestVWAP) + unit}</b><br>24h hourly VWAP range / unit · ${bounds(r.dayVWAP.low, r.dayVWAP.high)} (${r.dayVWAP.hours}/24 active hours)</p>
 <p class="muted">This range shows how the average traded price moved. It cannot measure the gap between simultaneous buy and sell orders.</p>
 <p>Raw low–high per unit · <b>${bounds(r.historyLow, r.historyHigh)}</b> over ${r.saved} saved hours${view === "24" ? "" : `<br>Selected window VWAP range / unit · <b>${bounds(r.averageLow, r.averageHigh)}</b>`}</p>
 ${r.repeatedBounds ? "<p><b>Identical extremes in every reported hour.</b> Even a few small trades can set these bounds. The data cannot show how much traded at either price.</p>" : ""}
 ${r.parts ? `<p><b>${labels[settings.model]} · ×${r.q}</b> · ${r.buy}${unit} → ${r.sell}${unit} · +${r.profit}${unit} (${pct(r.profit, r.buy)})<br><b>Historical profit · ${view === "max" ? "All saved" : view + "h"}</b> · ${r.historyOrder.profit ? `${r.historyOrder.buy}${unit} → ${r.historyOrder.sell}${unit} · +${r.historyOrder.profit}${unit} (${pct(r.historyOrder.profit, r.historyOrder.buy)})` : "No positive spread at this quantity"} · Comparison only</p>` : ""}
 ${r.parts && settings.sort === "weighted" ? `<p id="scoreNote">Score ${r.score.toFixed(1)}/100 · Model profit ${r.parts.profit.toFixed(1)} · Volume ${r.parts.volume.toFixed(1)} · Gold efficiency ${r.parts.gold.toFixed(1)}</p>` : ""}
 ${modelDetails(r)}<h3>Latest active hour</h3><div class="stats"><span>Average <b>${fmt(p.m)}${unit}</b></span><span>Raw range <b>${bounds(p.l, p.h)}</b></span><span>Units traded <b>${fmt(p.q)}</b></span><span>Item stock <b>${fmt(p.smin)}–${fmt(p.smax)}</b></span><span>Currency stock <b>${fmt(p.bmin)}–${fmt(p.bmax)}${unit}</b></span><span>Gold per item <b>${item.gold ? fmt(item.gold) : "Unknown"}</b></span></div>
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
        ? `Range coverage · ${n}/${r.saved} hours (${pct(n, r.saved)}) · Raw range / unit · ${bounds(r.historyLow, r.historyHigh)}`
        : "No positive margin.";
    if (t.gold === null) {
      $("calc").textContent =
        fmt(t.profit) + unit + " profit · Unknown gold cost";
      return;
    }
    $("calc").innerHTML =
      `<strong>${fmt(t.profit)}${unit} potential profit · ${t.eff.toFixed(2)}${unit} / 1k gold</strong><br>${fmt(t.gold)} gold · ${fmt((100 * t.profit) / t.buy)}% ROI ${t.buy > Math.floor((settings.balance * settings.share) / 100) ? "· Above trade cap" : ""} ${t.gold > settings.gold ? "· Above gold budget" : ""}`;
  }
  $("content").oninput = calc;
  calc();
  pairs();
}
for (const el of [$("list"), $("all"), $("makerRows")])
  el.onclick = (e) => {
    const r = e.target.closest("[data-id]");
    if (r?.dataset.base) makerDetail(r.dataset.id, r.dataset.base);
    else if (r) detail(r.dataset.id);
  };

$("how").onclick = () =>
  modal(`<h2>How the shortlist works</h2>
<h3>What you’re seeing</h3><p>Same-currency trades only. GGG reports completed hours, not a live order book. The hourly extremes may never have coexisted. Check both sides in-game before committing gold.</p>
<h3>Prices per unit</h3><p>Low–high uses raw extremes from the selected history window. Latest VWAP divides total settlement currency traded by total item units traded in the final saved hour. Item details show the lowest and highest hourly VWAP in the last 24 hours, skipping missing or inactive hours. The selected display window changes the chart and raw extremes only.</p>
<h3>Gold-efficient market making · default</h3>
<p>Scan every pair traded in the last 24 saved hours in both directions. Each proposal buys and resells one item in the same currency. Comparing currencies requires a direct rate with at least 30 divines traded in the latest hour, or settlement in divines. We skip unknown fees. Your maximum order is measured in divine equivalents.</p>
<p>Targets sit strictly inside each of the last three hourly ranges and bracket all three VWAPs. Start within 76–128% of the latest VWAP, aiming for no more than 35% sale margin or three percentage points above your minimum, whichever is higher. Require four matching hours out of six. Turnover uses the lower of the latest volume and the median of active hours over six hours.</p>
<p>Sale margin is profit divided by the sale price. Gold per divine uses the fees on both orders times the number of cycles needed to earn one divine, plus the conversion fee if needed. PoE 2 multiplies that cost by 1.9 as a precaution based on one reported trade strategy. This is an assumption. Enter actual cycle fees to bypass it. PoE 1 uses the fee schedule directly.</p>
<p>To avoid tiny trades, PoE 2 starts at 0.12 divine invested and 0.07 divine profit, reduced for tighter order caps or lower margin thresholds. Ranking rewards profit per cycle, turnover up to 400 units/h, recurring ranges over 6 and 24 hours, margins near 32% and lower gold costs. No automatic trades or updates.</p>
<h3>Single-currency models</h3><p><b>3h detrended</b> and <b>5h detrended</b> compare each of the last 24 hourly log VWAPs to its centred moving average. We shorten windows at the day’s edges, skip windows with missing trades and require 12 usable deviations. The 10th to 90th percentile distance sets the width around the latest VWAP on a log scale.</p>
<p><b>6-day baseline</b> takes the median 3h detrended width from the six preceding 24-hour blocks, excluding the latest day. At least three valid blocks are required. <b>Latest hourly extremes</b> clips the last hour’s reported range to ±35% around its VWAP.</p>
<p>These four models move 10% inside each end, rounding inward to whole orbs. These are price variation estimates. They cannot establish a live bid–ask spread. The history tabs only change comparisons and charts.</p>
<h3>Model agreement</h3><p>One point each for a top-ten place in the 3h, 5h and baseline lists under the same sort, category, limits and weights. The latest extremes list is shown separately. Agreement does not affect scores. The models share data and may choose different lots.</p>
<p>We test quantities up to 10% of that hour’s units traded (minimum one, maximum 1,000), within your balance and gold limits. Profit is the sell total minus the buy total. ROI divides profit by the buy total. Gold efficiency is this profit per 1,000 gold.</p>
<h3>Historical profit · comparison only</h3><p>For the same quantity, the previous model applies median relative low and high offsets across the selected window to the median average price of the last three hours. It uses the same clipping and rounding rules. A dash means no positive historical spread. Low–high shows raw extremes for the window. Changing the display window does not affect the model inputs.</p>
<h3>Weighted ranking</h3><p>Defaults are 50% model profit, 38% volume and 12% gold efficiency. Each earns its weight times x/(x + midpoint). Midpoints are a quarter of your trade cap (at least one orb), 60 lots per hour and profit worth 10% of gold spent at the settlement item's gold fee. Other sorts use only the chosen metric. Turnover divides profit by the time implied by hourly volume.</p>
<h3>Coverage</h3><p>All reported pairs with completed trades are collected. ${[...catalog.values()].filter((x) => x.gold).length} named items have mapped gold costs. Unmapped IDs are visible but excluded from ranking. Select a trading currency to compare direct markets. For other settlement items, u means units of the selected item. The public database is shared. Trade limits stay in this browser. Analysis windows only read saved history. Updates require GitHub owner access.</p>`);
// Index direct markets once, on first search. Each side has its own unit price.
let priceIndex,
  priceLimit = 50;
const priceBases = [baseId(0), baseId(2), baseId(1)];
function priceKey(text) {
  return text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
function indexPrices() {
  const items = [...catalog.values()]
    .map(({ id, name }) => ({
      id,
      name,
      key: priceKey(name),
      quotes: new Map(),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const quotes = new Map(items.map((item) => [item.id, item.quotes]));
  const times = Object.keys(db.hours)
    .map(Number)
    .sort((a, b) => b - a);
  for (const t of times) {
    for (const [a, b, v, q] of db.hours[t]) {
      const x = db.ids[a],
        y = db.ids[b];
      if (!(v > 0 && q > 0) || x === y || quotes.get(x).has(y)) continue;
      quotes.get(x).set(y, { price: q / v, t });
      quotes.get(y).set(x, { price: v / q, t });
    }
  }
  return { items, hours: times.length };
}
function priceCell(quote, label) {
  const when =
    quote && (quote.t === db.end - HOUR ? "Latest hour" : date(quote.t));
  return `<div><span class="priceUnit">${label}</span><strong>${quote ? fmt(quote.price) : "—"}</strong>${quote ? `<small title="${date(quote.t)} UTC">${when}</small>` : ""}</div>`;
}
function showPrices() {
  if (!db || $("pricePage").hidden) return;
  priceIndex ??= indexPrices();
  const words = priceKey($("lookup").value).split(" ");
  const matches = priceIndex.items.filter((item) =>
    words.every((word) => item.key.includes(word)),
  );
  $("priceCount").textContent = matches.length
    ? `${fmt(matches.length)} items · ${fmt(priceIndex.hours)} loaded hours · All trade limits ignored`
    : "No matching items. Try a shorter name.";
  $("priceList").innerHTML = matches
    .slice(0, priceLimit)
    .map(({ name, id, quotes }) => {
      const other = [...quotes.keys()].filter(
        (key) => !priceBases.includes(key),
      );
      return `<article class="priceRow"><div class="priceGrid">
      <div class="pair">${icon(id)}<b>${name}</b></div>
      ${priceBases.map((key, i) => priceCell(quotes.get(key), ["Chaos", "Exalted", "Divine"][i])).join("")}
    </div>${other.length ? `<details><summary>${other.length} other market${other.length === 1 ? "" : "s"}</summary></details>` : ""}</article>`;
    })
    .join("");
  $("priceList")
    .querySelectorAll("article")
    .forEach((row, i) => {
      const details = row.querySelector("details");
      if (!details) return;
      details.ontoggle = () => {
        if (!details.open || details.childElementCount > 1) return;
        for (const [key, quote] of matches[i].quotes) {
          if (priceBases.includes(key)) continue;
          const line = document.createElement("div");
          line.textContent =
            fmt(quote.price) +
            " " +
            catalog.get(key).name +
            " · " +
            date(quote.t) +
            " UTC";
          details.append(line);
        }
      };
    });
  $("morePrices").hidden = matches.length <= priceLimit;
}
function routeLedger() {
  const [page, params] = location.hash.split("?");
  const prices = page === "#prices";
  $("flipPage").hidden = prices;
  $("pricePage").hidden = !prices;
  $("pageTitle").textContent = prices ? "Price search" : "Flip shortlist";
  $(prices ? "flipsTab" : "pricesTab").removeAttribute("aria-current");
  $(prices ? "pricesTab" : "flipsTab").setAttribute("aria-current", "page");
  if (prices) {
    $("pricesTab").href = location.hash;
    $("lookup").value = new URLSearchParams(params).get("q") || "";
    priceLimit = 50;
    showPrices();
    $("lookup").focus({ preventScroll: true });
  }
}
$("lookup").oninput = () => {
  priceLimit = 50;
  const q = $("lookup").value;
  history.replaceState(
    null,
    "",
    "#prices" + (q ? "?" + new URLSearchParams({ q }) : ""),
  );
  $("pricesTab").href = location.hash;
  showPrices();
};
$("morePrices").onclick = () => {
  priceLimit += 50;
  showPrices();
};
window.addEventListener("hashchange", routeLedger);
routeLedger();
async function changeWindow(next, store = historyStore) {
  if (!store) return;
  const seq = ++loading;
  $("summary").textContent = "Reading saved history…";
  try {
    const loaded = await store.windowData(next);
    if (seq !== loading) return;
    view = next;
    db = loaded;
    priceIndex = null;
    showPrices();
    current = null;
    scan = null;
    historyStore = store;
    $("stamp").textContent =
      "Latest saved hour · " +
      date(db.end - HOUR) +
      " – " +
      date(db.end) +
      " UTC · " +
      spanText(store.count) +
      " saved";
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
import { vaultId, savedMode, canSave, seal, unlock } from "./vault.mjs";
let expiryTimer;
function showOwner(state) {
  clearTimeout(expiryTimer);
  $("access").textContent = state.expires
    ? "Owner connected"
    : savedMode()
      ? "Unlock owner"
      : "Owner access";
  if (state.expires)
    expiryTimer = setTimeout(
      () => showOwner({}),
      Math.max(0, state.expires - Date.now()),
    );
}
const restoreOwner = () =>
  owner({ action: "state" })
    .then(showOwner)
    .catch(() => showOwner({}));
let restored = restoreOwner();
window.addEventListener("pageshow", (event) => {
  if (event.persisted) restored = restoreOwner();
});
window.addEventListener("pagehide", () => {
  for (const id of ["key", "phrase", "repeat"]) if ($(id)) $(id).value = "";
});
async function access(span) {
  await restored;
  const state = await owner({ action: "state" });
  showOwner(state);
  const mode = savedMode();
  const forget = mode ? '<button id="forget">Forget saved token</button>' : "";
  const phrase =
    '<label>Passphrase<input type="password" id="phrase" required autocomplete="off"></label>';
  const manual = `<p>Or <a href="${workflow}" target="_blank" rel="noopener">run the workflow on GitHub ↗</a> with <b>${GAME}</b> and <b>${span || "24"}</b>.</p>`;
  const title = span
    ? "Update " + (span === "max" ? "league history" : span + "h")
    : "Owner access";
  if (state.expires) {
    modal(
      `<h2>Owner access</h2><p>Session ends by ${new Date(state.expires).toLocaleTimeString()}.${mode ? " Locking keeps your encrypted token in this browser." : " Disconnect to clear this session."}</p><button id="clear">${mode ? "Lock" : "Disconnect"}</button> ${forget}`,
    );
    $("clear").onclick = () => end(false);
  } else if (mode) {
    modal(`<h2>${title}</h2><p>${mode === "invalid" ? "The saved record is unreadable. Forget it to connect again." : mode === "phrase" ? "Enter your Orb Ledger passphrase." : "Confirm with the passkey you used to save your token."} Access lasts up to eight hours.</p>
    ${mode === "phrase" ? phrase : ""}
    <p id="problem" role="alert"></p>
    ${mode !== "invalid" ? `<button class="primary" id="unlock">${span ? "Unlock and update" : "Unlock"}</button>` : ""} ${forget}
    <p class="muted">Expired or replaced your GitHub token? Forget the saved copy to enter a new one.</p>${manual}`);
    if ($("unlock")) $("unlock").onclick = () => connect(mode, true);
  } else {
    modal(`<h2>${title}</h2>
    <p>Use a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained GitHub token</a> limited to <b>poe2-exchange</b> with Actions read and write.</p>
    <label>Fine-grained token<input id="key" type="password" autocomplete="off" placeholder="github_pat_…"></label>
    <label>Remember access<select id="retention"><option value="page">This page only</option>
    ${canRemember() ? '<option value="tab">This tab · up to 8 hours</option>' : ""}
    ${canSave() && window.PublicKeyCredential ? '<option value="passkey">This browser · unlock with a passkey</option>' : ""}
    ${canSave() ? '<option value="phrase">This browser · unlock with a passphrase</option>' : ""}</select></label>
    <div id="guidance"></div><p id="problem" role="alert"></p>
    <button id="connect" class="primary">${span ? "Connect and update" : "Connect"}</button>${manual}`);
    $("retention").onchange = () => {
      const choice = $("retention").value;
      $("guidance").innerHTML =
        choice === "page"
          ? "<p>Reloading or switching games clears access.</p>"
          : choice === "tab"
            ? "<p>In memory across reloads and game switches. The browser may end the session early.</p>"
            : `<p>Save encrypted in this browser for both games. Unlock after restart or after eight hours. Use only on a trusted device. Keep a backup in your password manager.</p>${choice === "passkey" ? "<p>Create a passkey and confirm it to test encryption. Some providers do not support this feature.</p>" : `<p>Use a unique passphrase of at least 16 characters, ideally five random words. It cannot be recovered.</p>${phrase}<label>Confirm passphrase<input id="repeat" type="password" autocomplete="off"></label>`}`;
    };
    $("retention").onchange();
    $("connect").onclick = () => connect($("retention").value, false);
  }
  if ($("forget")) $("forget").onclick = () => end(true);
  async function end(remove) {
    if (
      remove &&
      !confirm(
        "Delete the saved token for both games in this browser? This does not revoke it on GitHub or delete a passkey.",
      )
    )
      return;
    try {
      if (remove) localStorage.removeItem(vaultId);
      showOwner(await owner({ action: "clear" }));
      message(
        remove
          ? "Saved token removed."
          : mode
            ? "Owner session locked."
            : "Disconnected.",
      );
    } catch (e) {
      message(e.message);
    }
    $("dialog").close();
  }
  async function connect(choice, existing) {
    const action = $(existing ? "unlock" : "connect"),
      problem = $("problem");
    const persistent = ["passkey", "phrase"].includes(choice);
    let key = $("key")?.value.trim();
    const password = $("phrase")?.value || "";
    if (!existing && !/^github_pat_[a-zA-Z0-9_]+$/.test(key))
      return (problem.textContent = "Enter a fine-grained GitHub token.");
    if (
      choice === "phrase" &&
      !existing &&
      (password.trim().length < 16 || password !== $("repeat").value)
    )
      return (problem.textContent =
        "Enter matching passphrases of at least 16 characters.");
    action.disabled = true;
    if ($("retention")) $("retention").disabled = true;
    problem.textContent = "Connecting…";
    try {
      if (existing) {
        const raw = localStorage.getItem(vaultId);
        key = await unlock(raw, password);
        if (raw !== localStorage.getItem(vaultId)) throw Error();
      } else if (persistent) {
        const record = await seal(key, choice, password);
        if (!action.isConnected || !$("dialog").open) return;
        if (localStorage.getItem(vaultId)) throw Error();
        localStorage.setItem(vaultId, record);
      }
      if (!action.isConnected || !$("dialog").open) return;
    } catch {
      problem.textContent =
        choice === "passkey"
          ? "Passkey cancelled or encryption unavailable. Try a compatible passkey provider or a passphrase."
          : existing
            ? "Could not unlock. Check the passphrase."
            : "Could not save. Check browser storage and try again.";
      action.disabled = false;
      if ($("retention")) $("retention").disabled = false;
      return;
    }
    for (const id of ["key", "phrase", "repeat"]) if ($(id)) $(id).value = "";
    $("dialog").close();
    try {
      const remember = canRemember() && (choice === "tab" || persistent);
      let result;
      try {
        result = await owner({ action: "connect", key, remember });
      } catch (e) {
        if (!persistent) throw e;
        result = await owner({ action: "connect", key, remember: false });
      }
      showOwner(result);
      if (span) update(span);
      else
        message(
          persistent
            ? "Owner unlocked. GitHub checks access when you update."
            : remember
              ? "Owner session enabled for both games in this tab."
              : "Connected for this page only.",
        );
    } catch (e) {
      message(e.message);
    }
  }
}
window.addEventListener("storage", async (e) => {
  if (e.key === vaultId && e.newValue === null) {
    showOwner(await owner({ action: "clear" }));
    $("dialog").close();
    message("Saved token removed in another tab.");
  }
});
$("access").onclick = () => access().catch((e) => message(e.message));
async function update(span) {
  syncButtons.forEach((b) => (b.disabled = true));
  try {
    await restored;
    message("Requesting manual update…");
    const result = await owner({ action: "dispatch", game: GAME, span });
    showOwner(result);
    if (result.error)
      throw Error(
        "GitHub declined the update (" +
          result.error +
          "). Check owner access.",
      );
    if (!result.expires) {
      message("");
      return await access(span);
    }
    const { runId } = result;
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
      const run = await owner({ action: "status", runId });
      if (!run.expires || !a.isConnected) return;
      if (run.error) break;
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
    if ($("notice").firstChild)
      $("notice").firstChild.textContent =
        "Check the workflow for progress and reload after deployment. ";
  } catch (e) {
    message(e.message);
  } finally {
    syncButtons.forEach((b) => (b.disabled = false));
  }
}
syncButtons.forEach((b) => (b.onclick = () => update(b.dataset.sync)));
