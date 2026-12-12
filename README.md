[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/original0211/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/original0211/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar — pre-token protocols ranked by implied value

A radar for the token-radar-01 bounty: it reads a sealed DefiLlama snapshot
(758 protocols, 40 on the watchlist, as of 2026-11-14) and ranks every
pre-token protocol it can rank by an implied value the model states. The
board records no token for any ranked protocol.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node 22.18+ runs the TypeScript directly, standard library only, no network.
`main.ts` writes `out/board.json`, `out/data.js`, copies `dashboard/` and
`screenshots/` into `out/`, and writes `out/dossier.json` with the vendored
`vendor/makefun-board.ts` library (byte-identical to the kit's copy). Run it
twice and the output is byte-identical.

## The model (radar-2)

```
implied = round( 80 x TVL^0.7 x exp(2.0 x (pct_growth - 0.5))
                          x exp(1.2 x (pct_age - 0.5)) x density )
```

- `pct_growth`: the protocol's seven-day change percentile inside the
  rankable set (sorted index / (n - 1)); a missing change counts as 0.0.
- `pct_age`: its age percentile; age is days since first listing, and a
  missing listing date counts as 365 days.
- `density`: the category median mcap/TVL over that category's issued
  protocols (market cap above $0). A category with fewer than 2 issued
  protocols falls back to 0.205, a constant written in the code, and
  density is clamped to 0.1–3.0.

Rankable means the protocol records no token (no CoinGecko id and no
symbol) and survives four exclusions: 342 pre-token protocols, minus 128
in exchange / bridge / liquid-staking categories, minus 5 wrapped or
staked names, minus 11 version-marked names, minus 0 exchange-prefixed
names = **198 rows**, watchlist 40/40 included.

Calibration on the snapshot: top 10 order and values match the design
recalculation within 1.2%; top-20 implied/TVL runs 0.035–2.781, inside the
issued-protocol P10–P90 band 0.013–2.975; Kendall tau against a pure-TVL
ranking is 0.461. Sensitivity (top 20): growth +50% turns over 3 rows and
shifts 25 ranks; growth −50% turns over 2 and shifts 49; age +50% turns
over 3 and shifts 24; age −50% turns over 4 and shifts 29; ablating both
factors turns over 8 rows. Each factor moves the board.

## Farm plans

Every row carries five to seven steps built from the protocol's own
record: a wallet setup, a qualification action chosen from a table keyed
by the protocol's exact category (all 33 categories in the pool have
their own entry), a weekly repeat, a hold, a points-page check and a
risk note, with a family monitoring step added on longer plans. The
capital is a smooth log-linear function of the row's own TVL — $40 + $100
× ln(TVL / $5M), rounded to the dollar, $40 floor, $600 cap — so
neighbouring rows rarely share an amount (154 distinct amounts over 198
rows, largest shared group 4; the old flat tiers had 5, one shared by
118 rows). The hold decays continuously
in the row's own age — 20 + 44 × exp(−age/420) days, clamped to 21–70 —
never a three-band constant. The plan's shape, step order and phrasing
follow the category's family (vault, lending, trading, staking, BTC,
asset) and a deterministic hash of the row's slug. Gas figures are
estimates by chain (Ethereum $5–15, Arbitrum / Optimism / Base $0.5–2,
Solana $0.01, Binance $0.05–0.5, Hyperliquid L1 $0.01, Monad $0.01,
Bitcoin $1–5); chains outside that table use one fixed "estimate at the
chain's current rate" line, never an invented number.

## The dashboard

One static page (`dashboard/index.html`, `app.css`, `app.js`, 48 KB in
total): sortable by implied value, TVL, 7-day change and age; filterable
by category, chain and watchlist; a detail view per protocol with the
model's factor breakdown (the page recomputes the row and checks it
against `board.json`) and the full farm plan; the model panel states the
formula, the exclusions and the null handling in full. `data.js` sits in
the output root, not inside `dashboard/`. No network anywhere.

## Disclaimer

Implied value is this radar's estimate of what a token could be worth,
not a prediction that a token will launch, and not financial advice.
