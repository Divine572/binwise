---
title: FAQ and troubleshooting
description: Common questions and fixes.
---

## Results

**Why don't the grid and the backtest show the same numbers?**
They should match exactly when you use **Open in backtest** or a row's **Open** button: the same window, costs, liquidity assumption and fee level are carried over. If you switch tabs with the tab bar instead, the backtest keeps its own settings. If you still see a difference after a reload, check that the window (7D/14D/30D) matches.

**Why is the fee APR so high?**
It annualises a short window. Thousands of percent on a memecoin pool usually means one busy week, multiplied by 52. Read **Net PnL** and **vs HODL** first.

**Why did a strategy with lots of fees still lose money?**
Fees pay you for impermanent loss. If the price moved a lot, impermanent loss and the market move can outweigh the fees. Check **Where the PnL came from**.

**Why does a wider range earn fewer fees?**
Your deposit is spread over more bins, so less of it sits in the active bin where fees are earned. In exchange it stays in range longer and needs fewer rebalances.

**Can I trust the fee figures?**
Within the error the [calibration report](/guide/calibration/) measures. For a pool type you care about, run a report on a wallet that used similar pools, and use its *implied liquidity spread* on the backtest.

**Is a backtest a prediction?**
No. It is what would have happened over a past window, under stated assumptions.

## Data

**The first load is slow.**
A 30-day window is 43,200 minute candles. The first load can take up to about 30 seconds. After that it's cached.

**A new pool won't load.**
Coingecko needs a little time to index a new pool's minute history. Try again later, or use a shorter window.

**Why are only two pools listed?**
The server has no Coingecko key, so Binwise is in [demo mode](/start/running/).

## Wallet

**My wallet isn't listed.**
Binwise shows wallets that support the Wallet Standard. Make sure the extension is installed and unlocked, then reload.

**Does Binwise rebalance for me?**
No. It opens the position; recentring is up to you on Meteora when your rule says so.

**How do I close a position?**
On Meteora: the success screen links to it. Closing also returns the rent deposit of about 0.06 SOL.

**Devnet says I have no USDC.**
Get devnet USDC at [faucet.circle.com](https://faucet.circle.com), or deposit SOL only. Make sure your wallet is on devnet too.
