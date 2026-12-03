---
title: Every number explained
description: A glossary of every figure, column and term in Binwise.
---

All money figures are in USD unless a token is named. Gains are shown in blue and losses in red.

## DLMM terms

| Term | Meaning |
|---|---|
| **DLMM** | Dynamic Liquidity Market Maker, Meteora's pool design. Liquidity sits in discrete price **bins** instead of on a smooth curve. |
| **Bin** | A narrow price slot. Inside a bin, swaps trade at a fixed price. |
| **Bin step** | The price gap between neighbouring bins, in basis points. Bin step 10 means each bin is 0.10% above the last. |
| **Active bin** | The bin the current price is in. Only the active bin earns fees from a swap; bins the price passes through each earn while it is in them. |
| **Base fee** | The pool's minimum fee per swap, as a percentage. |
| **Variable fee** | An extra fee that rises when the price moves quickly across many bins, and decays when it calms down. |
| **Protocol share** | The part of each fee that goes to the protocol rather than to LPs. |
| **Shape** | How a position spreads its liquidity across its bins: **Spot** (even), **Curve** (more in the middle), **Bid-Ask** (more at the edges). |
| **Range** | The bins a position covers, set as a percentage above and below the entry price. |
| **In range / out of range** | Whether the price is inside the position's bins. Out of range, a position earns nothing and holds only one of the two tokens. |
| **Rebalance / recentre** | Withdrawing and re-adding the position around the current price, which costs a swap and a transaction. |
| **Episode** | In calibration: one deposit up to the withdrawal that emptied the position. |

## Backtest figures

| Figure | How it is worked out |
|---|---|
| **Net PnL** | Final value (position plus fees) minus the deposit. As a percentage: divided by the deposit. |
| **Fees earned** | Your share of each swap's LP fee in every bin you held, valued in USD at the end. |
| **Fee APR** | Fees ÷ deposit × (365 ÷ days in the window). An annualised past rate, not a forecast. |
| **vs HODL** | Final value minus the value of the starting tokens if simply held. |
| **Time in range** | Minutes with the price inside your bins ÷ all minutes. |
| **Longest out** | The longest unbroken stretch out of range. |
| **Max drawdown** | The largest fall in position value from any earlier high, in % and USD. |
| **Rebalances** | Number of recentres; the cost is swap cost × amount swapped + fixed cost, summed. |
| **Market move** | Value of the starting tokens at the end minus at the start. |
| **Impermanent loss** | Position value before fees and costs minus the held-tokens value. |
| **Rebalance costs** | Total swap and fixed costs. |
| **Net PnL identity** | Net = market move + impermanent loss + fees − rebalance costs, exactly. |
| **Final value / If held tokens / If held quote** | The three end values: the strategy, holding the starting tokens, and holding everything in the quote token. |

## Pool list figures

| Figure | Meaning |
|---|---|
| **TVL** | Total value locked: the USD value of all liquidity in the pool, from Meteora. |
| **Volume 24h** | Swap volume over the last 24 hours. |
| **LP fees 24h** | Fees paid to LPs over the last 24 hours. |
| **Fees / TVL** | LP fees 24h ÷ TVL: a rough daily yield on the pool's liquidity. |
| **Share of pair volume** | This pool's 24-hour volume ÷ the pair's total across listed pools. |

## Strategy grid terms

| Term | Meaning |
|---|---|
| **Frontier (Pareto)** | Strategies that no other strategy beats on both return and drawdown. Filled dots on the chart. |
| **HODL line** | The return from holding the starting tokens over the same window. |

## Survivorship terms

| Term | Meaning |
|---|---|
| **Cohort** | The pools created in the chosen window and quoted in the same token, chosen before looking at what happened to them. |
| **Alive** | TVL of at least $10,000 and 24-hour volume of at least $1,000 today. |
| **Died** | Every other pool in the cohort. |
| **Launch week** | The 7 days starting one hour after the pool was created. |

## Calibration figures

| Figure | Meaning |
|---|---|
| **Error** | (simulated − actual) ÷ actual, for one episode. Negative means the model understated fees. |
| **Median \|error\|** | The middle value of the errors' sizes, ignoring sign. |
| **Bias** | The middle value of the signed errors. |
| **Within ±25% / ±50%** | Share of episodes whose error was that small. |
| **Implied liquidity spread** | The "Other LPs' liquidity" spread (in bins) at which the median error would be zero. |
