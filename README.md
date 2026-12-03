# Binwise

A backtester and position planner for **Meteora DLMM** liquidity providers on Solana.

Binwise replays real pool history bin by bin and compares LP strategies (range width, liquidity shape, rebalance rule) on fees, impermanent loss and risk. It then checks itself against real wallets: it re-simulates their actual closed DLMM positions and reports how far the simulated fees were from the fees those positions actually earned.

> Built for the Coingecko x Superteam "Long Tail" hackathon (Trading & Financial Markets track), 1 to 15 Dec 2026. All code in this repo was written from 1 Dec 2026.

**Status: work in progress.** The simulation engine is done and tested. The data clients, web app, calibration report and open-position flow are being built. This README will grow as they ship.

## What it answers

> "How would this setup have done on this pool over the last N days, after IL and rebalancing costs, and how risky was it?"

- **Strategy backtest**: PnL split into fees, impermanent loss / price effect and rebalance costs, with time in range, max drawdown, an equity curve and a bin-occupancy heatmap.
- **Strategy grid**: range x shape x rebalance rule, ranked by net PnL with drawdown next to it and a Pareto view.
- **Calibration report**: load a wallet's real historical Meteora DLMM positions, re-simulate each one, and show the error distribution of simulated vs actual fees.
- **Open position**: build the add-liquidity transaction for the chosen setup with `@meteora-ag/dlmm` and sign it in your wallet (devnet and mainnet).
- **Survivorship-free mode**: test a strategy across "pools like this", including pools that have since died.

Every cost assumption (rebalance bps, fixed tx cost, liquidity share) is shown next to every result.

## Repo layout

```
packages/
  engine/   pure, deterministic TypeScript simulation engine + vitest tests (no network)
  data/     Coingecko and Meteora API clients (rate limits, retry, on-disk cache)      [in progress]
apps/
  web/      Next.js app: pool picker, backtest, grid, calibration, methodology          [in progress]
```

## Setup

Requirements: Node 20+ and pnpm.

```bash
pnpm install
pnpm test          # runs the engine test suite
```

Copy `.env.example` to `.env` and fill in `COINGECKO_API_KEY` for live data. A cached fixture dataset will let you run a backtest without a key.

## Simulation model (summary)

The engine follows the Meteora DLMM program as implemented in `@meteora-ag/dlmm` (v1.9.14). The fee and price tests check the engine against values produced by the SDK itself.

- **Bin price**: `(1 + binStep / 10_000) ^ binId` per lamport, times `10^(decimalsX - decimalsY)` per token. Price is token Y per token X.
- **Fees**: base fee `baseFactor x binStep x 10 x 10^powerFactor` plus the variable fee `ceil(variableFeeControl x (volatilityAccumulator x binStep)^2 / 1e11)`, capped at 10%. Both are in 1e9 units. The volatility accumulator uses the SDK's filter-period, decay-period and reduction-factor logic.
- **Shapes**: spot, curve and bid-ask follow the SDK's on-chain strategy deposits. Each bin's quote value is linear in its distance from the active bin: flat for spot, falling to the edges for curve, rising to the edges for bid-ask.
- **Composition**: bins below the active bin hold Y, bins above hold X, and the active bin is split by where the price sits inside it.
- **Fee share**: your liquidity in a bin divided by the total liquidity in that bin.

### Known approximations

These are the reason the calibration report exists:

1. **Intra-candle path.** Only the open, high, low and close of each candle are known. By default an up candle is assumed to go O→L→H→C and a down candle O→H→L→C. This can be changed.
2. **Volume per bin.** A candle's volume is spread evenly over the bin steps it traversed.
3. **Other LPs' liquidity.** Pool liquidity per bin is not available historically. It is an explicit assumption: either TVL spread over N bins around the price, or your share of the active bin.
4. **Variable-fee parameters.** These are not exposed by Meteora's REST API. Defaults are used unless a pool's own parameters are known, and results say so.
5. **Fees are not compounded.** They accrue as claimable tokens. The entry deposit is assumed to already be in the right token mix (no entry swap cost).

## How Coingecko API is used

_Being written as the data client lands._ Planned: pool details, minute OHLCV history (the backtest input), token top pools and search (pool picker), onchain megafilter (survivorship-free pool sets), and pool trades (calibration sanity checks).

## How Solana is used

_Being written._ Planned: Solana DEX onchain data for Meteora DLMM pools, wallet connection, the wallet's real DLMM positions for calibration, and opening a DLMM position via a signed transaction.

## Data attribution

On-chain market data is provided by [GeckoTerminal](https://www.geckoterminal.com) / [Coingecko API](https://www.coingecko.com/en/api). Pool parameters and position history come from Meteora's public DLMM API.
