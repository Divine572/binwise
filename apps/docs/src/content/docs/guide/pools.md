---
title: Finding a pool
description: The pool list, pair tiers and search.
---

The home page (**Pools** in the top navigation) is where every backtest starts.

![Pool list](/screens/pools-list.png)

## The pool list

Binwise lists the busiest Meteora DLMM pools and groups them by **pair**. One pair, such as SOL-USDC, can have many pools that differ in bin step and base fee. Each row adds them all up.

| Column | Meaning |
|---|---|
| **Pair** | The two tokens, with logos, and how many pools of this pair are listed. |
| **Bin steps** | The bin steps available for the pair. `+2` means two more than fit on the row. |
| **TVL** | Total value locked across the pair's listed pools, in USD. |
| **Volume 24h** | Swap volume over the last 24 hours. |
| **LP fees 24h** | Fees paid to liquidity providers over the last 24 hours. |
| **Fees / TVL** | LP fees 24h divided by TVL: a rough daily yield on the liquidity in the pool. |
| **Top pool →** | Opens the pair's largest pool directly. |

The three figures at the top right (**Listed TVL**, **Volume 24h**, **LP fees 24h**) are totals across everything listed.

Use the **Volume / TVL / Fees / TVL** switch to change the sort order. The list includes pairs with at least $20,000 of TVL, drawn from the 150 busiest pools by volume, up to 40 pairs.

### Pair tiers

Click a pair to expand it. You see every pool of that pair with at least $500 of TVL, sorted by TVL:

| Column | Meaning |
|---|---|
| **Bin step / fee** | The pool's bin step (the price gap between neighbouring bins, in hundredths of a percent) and its base fee. |
| **Address** | The pool's address, shortened. |
| **Share of pair volume** | How much of the pair's 24-hour volume this pool handled. A pool with high TVL but a small share pays its LPs less. |
| **TVL, Volume 24h, LP fees 24h, Fees / TVL** | As above, for this pool alone. |
| **Backtest** | Opens the pool page. |

:::tip[Choosing between tiers]
Compare **Fees / TVL** and **Share of pair volume** across tiers. A smaller bin step gives finer prices and usually draws more volume on stable pairs. A larger bin step and higher base fee suit volatile pairs, where each trade pays more.
:::

While the tiers load you see *Loading every bin step and fee tier…*. If they can't be fetched, you see *Couldn't load all tiers* with the reason, and the pools already shown stay usable.

## Search

The search box finds any DLMM pool, not just the listed ones. Type at least two characters:

- a **token symbol**, such as `JUP`
- a **pair**, such as `SOL-USDC`
- a **pool address**, which opens that pool directly

![Search results](/screens/pools-search.png)

Use the arrow keys and **Enter**, or click a result. **Esc** closes the list. If nothing matches, the list says so and suggests what to try:

![No search results](/screens/pools-search-empty.png)

## Demo mode

Without a Coingecko key only the two bundled pools are listed. They are marked **runs offline** on the pair and **offline demo** on the pool. See [Running Binwise](/start/running/).
