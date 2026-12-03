---
title: Strategy grid
description: Replay dozens of setups at once and pick the best return for the risk.
---

The **Strategy grid** tab answers "which setup should I use on this pool?" Instead of trying settings one at a time, it replays every combination you pick and plots them all.

![Strategy grid](/screens/grid-overview.png)

## Choosing what to compare

![Grid controls](/screens/grid-controls.png)

Click the chips to switch options on or off. Every combination of the options you pick is replayed.

| Group | Options | Default |
|---|---|---|
| **Shapes** | Spot, Curve, Bid-Ask | all three |
| **Range around entry** | ±1% to ±30% | 1, 2, 5, 8, 12, 20, 30% |
| **Rebalance rules** | Never; recentre 10 minutes, 1 hour or 4 hours out of range; every 6 or 24 hours | Never, 10 min, 1 h, every 24 h |

The defaults give 3 × 7 × 4 = **84 strategies**. Below the chips you set the deposit, swap cost, transaction cost, other LPs' liquidity and fee level. They work as on the [backtest](/guide/backtest/#controls) and apply to every strategy.

Press **Run N strategies**. The grid runs once on its own when the page opens. If you change settings afterwards, the note under the button says *Settings changed since the last run*.

Every strategy is a full minute-by-minute replay. They run in a background thread in your browser, so the page stays responsive. 84 replays over 7 days take a few seconds. A progress bar shows how far along it is:

![Grid running](/screens/grid-running.png)

## The finding

The headline names the strategy that returned the most, with its net result and max drawdown. Four figures sit under it:

| Figure | Meaning |
|---|---|
| **Made money** | How many strategies ended with a positive Net PnL. |
| **Beat holding the tokens** | How many did better than just holding the starting tokens. |
| **HODL over the window** | What holding would have returned, for reference. |
| **On the frontier** | How many strategies are on the efficient frontier (see below). |

## Return against risk

![Frontier chart](/screens/grid-frontier.png)

Each dot is one strategy:
- **up** means more net return
- **right** means a deeper max drawdown, the worst fall along the way
- the dashed orange line is **HODL**

**Filled dots are on the frontier.** For a frontier strategy, no other strategy has both more return and less drawdown. If you care about both, pick from the filled dots. A hollow dot always has a filled dot that beats it on both counts.

Hover a dot for its details:

![Frontier hover](/screens/grid-frontier-hover.png)

## Looking at one strategy

Click any dot, or any row of the table below, to select it. The bar under the chart shows its key figures:

![Selected strategy](/screens/grid-selected.png)

Under the bar you get that strategy's [position value chart](/guide/backtest/#position-value-over-time), [price path vs liquidity](/guide/backtest/#price-path-vs-your-liquidity) and [PnL breakdown](/guide/backtest/#where-the-pnl-came-from). Click another strategy and they update.

**Open in backtest** takes the strategy to the Backtest tab, keeping the same window (7, 14 or 30 days), costs, liquidity assumption and fee level. The numbers there match the grid exactly, and you can fine-tune from there.

## All strategies

![Grid table](/screens/grid-table.png)

Every strategy as a row, top 25 first. Use **Show all** at the bottom to see the rest. Click a column heading to sort by it:

| Column | Meaning |
|---|---|
| **Strategy** | Shape and range. A filled blue dot means it is on the frontier; a hollow one means it isn't. |
| **Rebalance** | Its rebalance rule. |
| **Net PnL, vs HODL, Fees, IL, Costs** | As on the [backtest](/reference/data-points/). |
| **In range** | Share of minutes in range. |
| **Rebal.** | Number of rebalances. |
| **Max DD** | Max drawdown. |
| **Open** | Opens that row in the backtest. |

:::caution[The best past strategy is not a promise]
The grid picks the winner of *this* window. A very narrow range that topped last week can trail badly in a week with a bigger move. Prefer strategies that rank well on several windows (7, 14 and 30 days), and look at the drawdown, not just the return.
:::
