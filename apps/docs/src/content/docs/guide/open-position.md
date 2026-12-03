---
title: Opening a position
description: Connect a wallet and place a backtested setup on Meteora, on devnet or mainnet.
---

When a backtest looks right, you can open the same setup as a real Meteora DLMM position without leaving Binwise. It is one transaction, built with Meteora's own SDK, that you review and sign in your wallet. Binwise never holds your funds or keys.

## Connect a wallet

Click **Connect wallet** at the top right. Binwise lists every Solana wallet installed in your browser that supports the Wallet Standard: Phantom, Solflare, Backpack and others.

If none is installed, the picker says so and links to Phantom, Solflare and Backpack:

![Wallet picker with no wallet installed](/screens/wallet-picker.png)

Connecting only shares your address. Binwise asks for a signature only when you open a position. Once you're connected, the wallet menu has **Calibrate this wallet**, **Copy address** and **Disconnect**.

The **Mainnet** badge next to the wallet button shows which network the data comes from.

## Open the dialog

On the [backtest](/guide/backtest/#use-this-setup), the **Use this setup** card shows the strategy placed around today's price. Click **Open position**.

![Open position on mainnet](/screens/open-mainnet.png)

The dialog reads the pool live from the chain and shows:

| Row | Meaning |
|---|---|
| **Pool** | The pool and its bin step. |
| **Shape** | Your shape and range, for example Curve, ±3%. |
| **Live price** | The price right now and the active bin, read from the chain at this moment, not from the backtest. |
| **Range** | The exact bins and the price range they cover, centred on the live active bin. |
| **Amounts** | How much of each token to deposit. Pre-filled from your backtest deposit, split the way the shape needs it. Click **Balance** to use your wallet balance. |
| **Deposit value** | What the amounts are worth. |
| **Fees in the backtest at this size** | The backtest's daily fee rate scaled to this deposit (mainnet only). A past figure, not a forecast. |
| **Rent deposit** | About 0.06 SOL that Solana holds while the position exists. You get it back when you close the position. |

### Mainnet or devnet

The switch at the top of the dialog picks the network.

- **Mainnet** opens the position on the pool you backtested, with real funds.
- **Devnet** opens the same shape and range on a test SOL/USDC pool, with test tokens. The deposit is capped at a small amount. Get test SOL at [faucet.solana.com](https://faucet.solana.com) and test USDC at [faucet.circle.com](https://faucet.circle.com), or deposit SOL only.

![Open position on devnet](/screens/open-devnet.png)

:::tip
Try it on devnet first to see what the transaction looks like in your wallet. Switch your wallet to devnet too.
:::

## Sign

1. Click **Open position**. If you aren't connected yet, the button reads **Connect wallet to continue**.
2. **Building transaction…**: Binwise builds one transaction that creates the position and adds your liquidity over exactly those bins with your shape.
3. **Approve in your wallet…**: your wallet shows the full transaction. Check it and approve.
4. **Confirming on chain…**: Binwise waits for the network to confirm.
5. **Position opened**: with links to the transaction on Solscan and the position on Meteora, where you can manage, claim fees and close it.

Binwise doesn't rebalance for you. If your strategy recentres, do it on Meteora when the rule says to (for example after 30 minutes out of range).

## Limits and warnings

- **More than 70 bins.** One Meteora position holds at most 70 bins. If your range is wider, the dialog warns you and won't open it. Narrow the range on the backtest, or open it in pieces on Meteora.

  ![Range too wide](/screens/open-wide.png)

- **Not enough balance.** If an amount is more than your wallet holds, you see *That's more than your wallet holds.* and the button stays disabled.
- **Declined.** If you reject the transaction in your wallet, the dialog says *You declined the transaction in your wallet.* Nothing was sent, and you can try again.
- **Couldn't read the pool.** The network didn't answer. Check your connection and try again. On mainnet, a private RPC endpoint is more reliable (see [Running Binwise](/start/running/#settings)).
