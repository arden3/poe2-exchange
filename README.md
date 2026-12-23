# Orb Ledger

[PoE 2 · Conquerors of Wraeclast](https://arden3.github.io/poe2-exchange/) and [PoE 1 · Covens](https://arden3.github.io/poe2-exchange/poe1/) track separate softcore markets. Each game uses its own gold costs, history and saved settings.

## Ranking and historical ranges

In **Weighted ranking**, drag the five sliders to recalculate the shortlist, including the suggested quantity. Each slider redistributes the remaining percentage points proportionally. **Reset weights** restores 32/24/16/8/20 without resetting trading limits. The settings are stored separately per game on this browser.

The default weighted score allocates 32 points to gross profit per lot, 24 to volume relative to lot size, 16 to range coverage, 8 to gold efficiency and 20 to spread reliability. Profit, volume and gold use a saturating curve x/(x + midpoint). The respective midpoints are 25% of your per-trade cap (minimum one), 60 lots per hour and a profit worth 10% of gold spent at the currency's exchange fee. Fractional gold costs are rounded up separately for each order. Manual sorts rank by the chosen metric alone.

**Spread reliability** compares manual in-game checks against the proposal at the time. Open an item and save the gross percentage (sell − buy) / buy × 100 for the suggested quantity. Each check contributes min(1, observed percentage / suggested percentage). The score is (1 + sum of contributions) / (2 + checks), starting at neutral 50% when unchecked. Only the latest check per UTC hour in the last seven days counts, per browser, game, currency and item across history windows. This measures quote agreement, not fills. Set its weight to zero to ignore checks.

The raw low and high span the selected window and are scaled to the proposed lot. Range coverage counts saved hours whose reported low and high cover both targets for that lot. A saved hour without activity counts as a miss. Missing digests are excluded. Neither sequence nor executable size is known. Even 100% coverage does not establish a persistent spread. Each item shows the range of hourly volume-weighted averages for comparison. The pricing model continues to clip outliers independently of the raw display.

## Manual updates

The three update buttons request the last 24 hours, 72 hours, or every completed hour since the selected league start recorded in site/constants.mjs. The importer reuses completed hours. Viewing the page, changing filters and selecting history tabs never trigger an import.

* A repository maintainer can use [Run workflow](https://github.com/arden3/poe2-exchange/actions/workflows/update.yml) on main and select the game without entering a token on Pages. Reload after it succeeds.
* For direct dispatch from the dashboard, Owner access accepts a short-lived fine-grained GitHub token limited to this repository with Actions read/write access. Use it only on the trusted site. It stays in tab memory and goes only to api.github.com. Reload to forget it. Never commit a token. The tab checks progress only after dispatch.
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
