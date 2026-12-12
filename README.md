# YieldMax

**Find where every token in your Solana wallet can earn, and what it costs you in risk.**

YieldMax reads a wallet's balances, compares lending, liquid staking, vaults and liquidity pools for each token, scores the risk of every option, and prepares the deposit for you to sign. An AI agent, built on Claude, explains each step and where each number came from.

- **Live app:** https://yieldmax-tau.vercel.app
- **Try it without a wallet:** click "Try a sample wallet" on the landing page.

Built for the CoinGecko × Superteam "Long Tail" hackathon, AI Agents track.

## What it does

1. **Reads the wallet.** It reads any Solana address, pasted or connected, and prices every token with CoinGecko's on-chain data.
2. **Finds the options.** For each token, it gathers lending markets, liquid staking tokens, vaults and liquidity pools from DefiLlama, Kamino and Meteora.
3. **Scores the risk.** Each option gets a 0–100 risk score with plain-language reasons: token security, pool liquidity, volatility and the kind of strategy.
4. **Picks two per token.** The safer option is the best yield at low risk. The higher-yield option is the best yield if you accept more risk. The hero shows what the whole wallet could earn a year either way.
5. **Explains it in a chat.** Ask the agent anything ("What's the safest yield for my SOL?"). It shows each step as it works: reading balances, scanning yields, checking risk. It cites its sources.
6. **Prepares the deposit.** For supported protocols, the agent builds the transaction, simulates it, and shows exactly what you'll send and get back. You sign it in your own wallet.
7. **Tracks positions.** The Positions panel shows what you deposited, with live value and profit and loss.

## How YieldMax uses CoinGecko

CoinGecko is the main data source. YieldMax uses its on-chain (GeckoTerminal) API for Solana, plus news:

| Endpoint | Used for |
|---|---|
| `/onchain/simple/networks/solana/token_price/{mints}` | Live prices and 24h change for every token in the wallet |
| `/onchain/networks/solana/tokens/multi/{mints}` | Token names, symbols and metadata in bulk |
| `/onchain/networks/solana/tokens/{mint}/info` | Token security: GT score, mint and freeze authority, honeypot flag, holder concentration. These feed the risk score. |
| `/onchain/networks/solana/tokens/{mint}/pools` | A token's main pools, for liquidity and volatility |
| `/onchain/networks/solana/pools/multi/{pools}`, `/pools/{pool}` | Pool liquidity, volume and price data |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Price history: hourly candles to backtest liquidity-pool ranges, and volatility for risk |
| `/onchain/networks/solana/pools/{pool}/liquidity_events` | Recent buys and sells in a pool (order flow) |
| `/news` | Recent news for a token, so the agent can warn about exploits, depegs or big scheduled events |

CoinGecko prices are also the safety check on swaps: a Jupiter quote more than 2% worse than the CoinGecko market price is refused.

**Other sources:**
- **DefiLlama:** yields across Solana protocols.
- **Kamino:** lending market data.
- **Meteora:** DLMM pool data and per-bin liquidity.
- **Solana RPC:** balances and transaction checks.

## One-click deposits

| Protocol | What it can do |
|---|---|
| **Jupiter** | Swaps, including liquid staking: staking SOL is a swap into JitoSOL, JupSOL, mSOL, INF and others. |
| **Kamino Lend** | Supplies a token to a Kamino lending market to earn the supply APY. No swap, no impermanent loss. |
| **Meteora DLMM** | Opens a concentrated liquidity position. The pool, range width and shape are picked by a backtest (details below). |

**How the Meteora backtest works:**
- It replays each pool for the pair against three weeks of the pool's own CoinGecko hourly candles and the real liquidity of other LPs. It then picks the option with the best fees minus loss versus just holding.
- Guardrails check time in range and the worst week.
- Fresh CoinGecko news widens the range before big scheduled events, and blocks the deposit if it finds an exploit, depeg or delisting.

**Deposit types:**
- **Balanced:** swaps about half into the pair token through Jupiter, then deposits both. This takes 2 signatures.
- **One-sided:** deposits only the token you hold. This takes 1 signature.

Other options are listed with a link to the protocol's own site.

## Safety

- **Nothing moves without your signature.** YieldMax never holds keys. It builds a transaction, and your wallet asks you to approve it.
- **A pasted wallet is view-only.** The agent will explain options for any address, but it refuses to build a transaction for a wallet you haven't connected.
- **Every transaction is simulated first.** If the simulation fails, nothing is sent.
- **Deposits are capped** at `MAX_DEPOSIT_USD`, $5,000 by default.
- **The agent warns plainly when an option looks bad,** for example a poor backtest, high risk or worrying news, and leaves the decision to you.
- **Your RPC key stays on the server.** The browser talks to Solana through `/api/rpc`, which only allows the read and send methods a wallet needs.

## The agent

The agent runs on the Claude API with tool use. Its tools:

| Tool | What it does |
|---|---|
| `get_holdings` | Reads the wallet's balances |
| `find_opportunities` | Scans and searches yield options for each holding |
| `explain_opportunity` | Explains one option in depth |
| `assess_token_risk` | Checks a token's security with CoinGecko |
| `get_token_context` | Gets order flow and news for a token or a pool |
| `list_adapters` | Lists what YieldMax can deposit into |
| `prepare_deposit` | Builds the transaction for you to sign |
| `check_transaction` | Confirms the result after you sign |
| `get_positions` | Lists the wallet's open positions |

The chat streams each tool call as a step, with its source, so you can see how every answer was reached.

## Run it locally

Requirements:
- Node.js 20 or newer
- A CoinGecko API key (Demo or Pro)
- A Claude API key
- Optionally, a Solana RPC URL. The public endpoint works but is slow.

```bash
git clone https://github.com/techOptimizor/yieldmax.git
cd yieldmax
npm install
cp .env.example .env.local   # then fill in your keys
npm run dev
```

Then open http://localhost:3000.

### Environment variables

| Variable | Required | Notes |
|---|---|---|
| `COINGECKO_API_KEY` | Yes | |
| `COINGECKO_API_PLAN` | Yes | `pro` (pro-api.coingecko.com) or `demo` (api.coingecko.com) |
| `ANTHROPIC_API_KEY` | Yes | For the agent |
| `ANTHROPIC_MODEL` | No | Defaults to `claude-opus-5-5` |
| `SOLANA_RPC_URL` | No | Defaults to the public mainnet endpoint. Helius, Triton or QuickNode is much faster. |
| `MAX_DEPOSIT_USD` | No | Deposit cap, default `5000` |
| `NEXT_PUBLIC_SAMPLE_WALLET` | No | The wallet behind "Try a sample wallet" |

## Built with

- **App:** Next.js 15, React 19, Tailwind CSS 4
- **Agent:** Claude API (Anthropic SDK) with tool use
- **Solana:** `@solana/web3.js`, Solana Wallet Adapter (Phantom and others), Jupiter API, Kamino and Meteora DLMM SDKs

## Project layout

```
src/app/            pages and API routes (scan, options, agent, build, positions, rpc)
src/components/     UI: hero, token table, options list, agent panel, transaction card, positions
src/lib/data/       data clients: CoinGecko, DefiLlama, Kamino, Meteora, wallet
src/lib/engine/     opportunity ranking, risk scoring, LP backtest, positions
src/lib/adapters/   one-click deposit builders: Jupiter, Kamino Lend, Meteora DLMM
src/lib/agent/      agent prompt, tools and loop
```

## Limits

- Pool APYs marked with `*` are headline fee rates. They don't include impermanent loss.
- Yields change constantly. Past backtests don't predict future returns.
- To close a Meteora position or claim its fees, use Meteora's own site.
- YieldMax is not financial advice. Check every transaction before you sign it.
