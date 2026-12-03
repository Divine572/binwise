---
title: Backtesting a strategy
description: Every control, figure and chart on the Backtest tab.
---

The **Backtest** tab replays one setup on one pool and shows what it would have made, what it would have lost and how bumpy the ride was.

![Backtest page](/screens/backtest-overview.png)

## The pool header

![Pool header](/screens/header.png)

At the top you see:
- the pool name, bin step and base fee
- a **Live** badge, or **Demo snapshot** in demo mode
- the pool's short address, with links to Meteora, GeckoTerminal and Solscan
- the price now, TVL, 24-hour volume and 24-hour LP fees

Below them are the three tabs (**Backtest**, **Strategy grid**, **Survivorship check**) and the **7D / 14D / 30D** window. Changing the window reloads the history; everything else re-runs instantly.

## Loading

The first time a pool and window are opened, Binwise downloads one candle per minute (10,080 for 7 days, 43,200 for 30) and lines them up with Meteora's daily totals. That can take up to about 30 seconds. A checklist shows progress:

![Loading a pool](/screens/backtest-loading.png)

The history is cached, so the next load is instant.

## Controls

All controls are in the left panel. Every change re-runs the replay in your browser, usually in well under a second.

![Strategy controls](/screens/backtest-controls.png)

### Position

| Control | What it does |
|---|---|
| **Deposit** | How much you put in, in USD. Results scale with it, except fixed transaction costs and your share of each bin. |
| **Liquidity shape** | **Spot**: even across the range. **Curve**: concentrated around the entry price, so it earns more while the price stays close and less once it drifts. **Bid-Ask**: weighted toward the edges, so it buys more as the price falls and sells more as it rises. These match Meteora's own shapes. |
| **Range around entry** | How far the range reaches above and below the entry price. Under the slider you see how many bins that is at this pool's bin step, and the price range today. |

If the range is wider than 70 bins, the note under the slider turns yellow: *over 70 bins needs an extended position*. One Meteora position holds at most 70 bins, so a wider range needs more than one position to open.

![Wide range warning](/screens/backtest-wide-range.png)

### Rebalancing

| Control | What it does |
|---|---|
| **Never** | The range stays where it was placed. If the price leaves it, the position stops earning fees until the price comes back. |
| **Out of range** | Recentres the range on the price after it has been outside for **Wait before recentering** minutes. |
| **Every N** | Recentres on a fixed timer, in minutes, whether or not the price moved. |
| **Swap cost** | What each recentre costs to swap back to the right token mix, in basis points of the amount swapped (10 bps = 0.1%). |
| **Tx cost** | A fixed cost per recentre in USD: transaction fees, priority fees and rent churn. |

### Model assumptions

These decide how Binwise fills in what history can't tell it. They are on the backtest because they matter. See [How the replay works](/reference/methodology/).

| Control | What it does |
|---|---|
| **Other LPs' liquidity** | How much liquidity other LPs had in each bin, which decides your share of the fees. **TVL spread**: the pool's TVL spread evenly over ±N bins around the price (default ±50). Fewer bins means more competition near the price and lower fees for you. **My bin share**: you set your share of the active bin directly. |
| **Fee level** | **Calibrated** (default) scales the fee rate each day to match the fees Meteora actually reported for the pool. **Model only** uses Meteora's fee formula alone. |
| **Intra-candle path** | A minute candle only gives open, high, low and close. **By direction** (default) assumes up minutes go open → low → high → close and down minutes go open → high → low → close. You can force either order for every minute. |

## The six key figures

![Key figures](/screens/backtest-kpis.png)

| Figure | Meaning |
|---|---|
| **Net PnL** | What you would have ended with, minus what you put in, in USD and as a percentage of the deposit. Includes fees and costs. |
| **Fees earned** | Your share of swap fees, valued at the end. The APR under it annualises this window: it is not a forecast. |
| **vs HODL** | Net result compared with simply holding the tokens you started with. Positive means providing liquidity beat holding. |
| **Time in range** | The share of minutes the price was inside your range, and so earning. "Longest out" is the longest single stretch outside it. |
| **Max drawdown** | The biggest fall in position value from an earlier high during the window, as a percentage and in USD. |
| **Rebalances** | How many times the range was recentred, and what that cost in total. |

Gains are blue and losses are red throughout the app.

## Position value over time

![Equity chart](/screens/backtest-equity.png)

Three lines over the window:

- **Strategy**: your position's value including fees earned so far.
- **HODL**: what the tokens you started with would be worth if you had just held them.
- **100% quote**: what the deposit would be worth if it had stayed in the quote token (for example USDC).

Hover for exact values at any time. Switch to **Table** to read the same data as rows:

![Equity table](/screens/backtest-equity-table.png)

## Price path vs your liquidity

![Bin heatmap](/screens/backtest-heatmap.png)

Each column is a slice of time and each row is a price bin.

- **Blue** cells are where your liquidity sat. Brighter means more.
- The **white line** is the price.
- **Red** columns are times when the price was outside your range and you earned nothing.
- **Diamonds** mark rebalances.

This chart is the quickest way to see why a strategy did well or badly: whether the price stayed in the blue, and how often the range had to chase it.

## Where the PnL came from

![PnL breakdown](/screens/backtest-pnl.png)

Net PnL always splits exactly into four parts:

| Part | Meaning |
|---|---|
| **Market move** | What holding the starting tokens would have made or lost. You can't avoid this by choosing a strategy, only by choosing the pair. |
| **Impermanent loss** | How much worse the LP position did than holding, before fees and costs. A DLMM position sells the rising token and buys the falling one, so this is usually negative when the price moves. |
| **Fees earned** | Your share of the swap fees. This is what an LP is paid for taking on impermanent loss. |
| **Rebalance costs** | Swap cost plus fixed cost, summed over every recentre. |

Below the bars are three end values: **Final value**, **If held tokens** and **If held quote**.

## Use this setup

![Use this setup](/screens/backtest-setup.png)

The same strategy, placed around today's price:
- the pool
- the shape
- the exact bin range and active bin
- the price range
- the rebalance rule to follow yourself

**Open position** places it on Meteora from here ([Opening a position](/guide/open-position/)). **Meteora ↗** opens the pool on Meteora's site instead.

## Assumptions and data

![Assumptions card](/screens/backtest-assumptions.png)

Every input that shaped these numbers, in one place:
- the data window and number of minutes
- how volume was matched to Meteora
- the fee level and fee parameters
- the other-LP liquidity assumption
- the candle path
- costs per rebalance
- what isn't modelled

Yellow notes flag anything unusual about this pool's data, for example a gap between Coingecko's price and Meteora's live price.

## Sharing a setup

Your settings are kept in the page address and update as you change them (for example `?days=14&shape=curve&range=3&rb=never`). Copy the URL to share the exact backtest, or bookmark it. Opening a strategy from the grid always loads that strategy's settings, even if you had the backtest open with other settings.

## When something goes wrong

If the address isn't a DLMM pool, or the data can't be fetched, the page says why and links back to the pool list:

![Pool error](/screens/backtest-error.png)

See [Empty, loading and error states](/reference/states/) for every message and what to do about it.
