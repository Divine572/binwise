---
title: Data sources
description: Where every number in Binwise comes from.
---

| Data | Source | Used for |
|---|---|---|
| One-minute price and volume history | Coingecko onchain API (GeckoTerminal) | Every backtest, grid run, survivorship replay and calibration replay |
| Hourly USD prices | Coingecko onchain API | Valuing positions and fees in dollars |
| Pool orientation and creation time | Coingecko onchain API | Checking the price series isn't flipped; the survivorship cohort |
| Pools by creation date, dead or alive | Coingecko onchain pool filter | The survivorship cohort |
| Token logos | Coingecko onchain API | Pool list and headers |
| Pool list, TVL, 24h volume and fees | Meteora DLMM API | Pool list, pair tiers, survivor labels |
| Pool fee settings (bin step, base fee, protocol share) | Meteora DLMM API | The fee model |
| Daily volume and fees per pool | Meteora DLMM API | Matching Coingecko's volume to Meteora's; the calibrated fee level |
| Wallet positions and their deposit, withdraw and claim history | Meteora DLMM API | Calibration episodes |
| Live pool state (active bin, price) | Solana RPC, via Meteora's SDK | The open-position dialog |
| Your token balances | Solana RPC | The open-position dialog |

Market data is provided by [GeckoTerminal](https://www.geckoterminal.com) via the [Coingecko API](https://www.coingecko.com/en/api). Pool and position data come from [Meteora](https://meteora.ag).

## Freshness

| Data | How fresh |
|---|---|
| Pool list and pool stats | Up to 5 minutes old |
| Minute history | Up to the start of the current hour |
| Wallet positions | Up to 10 minutes old |
| Live price in the open-position dialog | Read when the dialog opens |
| Demo snapshot | Fixed: captured 3 Dec 2026 |
