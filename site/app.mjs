import { START, HOUR } from "./constants.mjs";
import { catalog } from "./catalog.mjs";
import { markets, rank, quote } from "./model.mjs";
const $ = (id) => document.getElementById(id);
const repo = "arden3/poe2-exchange",
  workflow = "https://github.com/" + repo + "/actions/workflows/update.yml";
const dispatch =
  "https://api.github.com/repos/" +
  repo +
  "/actions/workflows/update.yml/dispatches";
const fmt = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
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
const idList = ["balance", "share", "gold", "minVolume", "minProfit", "base"];
let amounts = [50, 10];
try {
  const saved = JSON.parse(localStorage.getItem("ledger"));
  if (saved) {
    for (const id of idList)
      if (Number.isFinite(saved[id])) $(id).value = saved[id];
    amounts = saved.amounts || amounts;
  }
} catch {}
function draw() {
  if (!db) return;
  settings = Object.fromEntries(idList.map((id) => [id, Number($(id).value)]));
  settings.sort = $("sort").value;
  amounts[settings.base] = settings.balance;
  try {
    localStorage.setItem("ledger", JSON.stringify({ ...settings, amounts }));
  } catch {}
  unit = settings.base ? "d" : "c";
  $("percent").textContent = settings.share + "%";
  const cap = Math.floor((settings.balance * settings.share) / 100);
  $("cap").textContent = fmt(cap) + unit + " max per trade";
  $("eff").textContent = unit + " / 1k gold";
  document.querySelectorAll("[data-view]").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === view);
    b.setAttribute("aria-pressed", b.dataset.view === view);
  });
  current = markets(db, settings.base, view);
  const ranked = $("filters").checkValidity()
    ? rank(current.items, settings)
    : [];
  top = ranked.slice(0, 10);
  $("summary").textContent =
    current.items.length +
    " tracked markets · " +
    ranked.length +
    " eligible · " +
    current.hours +
    "/" +
    current.count +
    " hours saved · Verify in-game";
  $("list").innerHTML =
    top
      .map(
        (r, i) =>
          `<tr data-id="${r.id}"><td>${i + 1}</td><td><button>${icon(r.id)}${r.name}</button></td><td>${r.q}</td><td>${r.buy}${unit} <span class="faint">→</span> ${r.sell}${unit}</td><td><strong>+${r.profit}${unit}</strong></td><td>${fmt(r.gold)}</td><td><span class="eff">${r.eff.toFixed(2)}</span></td><td>${fmt(r.volume)}</td><td><div class="trend ${r.trend < 0 ? "down" : "up"}">${plot(r)}<span>${r.trend === null ? "—" : (r.trend >= 0 ? "+" : "") + r.trend.toFixed(1) + "%"}</span></div></td></tr>`,
      )
      .join("") ||
    `<tr><td colspan="9">${!cap ? "Increase your balance or per-trade share to allow one whole orb." : "No matching orders. Check the limits or explore all items."}</td></tr>`;
  explore();
}
function explore() {
  if (!current) return;
  $("all").innerHTML =
    current.items
      .filter((r) =>
        r.name.toLowerCase().includes($("search").value.toLowerCase()),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(
        (r) =>
          `<button data-id="${r.id}">${icon(r.id)}<span>${r.name}<small>${fmt(r.price)}${unit} · ${fmt(r.volume)}/h ${r.current ? "" : "· inactive"}</small></span></button>`,
      )
      .join("") || "No matching tracked items.";
}
$("browse").onclick = () => {
  $("explorer").hidden = !$("explorer").hidden;
  if (!$("explorer").hidden) $("search").focus();
};
$("search").oninput = explore;
$("filters").onsubmit = (e) => e.preventDefault();
$("filters").oninput = (e) => {
  if (e.target.id === "base") $("balance").value = amounts[+$("base").value];
  draw();
};
$("sort").onchange = draw;
$("reset").onclick = () => {
  amounts = [50, 10];
  $("filters").reset();
  $("sort").value = "gold";
  draw();
};
document.querySelectorAll("[data-view]").forEach(
  (b) =>
    (b.onclick = () => {
      view = b.dataset.view;
      draw();
    }),
);
function detail(id) {
  const r =
      top.find((x) => x.id === id) || current.items.find((x) => x.id === id),
    p = r.a.at(-1);
  const field = (name, label, v) =>
    `<label>${label}<input type="number" min="${name === "extra" ? 0 : 1}" step="1" id="${name}" value="${v}"></label>`;
  modal(`<div class="label">DIRECT ${unit === "c" ? "CHAOS" : "DIVINE"} MARKET</div><h2>${r.name}</h2>
 <p>${r.a.length} active hours · Average price and clipped hourly range</p>${plot(r, true)}
 <div class="row muted"><span>${date(r.a[0].t)}</span><span>${date(p.t)} UTC</span></div>
 <h3>Latest active hour</h3><div class="stats"><span>Average <b>${fmt(p.m)}${unit}</b></span><span>Raw range <b>${fmt(p.l)}–${fmt(p.h)}${unit}</b></span><span>Units traded <b>${fmt(p.q)}</b></span><span>Item stock <b>${fmt(p.smin)}–${fmt(p.smax)}</b></span><span>Currency stock <b>${fmt(p.bmin)}–${fmt(p.bmax)}${unit}</b></span><span>Gold per item <b>${fmt(r.goldPerItem ?? catalog.get(id).gold)}</b></span></div>
 <h3>Check your in-game orders</h3><p>Enter totals for the same quantity on both legs. Historical ranges can include price moves and isolated trades.</p>
 <div class="pair">${field("qty", "Units", r.q || 1)}${field("buy", "Buy (" + unit + ")", r.buy || Math.max(1, Math.ceil(r.low)))}${field("sell", "Sell (" + unit + ")", r.sell || Math.max(1, Math.floor(r.high)))}</div>
 ${field("extra", "Extra gold spent on cancelled orders", 0)}<div id="calc"></div>
 <p class="muted">${r.persistence ? "Original scenario · " + Math.round(100 * r.persistence) + "% of active hours had a comparable or wider relative range. " : ""}Fill times and competing orders are unavailable.</p>`);
  function calc() {
    const inputs = ["qty", "buy", "sell", "extra"].map($);
    if (inputs.some((x) => !x.value || !x.validity.valid))
      return ($("calc").textContent = "Enter valid whole numbers.");
    const t = quote(
      settings.base,
      catalog.get(id),
      ...inputs.map((x) => +x.value),
    );
    $("calc").innerHTML =
      `<strong>${fmt(t.profit)}${unit} profit · ${t.eff.toFixed(2)}${unit} / 1k gold</strong><br>${fmt(t.gold)} gold · ${fmt((100 * t.profit) / t.buy)}% ROI ${t.buy > Math.floor((settings.balance * settings.share) / 100) ? "· Above trade cap" : ""} ${t.gold > settings.gold ? "· Above gold budget" : ""}`;
  }
  $("content").oninput = calc;
  calc();
}
for (const el of [$("list"), $("all")])
  el.onclick = (e) => {
    const r = e.target.closest("[data-id]");
    if (r) detail(r.dataset.id);
  };
$("dialog").addEventListener("close", () => {
  $("content").oninput = null;
});
$("how").onclick = () =>
  modal(`<h2>How the shortlist works</h2>
<h3>What you’re seeing</h3><p>Same-currency trades only. GGG reports completed hours, not a live order book. The hourly extremes may never have coexisted. Check both sides in-game before committing gold.</p>
<h3>Order estimates</h3><p>For each hour we divide currency traded by units traded. We limit the low and high ratios to ±35% around that average, then apply their median relative offsets to the median price of the last three hours. Each order moves 10% inside that estimated range, rounded inward to whole orbs.</p>
<p>We test lots up to 10% of hourly volume (minimum one, maximum 1,000), within your per-trade balance and gold limits. The table shows totals for the entire lot. Each row is a separate alternative.</p>
<h3>Ranking</h3><p>Gold efficiency is profit per 1,000 gold for both legs. Turnover proxy divides profit by the time needed for the market to trade that quantity at its historical rate. It cannot predict your fill time. Cycle profit uses absolute profit. Each mode weights its score by the fraction of active hours with a wide enough relative range.</p>
<p>Units/h uses the lower of the recent three-hour and selected-window medians. Items need activity in the latest saved hour and at least half the requested hours. Trend compares the last three hourly averages with the prior three using medians. No volatility penalty.</p>
<h3>Coverage</h3><p>${catalog.size} named items with mapped gold costs. The public database is shared. Trade limits stay in this browser. Analysis windows only read saved history. Updates require GitHub owner access.</p>`);
async function read(version = "") {
  const r = await fetch("data/history.json.gz" + version, {
    cache: "no-store",
  });
  if (!r.ok) throw Error("History unavailable");
  const bytes = new Uint8Array(await r.arrayBuffer());
  const blob = new Blob([bytes]);
  db = JSON.parse(
    await new Response(
      bytes[0] === 31
        ? blob.stream().pipeThrough(new DecompressionStream("gzip"))
        : blob,
    ).text(),
  );
  $("stamp").textContent =
    "Through " +
    date(db.end) +
    " UTC · " +
    spanText(Object.keys(db.hours).length) +
    " saved";
  draw();
}
$("max").textContent =
  "Max · " + spanText(Math.floor(Date.now() / 3600000) - START / HOUR);
read().catch(() => {
  $("stamp").textContent = "Unable to load saved history. Please reload.";
});
function access(span) {
  modal(`<h2>${span ? "Update " + (span === "max" ? "league history" : span + "h") : "Owner access"}</h2>
 <p>Only repository maintainers can publish data. Use <a href="${workflow}" target="_blank" rel="noopener">Run workflow on GitHub ↗</a>, select <b>${span || "24"}</b> and reload this page after deployment. No token needed for this option.</p>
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
      body: JSON.stringify({ ref: "main", inputs: { history: span } }),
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
