# YieldMax — Spec

**One line:** YieldMax reads a Solana wallet, tells you where each token can earn the most for the risk, lets you deposit with one click, and tracks how those positions perform.

**Hackathon:** Long Tail (CoinGecko × Superteam) — **AI Agents track**. Submissions due **15 Dec 2026, 23:59 UTC**.

---

## 1. Users and the problem

DeFi users holding idle tokens on Solana (stables, SOL, memecoins). On EVM they use Merkl to find incentives; Solana has no equivalent — yield and incentives are scattered across a dozen apps, and the big LP APRs are misleading. YieldMax finds what *your* tokens can earn, explains the real risk, and does the deposit.

## 2. Core flows

### 2.1 Discover — "where can my tokens earn?"
- Input: **connected wallet** (can sign) or **pasted address** (view-only; deposits need a connection).
- Read holdings (Solana RPC), price them (CoinGecko onchain token price). Ignore dust (< $1).
- For each holding, find opportunities:
  - **Direct** — deposit the token as-is (USDC → Kamino lending; BONK → Meteora DLMM single-sided).
  - **Via swap** — swap first, then earn (SOL → JitoSOL/JupSOL/INF liquid staking).
- Show the **top 2 per token** by risk-adjusted APR, with a risk label.

### 2.2 Go deeper — "tell me more about this one"
The agent explains, citing every number's source (DefiLlama / CoinGecko / protocol API):
- **Yield breakdown:** base, rewards, points tags; 30-day average vs today.
- **Risk breakdown** (scored mostly from CoinGecko data):
  - Protocol: TVL, age.
  - Liquidity: pool depth, money leaving (liquidity events).
  - Reward token: price trend, sellable liquidity.
  - Token security: GT score, mint/freeze authority, holder concentration, honeypot.
  - Strategy: lending / staking / LP (IL, out-of-range).
- **LP honesty:** estimated **net APR = fee APR − estimated impermanent loss**, using CoinGecko OHLCV volatility; time-in-range for concentrated pools.

### 2.3 Act — one-click deposit
- The LLM chooses **what**; typed **adapters** build **how**. LLM never produces raw addresses or instructions.
- Adapter returns an **unsigned transaction** → app **simulates** it → shows balance changes → user signs in their wallet. App never holds keys.
- Guardrails: allowlisted programs/markets only, max amount, slippage caps, warning on high risk.
- Opportunities without an adapter get **"Open in <protocol> ↗"**.

### 2.4 Track — positions and PnL
- **Our log:** on confirmed deposit, store signature, adapter, opportunity, token, amount, entry USD price (CoinGecko), time.
- **Onchain truth:** each adapter's `getPositions(wallet)` reads live positions (also catches ones made outside YieldMax).
- Per position: deposited USD vs current USD; PnL split into **yield earned** vs **price change**; current APR vs entry APR; alert when APR drops or risk worsens; one-click withdraw.

## 3. Data sources

| Need | Source |
|---|---|
| Holdings | Solana RPC (`getParsedTokenAccountsByOwner` + SOL balance); CoinGecko wallet balances as an alternative if it supports Solana |
| Prices | CoinGecko `/onchain/simple/networks/solana/token_price/{mints}` |
| Lending / staking yields | DefiLlama Yields `yields.llama.fi/pools` (chain = Solana) |
| LP pools for any token (incl. memes) | CoinGecko `/onchain/networks/solana/tokens/{mint}/pools` + Meteora API for fee tier |
| Pool health | CoinGecko `pools/multi`, pool OHLCV, liquidity events |
| Token risk | CoinGecko `tokens/{mint}/info` (GT score, authorities, holders), top holders |
| Swaps | Jupiter Swap API |

Attribution "Data by CoinGecko API" is shown wherever CoinGecko data appears.

## 4. Architecture

```
Next.js (TypeScript) web app
├── UI: wallet connect / paste address · holdings · top opportunities · positions · chat + live tool transcript
├── /api/agent      server-side agent loop (Claude API, tool use)
├── lib/data        coingecko.ts · defillama.ts · wallet.ts
├── lib/engine      opportunities.ts (match + rank) · risk.ts (score + reasons) · lp.ts (net APR)
├── lib/adapters    registry.ts + one file per protocol
└── lib/positions   log store + PnL
```

### 4.1 Adapter contract (plug-in)

Adding a protocol = adding one file and registering it. The agent's tools are **generic** and read the registry, so a new adapter is usable by the agent with no prompt or tool changes.

```ts
interface Adapter {
  id: string;                 // "jupiter-swap", "kamino-lend", "meteora-dlmm"
  name: string;
  kind: "swap" | "lend" | "stake" | "lp";
  description: string;        // injected into the agent's system prompt automatically
  matches(opp: Opportunity): boolean;              // can I execute this opportunity?
  buildDeposit(p: DepositParams): Promise<BuiltTx>; // unsigned tx + human-readable preview
  buildWithdraw?(p: WithdrawParams): Promise<BuiltTx>;
  getPositions?(wallet: string): Promise<Position[]>;
}
```

Generic agent tools: `get_holdings`, `find_opportunities`, `explain_opportunity`, `assess_token_risk`, `analyze_pool`, `list_adapters`, `prepare_deposit`, `prepare_withdraw`, `get_positions`.

## 5. Adapter roadmap

| Order | Adapter | Covers |
|---|---|---|
| 1 | **Jupiter Swap** | swaps; liquid staking (SOL → LSTs); pre-deposit swaps; exits |
| 2 | **Kamino Lend** | USDC / SOL / stables lending |
| 3 | **Meteora DLMM** (incl. single-sided) | memecoin and pair LP |
| next | Jupiter Lend, others | added one by one via the registry |

Raydium: out of scope.

## 6. Out of scope (hackathon)
Bridging / other chains · automatic rebalancing without a signature · points tracking beyond tags.

## 7. Judging map

| Judges want | YieldMax |
|---|---|
| Useful for a specific user | DeFi users with idle tokens |
| CoinGecko central | pricing, LP discovery, risk scoring, net APR, PnL |
| Works end to end | connect → recommend → deposit → track |
| Solana integration | wallet connect + signing, Jupiter, Kamino, Meteora |
| Acts reliably, grounded | LLM picks, typed adapters build, every number cited |

## 8. Submission checklist
Live demo URL · public repo · ≤3-min video · README (setup, `.env.example`, "How CoinGecko API is used", "How Solana is used", 2–4 screenshots, built from 1 Dec) · CoinGecko attribution · no committed keys.
