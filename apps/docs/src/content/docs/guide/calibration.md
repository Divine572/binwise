---
title: Calibration report
description: How far Binwise's simulated fees are from what real wallets earned.
---

The **Calibration** page (top navigation) measures how far to trust the backtests. It takes a real wallet's closed DLMM positions and replays each one: same pool, same bins, same minutes, same deposit. Then it compares the fees Binwise simulates with the fees the wallet actually claimed.

![Calibration report](/screens/calibrate-result.png)

## Running a report

![Empty calibration page](/screens/calibrate-empty.png)

1. Paste any Solana wallet address into **Wallet**. If your wallet is connected, use **Use my wallet**. You can also pick one of the **public LP wallets to try**: real mainnet wallets found by sampling recent DLMM liquidity transactions.
2. Choose how far back to look: **7, 14 or 30 days**.
3. Press **Run report**.

Changing the window after a report has run re-runs it for the new window. The page address keeps the wallet and window (`/calibrate?wallet=…&days=30`), so you can share a report; opening that link runs it again.

A report takes from a few seconds to about a minute, depending on how many pools the wallet used. Progress shows each stage and each pool as it finishes.

### What gets compared

Binwise splits the wallet's history into **episodes**: one deposit, up to the withdrawal that emptied the position. Fees claimed in between are added up. Some episodes can't be compared fairly and are skipped, with a count for each reason:

| Skipped because | Why |
|---|---|
| **top-up** | Liquidity was added again mid-way, so there is no single starting deposit to replay. |
| **partial-withdrawal** | Some liquidity was taken out before the end. |
| **too-short** | Held for less than 10 minutes, shorter than the history's one-minute resolution can replay fairly. |
| **too-old** | Started before the chosen window. |
| **still-open** | Not closed yet, so its fees aren't final. |
| **no-deposit** | No deposit amount recorded. |
| **over-cap** | Past the per-report limit (60 episodes across up to 6 pools). |

## Reading the report

![Finding and figures](/screens/calibrate-finding.png)

The headline gives the typical miss in plain words. The figures under it:

| Figure | Meaning |
|---|---|
| **Episodes compared** | Episodes with real claimed fees to compare. Episodes that earned under 1¢ are listed, but left out of the error figures, because a percentage of almost nothing means little. |
| **Median \|error\|** | The typical size of the miss, ignoring direction. This is the headline accuracy. |
| **Bias (median)** | The typical miss *with* direction. Negative means the model **understated** the fees; positive means it **overstated** them. |
| **Within ±25%** | The share of episodes the model got within 25%, and within 50% under it. |
| **Total, simulated** | Simulated fees added up across all episodes, next to the actual total. |
| **Implied liquidity spread** | The "Other LPs' liquidity" setting that would have removed the bias for this wallet, next to the default ±50 bins. Use it on the backtest for similar pools. |

The **Calibrated / Model only** switch compares either the calibrated fee level (the backtest default) or the raw fee formula.

### Simulated against actual fees

![Scatter chart](/screens/calibrate-scatter.png)

One dot per episode:
- **across**: the fees the wallet actually claimed
- **up**: the fees Binwise simulated

Dots on the diagonal line are exact. The shaded band is within ±50%. Dots below the line mean the model understated, dots above mean it overstated. Both axes are logarithmic, so episodes from cents to hundreds of dollars fit on one chart.

### Error distribution

![Histogram](/screens/calibrate-histogram.png)

How many episodes fell in each error bucket, from *below −75%* to *above +100%*. The ±25% buckets in the middle are highlighted. Under it, a note explains the implied liquidity spread for this wallet.

### Every replayed episode

![Episodes table](/screens/calibrate-episodes.png)

Each episode, with:
- the pool (linked to the position on Solscan)
- when it opened and how long it was held
- its bins and deposit
- time in range
- actual fees, simulated fees and the error

Episodes with fees to compare come first.

## What the results usually show

Across the saved wallets (see the methodology page in the app), the fee *rate* is close to Meteora's, but the *share* of fees a position earns misses more. The direction depends on the bin step:
- **narrow-step pools (up to 20):** the model usually understates fees
- **wide-step memecoin pools:** it usually overstates them

The cause is the "Other LPs' liquidity" assumption. Use the implied spread from a report on a similar wallet to correct it.

## Empty and error states

- **Not a Solana address**: *That doesn't look like a Solana address.* Check for missing or extra characters.

  ![Invalid wallet](/screens/calibrate-invalid.png)

- **Nothing to replay**: *No closed liquidity to replay in the last N days.* The wallet had no closed DLMM positions in the window, or every one was skipped. Try a longer window or another wallet.

  ![No episodes](/screens/calibrate-none.png)

- **Demo mode**: calibration needs a Coingecko key, because it fetches history for whatever pools the wallet used. Saved reports are still on the methodology page.

  ![Calibration in demo mode](/screens/calibrate-demo.png)
