---
title: Quick tour
description: Five minutes from the pool list to an open position.
---

This walk-through takes you from the pool list to a position on chain. Each step links to the full guide.

## 1. Pick a pool

The home page lists live Meteora DLMM pools grouped by pair, sorted by 24-hour volume. The top pair opens automatically, so you can see all its bin steps and fee tiers. Click **Backtest** on any tier.

![Pool list with SOL-USDC expanded](/screens/pools-list.png)

You can also type a token, a pair or a pool address in the search box. → [Finding a pool](/guide/pools/)

## 2. Read the backtest

The pool page opens on the **Backtest** tab with a default setup: $10,000, Spot shape, ±5% range, recentred after 30 minutes out of range. The first load of a pool takes up to about 30 seconds while minute history downloads; after that it is instant.

Read the six numbers at the top first:

![Key figures of a backtest](/screens/backtest-kpis.png)

**Net PnL** is the bottom line. **vs HODL** tells you whether providing liquidity beat simply holding the two tokens. → [Every number explained](/reference/data-points/)

## 3. Change the setup

Every control on the left re-runs the replay in your browser in well under a second. Try a wider range, a different shape or **Never** rebalancing, and watch Net PnL and Max drawdown move.

→ [Backtesting a strategy](/guide/backtest/)

## 4. Let Binwise search for you

Open the **Strategy grid** tab. It replays 84 combinations of shape, range and rebalance rule and plots each one by return and risk. Click any dot or row to see its charts, then **Open in backtest** to fine-tune it.

![Strategy grid](/screens/grid-frontier.png)

→ [Strategy grid](/guide/strategy-grid/)

## 5. Check whether to trust it

- **Survivorship check** (third tab): would this strategy have worked on pools launched a few weeks ago, including the ones that died? → [Survivorship check](/guide/survivorship/)
- **Calibration** (top navigation): how far were the simulated fees from what real wallets actually earned? → [Calibration report](/guide/calibration/)

## 6. Open the position

Back on the backtest, the **Use this setup** card shows the exact bins and prices centred on today's price. Click **Open position**, connect your wallet, check the amounts and sign. Use **Devnet** first if you want to try it with test tokens.

![Open position dialog](/screens/open-mainnet.png)

→ [Opening a position](/guide/open-position/)
