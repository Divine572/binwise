---
title: Empty, loading and error states
description: Every message Binwise can show, what it means and what to do.
---

This page lists every state you can run into: blank and first-run screens, loading, warnings and errors, with what each one means and what to do.

## Pools

| What you see | Meaning | What to do |
|---|---|---|
| Grey placeholder rows | The list is loading. | Wait a moment. |
| **Offline demo** (yellow note) | No Coingecko key on the server, so only the two bundled pools are listed. | Expected in demo mode. Add a key for every pool ([Running Binwise](/start/running/)). |
| Red text under the search box | The live pool list couldn't be fetched, so Binwise fell back to the bundled pools. | Reload later; the bundled pools still work. |
| *Loading every bin step and fee tier…* | A pair was just expanded. | Wait a moment. |
| *Couldn't load all tiers: …* | The full tier list for a pair failed. The pools already shown still work. | Collapse and expand the pair again. |
| *No Meteora DLMM pools match "…"* | Search found nothing. | Try a token symbol, a pair such as SOL-USDC, or paste a pool address. |

![Demo mode](/screens/pools-demo.png)

## Backtest, grid and survivorship tabs

### Loading a pool

![Loading](/screens/backtest-loading.png)

A checklist shows the four loading steps. The first load of a pool can take up to about 30 seconds (longer for 30 days). Once loaded it's cached and instant.

### Couldn't load this pool

![Pool error](/screens/backtest-error.png)

| Message | Meaning | What to do |
|---|---|---|
| *This address isn't a Meteora DLMM pool that Meteora and Coingecko both know…* | The address is a token mint, a wallet, another kind of pool, or a pool too new for Coingecko to have indexed. | Search for the pool instead of pasting the address. |
| *That doesn't look like a Solana address.* | The address in the page URL is malformed. | Check the link. |
| *Live data needs a COINGECKO_API_KEY…* | Demo mode, and this pool isn't one of the bundled two. | Use a bundled pool, or add a key. |
| *The data provider is rate-limiting requests right now…* | Too many requests to Coingecko in a short time. | Wait a minute and reload. |
| *No candles in the requested range…* | Coingecko has no minute history for this pool in this window, usually because the pool is brand new. | Try a shorter window, or come back later. |
| *Price orientation check failed…* | Coingecko's price and Meteora's live price disagree by more than 25%, so the data might be flipped or mis-scaled. Binwise refuses to replay it rather than show wrong numbers. | Try again later; report it if it persists. |

### Warnings in the Assumptions card

Yellow notes under **Assumptions and data** flag unusual data without stopping the replay. Examples:
- Coingecko's last price is a few percent away from Meteora's live price.
- Meteora's daily volume wasn't available, so Coingecko's volume was used unscaled.
- The protocol fee share Meteora reported differs from the pool config.

The numbers are still usable. The note tells you what to keep in mind.

### Wide range

*over 70 bins needs an extended position* (yellow, under the range slider). The backtest still runs, but one Meteora position holds at most 70 bins, so the open-position dialog won't open a range this wide in one go.

### Strategy grid

| What you see | Meaning |
|---|---|
| *Replaying N strategies* with a progress bar | The grid is running in your browser. |
| *Pick at least one of each* (disabled button) | A chip group has nothing selected. |
| *Settings changed since the last run.* | The chart shows an older run; press **Run** again. |
| *Grid error: …* | A replay failed; the message says why. Reload the page. |
| Grey block under the selected strategy | Its charts are being computed. |

### Survivorship check

| What you see | Meaning |
|---|---|
| The intro card with three steps | Nothing has run yet. Set the strategy and press **Run on N pools**. |
| *Building the cohort* | Listing pools created in the window. |
| *Replaying the launch week of N pools* | Replays in progress; the bar shows how many are done. |
| *None of the N … pools launched … is still alive* | Every sampled pool died. The headline still gives the cohort's median return. |
| *None of the sampled pools had enough price history to replay.* | Try a more recent window or a bigger sample. |
| *Not replayed: …* in the table | That pool had no usable minute history. It stays visible so nothing is hidden. |
| *The cohort run stopped* | Usually demo mode (needs a key) or a provider error; the message says which. |

![Survivorship in demo mode](/screens/cohort-demo.png)

## Calibration

| What you see | Meaning |
|---|---|
| Three steps explaining the report | Nothing has run yet. Paste a wallet or pick an example. |
| *That doesn't look like a Solana address.* | Check the address. |
| *No closed liquidity to replay in the last N days* | No closed DLMM positions in the window, or all were skipped (reasons are listed). Try 30 days or another wallet. |
| *N pool(s) couldn't be replayed: …* | Some pools lacked history. The rest of the report is still valid. |
| *replay failed* in the Simulated column | That one episode couldn't be replayed and is left out of the figures. |
| *Couldn't build the report* | Demo mode or a provider error; the message says which. |

![No episodes](/screens/calibrate-none.png)

## Wallet and open position

| What you see | Meaning | What to do |
|---|---|---|
| *No Solana wallet found in this browser* | No Wallet Standard wallet is installed. | Install Phantom, Solflare or Backpack and reload. |
| *Connection was rejected* | You closed the wallet's connect prompt. | Try again. |
| *Couldn't read the pool: …* | The Solana RPC didn't answer. | Retry. Set a private RPC for mainnet if it keeps happening. |
| Yellow *This range spans N bins; one position holds at most 70* | The range is too wide for one position. | Narrow the range on the backtest. |
| *That's more than your wallet holds.* | An amount is above your balance. | Lower it, or click **Balance**. |
| *You declined the transaction in your wallet.* | You rejected the signature. Nothing was sent. | Try again when ready. |
| **Position opened** | Done. | Use the Solscan and Meteora links. |
