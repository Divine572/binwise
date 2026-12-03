---
title: How the replay works
description: The simulation model in plain language, and how accurate it is.
---

The full methodology, with live accuracy figures from saved runs, is on the **Methodology** page in the app (top navigation). This page summarises it.

![Methodology page](/screens/methodology.png)

## One minute at a time

For every minute in the window, Binwise:

1. **Takes the minute candle** from Coingecko: open, high, low, close and volume.
2. **Walks the price through the bins.** An up minute goes open → low → high → close; a down minute goes open → high → low → close. You can change this under *Intra-candle path*. Every bin the price crosses is visited in order.
3. **Shares the minute's volume** across those visits by distance travelled.
4. **Charges each swap Meteora's fee**: the base fee plus a variable fee that rises with fast moves, following the on-chain program's volatility accumulator.
5. **Gives you your share** of each bin's fee: your liquidity ÷ (your liquidity + other LPs' liquidity in that bin), after the protocol's cut.
6. **Applies your rebalance rule**, charging swap and fixed costs when it recentres.

```
price(bin)      = (1 + binStep / 10 000) ^ binId × 10^(decimalsX − decimalsY)
base fee        = baseFactor × binStep × 10 × 10^powerFactor / 1e9
variable fee    = ceil(variableFeeControl × (volatilityAccumulator × binStep)² / 1e11) / 1e9
your fee in bin = fee × (1 − protocol share) × yours / (yours + others)
```

The bin prices, fee formulas and liquidity shapes are checked against Meteora's own SDK.

## What history can't tell us

| Unknown | What Binwise assumes | Where you control it |
|---|---|---|
| Order of high and low inside a minute | By candle direction | *Intra-candle path* |
| Other LPs' liquidity in each bin, in the past | Pool TVL spread evenly over ±50 bins, or your chosen share of the active bin | *Other LPs' liquidity* |
| Exact fee level each day | Scaled to the fees Meteora reported for the pool that day | *Fee level* |
| Variable-fee parameters | Presets by bin step, read from live pools | Shown in *Assumptions and data* |

## How accurate is it?

Binwise measures this, instead of claiming it:

- **Fee rate.** Without calibration the model's fee rate is close to Meteora's reported fees on most busy pools checked. By default the backtest scales it to Meteora's figure each day.
- **Fee share.** This is the bigger error, and the [calibration report](/guide/calibration/) measures it against real wallets. On narrow-step pools the model usually understates what a position earns. On wide-step memecoin pools it usually overstates it. It comes from the other-LP liquidity assumption, which you can tune.

## Not modelled

- Fees are not compounded back into the position (Meteora accrues them until you claim).
- The first swap into the right token mix is free; only rebalances pay the swap cost.
- Farm rewards, MEV, and slippage beyond the swap-cost setting.
- Trades clustering inside a minute: very short positions are the least reliable.
- Other LPs adding or removing liquidity during the window.

## Survivorship

The pool list only shows live pools. The [survivorship check](/guide/survivorship/) replays a cohort picked by creation date, dead pools included.
