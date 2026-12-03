---
title: Running Binwise
description: Live mode with a Coingecko key, offline demo mode without one, and the settings you can change.
---

Binwise runs in one of two modes, depending on whether the server has a Coingecko API key.

| | Live mode | Demo mode |
|---|---|---|
| **When** | `COINGECKO_API_KEY` is set | No key |
| **Pools** | Every Meteora DLMM pool | Two bundled pools: SOL-USDC (bin step 4) and STONK-SOL |
| **History** | The last 7, 14 or 30 days, up to the current hour | A fixed 7-day snapshot taken on 3 Dec 2026 |
| **Backtest, grid, methodology** | Yes | Yes, on the bundled pools |
| **Calibration report** | Yes | No: it needs history for whichever pools the wallet used |
| **Survivorship check** | Yes | No: it needs history for pools outside the snapshot |
| **Open position** | Yes | Yes |
| **Badge on the pool page** | **Live** | **Demo snapshot 2026-12-03** |

## Demo mode

Without a key the pool list shows a yellow **Offline demo** note, and only the two bundled pools are listed.

![Pool list in demo mode](/screens/pools-demo.png)

The pool page shows a **Demo snapshot** badge. The 7D/14D/30D switch is locked to the snapshot's 7 days.

![Demo snapshot badge](/screens/backtest-demo.png)

Pages that need live history explain why instead of failing. See [Empty, loading and error states](/reference/states/).

## Running it yourself

You need Node 20 or newer and pnpm.

```bash
git clone https://github.com/Divine572/binwise
cd binwise
pnpm install
cp .env.example .env     # add your key here for live mode
pnpm dev                 # app on http://localhost:3000, these docs on http://localhost:4321
```

### Settings

All settings live in `.env` at the repository root.

| Setting | What it does |
|---|---|
| `COINGECKO_API_KEY` | Turns on live mode. Needs a Coingecko Pro key (Analyst plan or above). It stays on the server and is never sent to the browser. |
| `SOLANA_RPC_URL_MAINNET` / `SOLANA_RPC_URL_DEVNET` | Optional. The Solana endpoints the open-position flow uses. The public endpoints are the default; a private one is more reliable on mainnet. |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | Optional. Makes the browser talk to this endpoint directly. |
| `NEXT_PUBLIC_DEVNET_POOL` | Optional. The devnet pool used when you open a position on devnet. |
| `NEXT_PUBLIC_SOLANA_NETWORK` | Optional. Which network the wallet starts on: `mainnet-beta` (default) or `devnet`. |

### Caching

Live data is cached on disk in `.cache/`. Closed minutes of history never change, so the second time you open a pool it loads at once, even for a 30-day window. Delete `.cache/` to start fresh.
