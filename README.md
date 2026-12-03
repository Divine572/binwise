# Binwise

A backtester and position planner for **Meteora DLMM** liquidity providers on Solana.

Binwise replays a pool's real history minute by minute and bin by bin, using Meteora's own price and fee maths. It compares LP strategies (range width, liquidity shape, rebalance rule) on fees, impermanent loss, costs and drawdown. It then checks itself in two ways:

- against **real wallets**: it re-simulates their closed DLMM positions and reports how far the simulated fees were from the fees those positions actually claimed;
- against **survivorship bias**: it replays a strategy across pools chosen by launch date, dead pools included.

When a setup looks right, you can open it as a real position from the same screen, on devnet or mainnet.

> Built for the Coingecko x Superteam "Long Tail" hackathon (Trading & Financial Markets track), 1 to 15 Dec 2026. All code in this repo was written from 1 Dec 2026.

![Strategy backtest](docs/screenshots/backtest.png)

## Features

| | What it does | Where |
|---|---|---|
| **Pool picker** | Live Meteora DLMM pools grouped by pair. Expand a pair to see every bin step and base-fee tier. Search by token, pair or address. | `/` |
| **Strategy backtest** | Net PnL split into fees, IL and market move, and costs. Also shows time in range, max drawdown, an equity curve against HODL and 100% quote, and a time × bin heatmap of the price path against your liquidity. Every assumption is a control. | `/pool/<address>` |
| **Strategy grid** | Range × shape × rebalance rule (84 combinations by default), each a full replay in a Web Worker. Plotted as return against max drawdown with the Pareto frontier. One click opens any row in the backtest. | `/pool/<address>/grid` |
| **Survivorship check** | Lists the Meteora pools quoted in the same token and created in a window, alive or dead. It replays each one's launch week with your strategy, then compares survivors with the whole cohort. | `/pool/<address>/cohort` |
| **Calibration report** | Paste any wallet. Its closed DLMM positions are replayed with the exact bins, minutes and deposits. The report shows simulated against claimed fees, error distribution, bias and the liquidity spread that would remove it. | `/calibrate` |
| **Open position** | Builds `initializePositionAndAddLiquidityByStrategy` with `@meteora-ag/dlmm` for the chosen setup, centred on today's price. You sign it in a Wallet Standard wallet (Phantom, Solflare, Backpack…). Works on devnet and mainnet. | "Open position" on the backtest |
| **Methodology** | Formulas, saved accuracy results, every assumption and its default, and what isn't modelled. | `/methodology` |

<table>
<tr>
<td><img src="docs/screenshots/grid.png" alt="Strategy grid with Pareto frontier" /></td>
<td><img src="docs/screenshots/calibration.png" alt="Calibration report against a real wallet" /></td>
</tr>
<tr>
<td><img src="docs/screenshots/survivorship.png" alt="Survivorship check across a launch cohort" /></td>
<td><img src="docs/screenshots/pools.png" alt="Pool picker grouped by pair" /></td>
</tr>
</table>

## Run it

Requirements: Node 20+ and pnpm 10.

```bash
pnpm install
cp .env.example .env      # add COINGECKO_API_KEY for live data (optional, see below)
pnpm dev                  # app on http://localhost:3000, user guide on http://localhost:4321
pnpm test                 # engine and data test suites
pnpm typecheck
```

**Without an API key** the app runs in demo mode on the committed fixture snapshot (`packages/data/fixtures`). That covers two pools, SOL-USDC (bin step 4) and STONK-SOL, with 7 days of minute candles and Meteora daily volumes captured on 3 Dec 2026. The pool list, backtest, strategy grid, methodology page and saved calibration results all work offline. The live calibration report and the survivorship check need a key, because they fetch history for pools that aren't in the snapshot.

**With a Coingecko Pro key** (Analyst plan or above) every Meteora DLMM pool is available, with 7, 14 or 30 days of minute history. Responses are cached on disk in `.cache/`. Closed history pages never change, so the second load of a pool is instant.

### Environment

| Variable | Needed for |
|---|---|
| `COINGECKO_API_KEY` | Live data. Server-side only; it is sent as a header and never appears in URLs, cache keys, logs or the browser. |
| `SOLANA_RPC_URL_MAINNET`, `SOLANA_RPC_URL_DEVNET` | Optional upstreams for the `/api/rpc` relay. The public endpoints are the default. |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | Optional: the browser calls this RPC directly instead of the relay. |
| `NEXT_PUBLIC_DEVNET_POOL` | Optional devnet pool for the open-position flow (default: SOL/USDC, bin step 10). |
| `NEXT_PUBLIC_SOLANA_NETWORK` | Optional starting network (`mainnet-beta` by default; users can switch in the app). |

### Scripts

| Command | What it does |
|---|---|
| `pnpm backtest <pool> [days]` | Runs a backtest from the command line. |
| `pnpm calibrate <wallet…> [--days 14]` | Calibration report for one or more wallets. Saved to `apps/web/data/calibration/`, which the methodology page reads. |
| `pnpm pool-fee-check [days] [count]` | Compares the model's fee rate with Meteora's reported daily fees on busy pools. Saved to `apps/web/data/pool-fee-check.json`. |
| `pnpm find-lp-wallets` | Finds public wallets that recently added or removed DLMM liquidity, for calibration. |
| `pnpm open-test [--mainnet] [pool]` | End-to-end check of the open-position builder, as described below. |
| `pnpm snapshot-fixtures` | Rebuilds the offline fixture snapshot. |
| `pnpm devnet-pools` | Finds devnet DLMM pools of wrapped SOL against Circle's devnet USDC. |

## User guide

A full user guide lives in [`apps/docs`](apps/docs), built with [Starlight](https://starlight.astro.build) (Astro's open-source docs framework). It covers every page, control, figure and chart, plus every empty, loading and error state, with screenshots. `pnpm dev` serves it at http://localhost:4321, `pnpm docs` runs it on its own, and the app's **Docs** link points to it (`NEXT_DOCS_URL`).

## Deploy to Vercel

The app and the docs deploy as two Vercel projects from this one repository.

1. **App.** Import the repo on Vercel and set **Root Directory** to `apps/web`; Vercel detects Next.js and the pnpm workspace. Add these environment variables:
   - `COINGECKO_API_KEY`: leave it out to deploy the offline demo.
   - `ENABLE_EXPERIMENTAL_COREPACK=1`: makes Vercel use the pnpm version pinned in `package.json`.
   - Optional: `SOLANA_RPC_URL_MAINNET` (recommended, since public mainnet RPC is rate-limited).
2. **Docs.** Import the same repo again as a second project with **Root Directory** `apps/docs`; Vercel detects Astro. Set `PUBLIC_APP_URL` to the app's URL, plus `ENABLE_EXPERIMENTAL_COREPACK=1`. The docs' own address is taken from Vercel automatically (set `DOCS_SITE` only when hosting elsewhere).
3. **Link them.** In the app project, set `NEXT_DOCS_URL` to the docs URL and redeploy (it is read at build time).

On Vercel the data cache lives in `/tmp` (the rest of the filesystem is read-only), and the fixture snapshot and saved calibration runs are bundled with the functions. The slow routes (backtest, calibration, survivorship) allow up to 300 seconds; a cold instance re-downloads history, so first loads there take longer than locally.

## How Coingecko API is used

All market history comes from Coingecko's onchain (GeckoTerminal) endpoints on the Pro API. The client is in `packages/data/src/coingecko.ts`. It has a sliding-window rate limiter, exponential backoff on 429/5xx, 12 OHLCV pages fetched in parallel, and an on-disk cache.

| Endpoint | Used for |
|---|---|
| `GET /onchain/networks/solana/pools/{address}/ohlcv/minute` | **The backtest input.** One-minute OHLCV for the pool in token terms (price of base in quote, volume in quote units), paged 1,000 minutes at a time with `before_timestamp` and `include_empty_intervals`. A 30-day backtest is 43,200 candles. |
| `GET /onchain/networks/solana/pools/{address}/ohlcv/hour?currency=usd` | Hourly USD prices, to value positions and fees in dollars. |
| `GET /onchain/networks/solana/pools/{address}` | Base and quote orientation and creation time. Each run checks the minute series against Meteora's live price, so a flipped or mis-scaled series is rejected rather than simulated. |
| `GET /onchain/pools/megafilter?networks=solana&dexes=meteora` | **The survivorship check.** Lists Meteora pools by quote token and creation window (`quote_token_addresses`, `pool_created_hour_min/max`), *including pools that have since died*. That is what makes a launch cohort possible. |
| `GET /onchain/networks/solana/tokens/multi/{mints}` | Token logos for the pool list and headers (30 mints per call, cached for a day). |

Coingecko's minute volume is also rescaled per UTC day to Meteora's reported pool volume, so fee totals match the venue. The methodology page shows the size of that correction.

## How Solana is used

- **Meteora DLMM on-chain maths.** The engine (`packages/engine`) re-implements the DLMM program's bin pricing, base and variable fees, volatility accumulator (filter, decay and reduction) and the SDK's spot, curve and bid-ask liquidity shapes. Its tests check values against `@meteora-ag/dlmm` 1.9.14. Variable-fee presets were read from 300 live `LbPair` accounts on mainnet.
- **Real positions for calibration.** Meteora's public DLMM API (built from on-chain events) gives a wallet's closed positions and each position's add, remove and claim history. Binwise rebuilds every "episode" (one deposit through the withdrawal that emptied it) and replays it.
- **Opening a position.** `apps/web/lib/open-position.ts` loads the pool with `DLMM.create`, places the range around the live active bin and builds `initializePositionAndAddLiquidityByStrategy` with a fresh position keypair and slippage. The user signs through the Wallet Standard (`@solana/wallet-adapter-react`). Confirmation is polled over HTTP, and the dialog links the transaction on Solscan and the position on Meteora. Ranges over 70 bins are flagged because they need more than one position.
- **RPC relay.** Public mainnet RPC rejects many browser requests (403). `/api/rpc` forwards only the read and send methods the flow needs (an explicit allowlist with no scans) to the configured upstream.
- **Verified.** `pnpm open-test` runs the same builder against live pools. On devnet it does a real open, read-back and close if `.cache/devnet-test-keypair.json` holds at least 0.1 SOL. Otherwise, and always on mainnet, the transaction is executed by `simulateTransaction` as a funded address with signature checks off. That runs the real Meteora program against live pool state: InitializePosition and AddLiquidityByStrategy2 both succeed. Real devnet run on 3 Dec 2026: [open](https://solscan.io/tx/465KxLsa1G49vPfzZh4MR426Q5qs43maaMxKKonzikp2RPLfZGgXPC2jEQtYkvmPP5Kx2Xr9dgMvmfiFzNntCYq4?cluster=devnet) of 0.05 SOL over bins −1969..−1949 (read back from chain with the planned range), then [withdraw and close](https://solscan.io/tx/eWPYY192T56NBtUv8tws1wz51LycqF9U36pbXTpNta9q2keDuJovSvRXZuiEy1yYgGadcQbJ4NCMYUdZprKduGp?cluster=devnet).

## Methodology and approximations

The full write-up, with live numbers from the saved runs, is at `/methodology`. In short:

```
price(bin)      = (1 + binStep / 10_000) ^ binId × 10^(decimalsX − decimalsY)
base fee rate   = baseFactor × binStep × 10 × 10^powerFactor / 1e9
variable fee    = ceil(variableFeeControl × (volatilityAccumulator × binStep)² / 1e11) / 1e9
your fee in bin = fee × (1 − protocol share) × yours / (yours + other LPs')
```

Each minute candle becomes a path through bins: an up candle goes open → low → high → close, a down candle open → high → low → close (switchable). Every bin crossed is visited in order and the candle's volume is shared by distance travelled. Rebalance rules ("recentre after N minutes out of range" or "every N minutes") pay a swap cost in bps plus a fixed transaction cost.

**How accurate is it?** Results from the saved runs (Dec 2026):

- **Fee rate:** with no calibration the model's fee rate is within 5% of Meteora's reported fees on 4 of 9 busy pools, and within 17% at the median. By default the backtest rescales it to Meteora's daily figure.
- **Fee share:** this is the larger error. Against 72 closed episodes from 6 public wallets, the median miss is −67%. Its direction depends on bin step: about −68% on bin steps up to 20 and an overstatement on wide-step memecoin pools. The cause is the "other LPs' liquidity" assumption, which spreads the pool's TVL evenly over ±50 bins, a very different price width from pool to pool.

The calibration report and methodology page show this per wallet and per bin step, and the backtest exposes the assumption as a slider.

**Not modelled:** fee compounding (Meteora accrues fees until claimed), the entry swap, farm rewards, MEV, slippage beyond the swap-cost setting, intra-minute trade clustering, and changes in other LPs' liquidity during a run. Variable-fee parameters come from presets by bin step, because Meteora's REST API doesn't expose them; each result says which preset it used.

## Repo layout

```
packages/
  engine/   pure, deterministic TypeScript simulation engine: bins, fees, shapes, rebalancing, grid, calibration stats (vitest)
  data/     Coingecko and Meteora clients, backtest input builder, calibration episodes, survivorship cohort (vitest)
apps/
  web/      Next.js 16 app (App Router, Turbopack). Grid replays run in a Web Worker; calibration and cohort runs stream NDJSON
scripts/    CLI tools listed above
```

## Data attribution

On-chain market data is provided by [GeckoTerminal](https://www.geckoterminal.com) via the [Coingecko API](https://www.coingecko.com/en/api). Pool parameters, daily volumes and position history come from [Meteora](https://meteora.ag)'s public DLMM API. Token logos are from Coingecko.

Backtests are simulations of past data, not financial advice.

## License

[Apache 2.0](LICENSE)
