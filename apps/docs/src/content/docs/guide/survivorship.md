---
title: Survivorship check
description: Test a strategy on pools chosen before anyone knew which would survive.
---

The **Survivorship check** tab tests your strategy on a whole group of pools launched in the same period, dead ones included.

![Survivorship check](/screens/cohort-result.png)

## Why it matters

When you browse today's pool list, you only see pools that are still trading. The ones that rugged, emptied or went quiet are gone, and those are exactly the pools where an LP strategy lost the most. A backtest that only uses pools you can still see flatters every strategy. This is called **survivorship bias**.

The survivorship check removes it. It picks the pools by **when they were created**, before looking at what happened to them. Only after replaying them does it check which survived.

## How it works

![Intro](/screens/cohort-intro.png)

1. **List the cohort.** Coingecko lists every Meteora pool quoted in the same token as this pool (for example USDC or SOL) and created in the window you choose, whether or not it still trades. Binwise samples evenly across the creation window rather than taking the newest or biggest.
2. **Confirm each one is DLMM.** Meteora's API confirms the pool type and gives its fee settings. Pools that aren't DLMM are skipped and counted.
3. **Replay the launch week.** Each pool's first 7 days, starting an hour after creation, are replayed minute by minute with your strategy.
4. **Label survivors.** A pool counts as **alive** if today it has at least $10,000 of TVL and $1,000 of 24-hour volume. Everything else counts as **died**.

## Controls

![Controls](/screens/cohort-controls.png)

| Control | What it does |
|---|---|
| **Shape, Range around entry, Rebalance** | The strategy to test. They start from the backtest's settings when you arrive from there. |
| **Pools created** | The launch window: **2–6 weeks**, **1–3 months** or **3–6 months** ago. Older windows show longer-term survival; newer ones show what's launching now. |
| **Sample size** | How many pools to replay: 8, 16 or 24. More pools give a steadier answer but take longer. |
| **Your share of the active bin** | Today's TVL says nothing about how much liquidity a pool had in its launch week (a dead pool has almost none now). So every pool gets the same assumption: your liquidity is this share of the bin the price is in. |
| **Deposit** | The deposit for each replay. |

Press **Run on N pools**. A run takes 20–60 seconds, because each pool needs its own minute history. The progress bar shows how many pools were found and how far the replays have got:

![Running](/screens/cohort-running.png)

## Reading the result

![Finding](/screens/cohort-finding.png)

The headline gives:
- how many of the pools survived
- your strategy's median return across **all** of them
- the median across the **survivors only**

The line under it says how much a survivors-only backtest would have misled you, and in which direction.

| Figure | Meaning |
|---|---|
| **Median, every pool** | The honest number: the typical result across the whole cohort. |
| **Median, survivors only** | What you would have concluded from today's pool list. |
| **Median, pools that died** | The typical result on the pools that are gone. |
| **Made money** | The share of pools where the strategy ended positive, overall and among survivors. |

A footnote counts pools that couldn't be replayed (usually no minute history) and listed pools that weren't DLMM.

### The strip chart

![Strip chart](/screens/cohort-strip.png)

One dot per pool on a shared return axis. Survivors are on the top row (blue) and dead pools on the bottom row (grey). The white tick on each row is its median. Hover a dot to see the pool, its creation date and bin step, net return, fees, HODL return and TVL today.

### The table

![Cohort table](/screens/cohort-table.png)

Every pool in the cohort with:
- its creation date
- **Alive** or **Died**, and TVL today
- net return, fees, HODL return
- time in range and max drawdown

Click a column heading to sort, or a pool name to open it in the backtest with the same strategy. Pools that couldn't be replayed stay in the table as *Not replayed*, with the reason, rather than disappearing.

:::note[Needs live data]
The survivorship check fetches history for pools outside the demo snapshot, so it needs a Coingecko key. In demo mode it explains this instead of running. See [states](/reference/states/#survivorship-check).
:::
