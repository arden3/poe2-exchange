# Orb Ledger

[Open the public dashboard](https://arden3.github.io/poe2-exchange/) for Path of Exile 2, Conquerors of Wraeclast softcore.

## Manual updates

The three update buttons request the last 24 hours, 72 hours, or every completed hour since the first softcore trades on 11 December 2026 at 21:00 UTC. The importer reuses completed hours. Viewing the page, changing filters and selecting history tabs never trigger an import.

* A repository maintainer can use [Run workflow](https://github.com/arden3/poe2-exchange/actions/workflows/update.yml) on main without entering a token on Pages. Reload after it succeeds.
* For direct dispatch from the dashboard, Owner access accepts a short-lived fine-grained GitHub token limited to this repository with Actions read/write access. Use it only on the trusted site. It stays in tab memory and goes only to api.github.com. Reload to forget it. Never commit a token. The tab checks progress only after dispatch.
* The workflow runs tests, imports missing digests, commits the compressed snapshot to main and deploys site/ to Pages. No cron or push triggers. A full backfill may take several minutes. If an hour is not published yet, retry later.

## Interpretation

Read Methodology on the dashboard. The shortlist models hypothetical **order totals** in the same currency. It does not observe executable spreads or fills. Compare both sides in game. The in-game gold quote takes precedence over the estimate. The saved settings are browser-local and the gold limit applies to a single cycle. Rankings are alternatives, not a combined portfolio.

The importer keeps both direct Chaos and Divine markets. Only named entries with gold costs in site/catalog.mjs are ranked. To extend the list, match the metadata basename and per-unit gold price on [PoE2DB](https://poe2db.tw/us/) and check the in-game price. Icons are decorative. Historical data comes from the [GGG public exchange endpoint](https://www.pathofexile.com/developer/docs/reference#currencyexchange). The database stores [base index, item basename, currency volume, item volume, low and high ratios in currency per item, low and high item stock, low and high currency stock] by UTC hour. A base index of 0 means Chaos and 1 means Divine.

## Local use

Use Node 20+ and curl. Run `node --test`, optionally `node update.mjs 24` (or 72 or max), then serve site/ with a static HTTP server. The public site's owner controls target the original repository. Forks should change the repository reference in site/app.mjs, update the importer contact and configure Pages for GitHub Actions.

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.
