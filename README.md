# Orb Ledger

[Open the public dashboard](https://arden3.github.io/poe2-exchange/) for Path of Exile 2, Conquerors of Wraeclast softcore.

## Manual updates

The three update buttons request the last 24 hours, 72 hours, or every completed hour since the first softcore digest on 11 December 2026 at 21:00 UTC. The importer reuses completed hours. Viewing the page, changing filters and selecting history tabs never trigger an import.

* A repository maintainer can use [Run workflow](https://github.com/arden3/poe2-exchange/actions/workflows/update.yml) on main without entering a token on Pages. Reload after it succeeds.
* For direct dispatch from the dashboard, Owner access accepts a short-lived fine-grained GitHub token limited to this repository with Actions read/write access. Use it only on the trusted site. It stays in tab memory and goes only to api.github.com. Reload to forget it. Never commit a token. The tab checks progress only after dispatch.
* The workflow runs tests, imports missing digests, commits the compressed snapshot to main and deploys site/ to Pages. No cron or push triggers. A full backfill may take several minutes. If an hour is not published yet, retry later.

## Interpretation

Read Methodology on the dashboard. The shortlist models hypothetical **order totals** in the same currency. It does not observe executable spreads or fills. Compare both sides in game. The in-game gold quote takes precedence over the estimate. The saved settings are browser-local and the gold limit applies to a single cycle. Rankings are alternatives, not a combined portfolio.

## Catalogue and prices

Select **Catalogue** to search by name or filter by category. All items includes inactive entries. Traded anywhere includes every item with completed trades in the selected window. Direct market requires a pair with the selected trading currency. Eligible flips shows all qualifying results in rank order. Select an item to inspect its other markets. Changing that selection also changes the trading currency in the sidebar.

Chaos, Divine and Exalted are first in the list. Other settlement items use “u” for units. Set the balance for each item separately. The shortlist category control limits the top ten to one category without hiding other items in the catalogue.

The importer keeps every pair with positive reported volume for both items from the [GGG public exchange endpoint](https://www.pathofexile.com/developer/docs/reference#currencyexchange). No conversion through another currency is used. Daily gzip files contain rows of two item indices into the manifest's path list, their volumes, the low and high ratios in first-item units per second item, second-item stock bounds and first-item stock bounds. The dashboard inverts prices and exchanges volumes and stock when reading a pair in reverse. If a ratio is missing, the recorded range collapses to the volume ratio.

Gold and display names are a reference snapshot. To refresh them, save [PoE2DB's Currency Exchange list](https://poe2db.tw/us/Currency_Exchange) as cache/fees.html and [RePoE's PoE 2 base items](https://repoe-fork.github.io/poe2/base_items.json) as cache/items.json. Run `node build-catalog.mjs`, review the generated site/reference.mjs and run tests. Item metadata paths with the same exchange name are treated as aliases. Categories and icons are for navigation. A new GGG item without a mapping is shown using its ID but cannot enter the ranking until its fee is known.

## Local use

Use Node 20+ and curl. Run `node --test`, optionally `node update.mjs 24` (or 72 or max), then serve site/ with a static HTTP server. The public site's owner controls target the original repository. Forks should change the repository reference in site/app.mjs, update the importer contact and configure Pages for GitHub Actions.

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
