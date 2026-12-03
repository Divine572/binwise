---
title: What is Binwise
description: A backtester and position planner for Meteora DLMM liquidity providers on Solana.
---

Binwise helps you decide how to provide liquidity on a **Meteora DLMM** pool before you put money in. It answers one question:

> How would this setup have done on this pool over the last 7, 14 or 30 days, after impermanent loss and rebalancing costs, and how risky was it?

A *setup* is the four choices every DLMM liquidity provider (LP) makes:

| Choice | What it means |
|---|---|
| **Pool** | Which pair, bin step and base fee. SOL-USDC alone has more than ten pools. |
| **Range** | How far above and below today's price your liquidity reaches, for example ±5%. |
| **Shape** | How your liquidity is spread across that range: Spot (even), Curve (bunched in the middle) or Bid-Ask (heavier at the edges). |
| **Rebalance rule** | When you move the range back around the price: never, after the price has been out of range for a while, or on a timer. |

Binwise replays the pool's real price history minute by minute, through the same bin and fee maths the Meteora program uses, and shows what that setup would have earned and lost.

![The backtest page for SOL-USDC](/screens/backtest-overview.png)

## What you can do

- **[Find a pool](/guide/pools/)**: browse live DLMM pools grouped by pair, and compare every bin step and fee tier of a pair.
- **[Backtest a strategy](/guide/backtest/)**: see profit and loss split into fees, impermanent loss, market move and costs, with drawdown, time in range and a chart of where your liquidity sat.
- **[Compare many strategies at once](/guide/strategy-grid/)**: run 84 setups side by side and see which ones give the best return for the risk.
- **[Check for survivorship bias](/guide/survivorship/)**: test a strategy on pools picked by launch date, including the ones that died.
- **[See how accurate it is](/guide/calibration/)**: replay a real wallet's closed positions and compare the simulated fees with the fees it actually claimed.
- **[Open the position](/guide/open-position/)**: place the setup on Meteora from the same screen, on devnet or mainnet, signed in your own wallet.

## What Binwise is not

- **Not a forecast.** Every number is a replay of the past. A strategy that did well last week can do badly next week.
- **Not financial advice.** Binwise shows its assumptions and its measured error next to the results so you can judge them yourself.
- **Not custodial.** Binwise never holds your funds or keys. Opening a position is one transaction that you review and sign in your own wallet.

## Who it is for

Anyone who provides liquidity on Meteora DLMM pools, or is thinking about it: from someone choosing between two SOL-USDC pools to an LP tuning range and rebalance rules on a memecoin pair.

New here? Start with the **[quick tour](/start/quick-tour/)**.
