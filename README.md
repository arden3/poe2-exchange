# Orb Ledger

[PoE 2 · Conquerors of Wraeclast](https://arden3.github.io/poe2-exchange/) and [PoE 1 · Covens](https://arden3.github.io/poe2-exchange/poe1/) track separate softcore markets. Each game uses its own gold costs, history and saved settings.

## Ranking and historical ranges

**Gold-efficient market making** is the default. Each game remembers its own selection. The scanner checks both directions of every pair traded in the last 24 saved hours. It proposes buying and reselling one unit for whole amounts of the same payment currency. Pricing requires known gold fees and a direct divine conversion with at least 30 divines traded in the latest hour, unless paying in divines.

Both games start at 240,000 gold per divine of profit and 0.55 divine per order. PoE 2 starts at 27% minimum sale margin and 60 units/hour, PoE 1 at 20% and 30 units/hour. All four limits are adjustable. Sale margin divides profit by sale proceeds. Turnover uses the lower of latest volume and median active hourly volume over six hours.

Both targets must fit inside the last three hourly ranges around each hour’s VWAP. At least four of the last six hours must span both targets. PoE 2 also screens out tiny trades relative to the limits. Ranking rewards divine profit per cycle relative to gold per divine, turnover up to 400 units/hour, repeat coverage over six and 24 hours and margins near 32%. Executions at different times cannot confirm a simultaneous spread or fill time.

Gold includes both received amounts and conversion of profits to divines. PoE 2 applies a provisional 1.9× adjustment based on one reported Perfect Jeweller’s Orb benchmark. Check actual combined fees in the pair calculator before trading.

### Other pricing models

**3h detrended** and **5h detrended** compare each of the last 24 hourly log VWAPs to its centred moving average. We shorten windows at the day’s edges, skip windows with missing trades and require 12 usable deviations. The 10th to 90th percentile distance sets the width around the latest VWAP on a log scale.

**6-day baseline** takes the median 3h detrended width from the six preceding 24-hour blocks, excluding the latest day. At least three valid blocks are required. **Latest hourly extremes** clips the last hour’s reported range to ±35% around its VWAP.

All models move 10% inside each end, rounding inward to whole orbs. These are price variation estimates. They cannot establish a live bid–ask spread. The history tabs only change comparisons and charts.

**Model agreement** counts one point each for a top-ten place in the 3h, 5h and baseline lists under the same sort, category, limits and weights. The latest extremes list is shown separately. Agreement does not affect scores. The models share data and may choose different lots.

The price models read up to 168 hours of saved data independently of the 24h, 72h and All saved display windows. To backfill a week locally use `node update.mjs 168 poe1` or `node update.mjs 168 poe2`. The dashboard does not initiate a backfill when switching models.

The timestamp is UTC and may be stale. GGG reports executed ranges without simultaneous bid and ask quotes. Verify both sides in-game.

The three sliders default to 50% model profit, 38% volume and 12% gold efficiency. Older settings retain the proportions of these factors, rounded to whole points. Each score component uses x/(x + midpoint). The midpoints are a quarter of the per-trade cap (minimum one), 60 lots per hour and profit worth 10% of gold spent at the settlement currency’s fee. Other sorts use only the selected metric.

We test lots up to 10% of that hour’s volume (minimum one, maximum 1,000). The budget, minimum volume, gold and profit limits apply. Missing model inputs never fall back to a different model.

**Low–high / unit** reports the selected window’s raw extremes for one item. **Latest VWAP / unit** divides settlement currency traded by item units traded during the final saved hour. Item details show the range of hourly volume-weighted averages over the trailing 24 hours, counting only observed hours. That range describes price movement. It cannot identify simultaneous bids and asks. Buy, sell and profit figures are totals for the proposed lot.

**Historical profit** applies the old median relative offsets across the selected window to the median of the last three hourly averages. It uses the same lot, clipping, rounding and inward adjustments. A dash means no positive spread. The history window controls this comparison, raw extremes, trends, charts and catalogue history only. The order calculator shows range coverage for context.

## Manual updates

The three update buttons request the last 24 hours, 72 hours, or every completed hour since the selected league start recorded in site/constants.mjs. The importer reuses completed hours. Viewing the page, changing filters and selecting history tabs never trigger an import.

* A repository maintainer can use [Run workflow](https://github.com/arden3/poe2-exchange/actions/workflows/update.yml) on main and select the game without entering a token on Pages. Reload after it succeeds.
* For direct dispatch from the dashboard, Owner access accepts a short-lived fine-grained GitHub token limited to this repository with Actions read/write access. Use it only on the trusted site. By default, access ends on navigation or reload. **This tab** keeps an in-memory session for up to eight hours across reloads and game switches in supported browsers. A SharedWorker sends the credential only to api.github.com for this workflow and run status. Session storage contains a random worker name. A duplicated tab can inherit it. The browser can end the session early.
* **This browser** saves a shared encrypted copy in this browser profile for both games. Unlock it with a compatible passkey (WebAuthn PRF with required user verification) or a strong unique passphrase. AES-256-GCM uses a random IV and an encryption key derived from the passkey or via PBKDF2-SHA256 with a random salt and 600,000 iterations. The dashboard never saves the plaintext token, passphrase or decryption key. Unlock is explicit and lasts at most eight hours. Only trust this on a private device and trusted origin. Compromised site scripts can still access secrets during entry or unlock.
* **Lock** ends the active session in this tab. **Forget saved token** removes the encrypted copy for both dashboards on this browser. It does not remove a passkey from your provider or revoke the GitHub token. Clearing site data or losing access to the passkey or passphrase requires entering the token again. Keep a backup in a password manager. Never commit a token.
* The workflow runs tests, imports missing digests, commits the compressed snapshot to main and deploys site/ to Pages. No cron or push triggers. A full backfill may take several minutes. If an hour is not published yet, retry later.

## Interpretation

Read Methodology on the dashboard. The shortlist models hypothetical **order totals** in the same currency. It does not observe executable spreads or fills. Compare both sides in game. The in-game gold quote takes precedence over the estimate. The saved settings are browser-local and the gold limit applies to a single cycle. Rankings are alternatives, not a combined portfolio.

## Catalogue and prices

Select **Catalogue** to search by name or filter by category. All items includes inactive entries. Traded anywhere includes every item with completed trades in the selected window. Direct market requires a pair with the selected trading currency. Eligible flips shows all qualifying results in rank order. Select an item to inspect its other markets. Changing that selection also changes the trading currency in the sidebar.

Chaos, Divine and Exalted are first in the list. Other settlement items use “u” for units. Set the balance for each item separately. The shortlist category control limits the top ten to one category without hiding other items in the catalogue.

The importer keeps every pair with positive reported volume for both items from the [GGG public exchange endpoint](https://www.pathofexile.com/developer/docs/reference#currencyexchange). No conversion through another currency is used. Daily gzip files contain rows of two item indices into the manifest's path list, their volumes, the low and high ratios in first-item units per second item, second-item stock bounds and first-item stock bounds. The dashboard inverts prices and exchanges volumes and stock when reading a pair in reverse. If a ratio is missing, the hour retains its volume but cannot contribute to raw extremes or matching hours.

Gold and display names are a reference snapshot. To refresh them, save [PoE2DB's Currency Exchange list](https://poe2db.tw/us/Currency_Exchange) as cache/fees.html and [RePoE's PoE 2 base items](https://repoe-fork.github.io/poe2/base_items.json) as cache/items.json. Run `node build-catalog.mjs`, review the generated site/reference.mjs and run tests. Item metadata paths with the same exchange name are treated as aliases. Categories and icons are for navigation. A new GGG item without a mapping is shown using its ID but cannot enter the ranking until its fee is known.

For PoE 1 use [PoEDB](https://poedb.tw/us/Currency_Exchange) and [RePoE](https://repoe-fork.github.io/base_items.json) saved as cache/fees1.html and cache/items1.json, then run `node build-catalog.mjs poe1`. Run `node build-pages.mjs` after editing site/index.html to regenerate the second page.

## Local use

Use Node 20+ and curl. Run `node --test`, optionally `node update.mjs 24 poe2` (choose 24, 72 or max and poe1 or poe2), then serve site/ with a static HTTP server. The public site's owner controls target the original repository. Forks should change the repository reference in site/app.mjs, update the importer contact and configure Pages for GitHub Actions.

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
