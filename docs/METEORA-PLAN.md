# Meteora DLMM adapter — plan

Decided 2026-12-09: build both deposit shapes (the agent picks), exits link out to Meteora's app.
Target: built and simulated by end of Dec 10; deploy moves to Dec 11–12, submission Dec 13.

## What we verified before planning

- SDK `@meteora-ag/dlmm` 1.9.14 uses `@solana/web3.js` v1, same as the app. Its ESM build has a broken
  import (`@coral-xyz/anchor/.../bytes`), so load it as CommonJS (`serverExternalPackages` in next.config).
- A position is a **new account that must sign its own creation** (`positionPubKey`, a fresh Keypair).
  Every deposit has two signers: the user and a one-time position key.
- Cost, from a real simulation on pool 5rCf…AS6 (SOL-USDC, bin step 4): the SDK quotes **0.0574 SOL** position
  rent; 0.02 SOL deposit + rent + fees came to 0.0599 SOL on a wallet with an existing wSOL account. No new bin
  arrays were needed for that pool (they cost extra when a range touches uninitialized bins).
- Compute: 10 bins 112k CU, 34 bins 304k, 69 bins 591k. 69 bins is the most one transaction can hold.
- A wallet with 0.0776 SOL **can't** open a 0.02 SOL position: rent + deposit + fees exceed it (simulated
  "insufficient lamports"). The adapter must check this up front and say how much SOL is needed.
- No public position API on Meteora's current data API (`dlmm.datapi.meteora.ag`); the old `dlmm-api` is gone.
  Positions come from the SDK reading the chain (`getAllLbPairPositionsByUser`).

## The two-signer problem, and the fix for every adapter

Today the sign card refreshes the blockhash just before signing. That would void the position key's signature.
Fix: **build at sign time**. When the user presses Sign, the card asks the server to rebuild the transaction
(`POST /api/build { opportunityId, amount, owner, options }`). The server re-quotes, uses a fresh blockhash,
generates the position key, partially signs, and returns it; the card simulates and the wallet signs within
seconds. The position key is discarded after signing: once created, the position is owned by the user and the
key has no authority. This also replaces the blockhash patch for Jupiter and Kamino, and gives fresh quotes.

## Deposit shapes

| Shape | When the agent offers it | Transactions | Range |
|---|---|---|---|
| Balanced | Default: "earn the pool's fees" | 1. Jupiter swap ~half into the pair token. 2. Open position with both tokens | Spot, ±34 bins around the active bin |
| One-sided | User wants to sell into strength / buy dips, or holds only one token and won't swap | 1. Open position with one token | Spot, 34 bins on that token's side of the price |

- Balanced: deposit 99% of the swap's quoted output so a slightly worse fill doesn't fail the deposit; the dust
  stays in the wallet. The SDK's strategy helpers give the Y amount that matches X for the range.
- `prepare_deposit` gains an optional `shape: "balanced" | "one-sided"` and `width: "narrow" | "default" | "wide"`
  (10 / 34 / 69 bins). The adapter description tells the agent when each fits.

## Range selection: backtest, not guesswork

Pick the pool, range width and shape by replaying each candidate against the pool's own recent history.

Data:
- CoinGecko `/onchain/networks/solana/pools/{pool}/ohlcv/hour` (504 hourly candles = 21 days): the price path,
  high/low per hour, and that pool's USD volume per hour.
- Meteora SDK `getBinsAroundActiveBin(120, 120)`: other LPs' liquidity per bin (our competition for fees).
- Pool parameters from the SDK: bin step and base fee. The dynamic fee is ignored, so fees are understated.
- Meteora `/pools?query=<mint>`: every pool for the same pair, so the pool itself is a choice.

For each pool of the pair × width (3–34 bins each side, max 69 per transaction) × shape (Spot, Curve, BidAsk):
1. Replay every 7-day window in the last 14 days, starting every 6 hours, with the position centred on the
   window's start price.
2. Fees: each hour's volume is split across the bins between that hour's low and high. In each bin we earn
   `volume × fee × ours / (ours + others)`. Other LPs' liquidity is taken by offset from the current price,
   because most of it is actively managed and follows the price.
3. Loss versus holding: each bin is a range order at its price. At the window's end, compare the position's value
   with simply keeping the starting tokens.
4. Score = average net (fees + loss versus holding), annualized. Also record time in range and the worst-10% week.

Choose the highest net score, with guardrails: at least 35% time in range (a position that sits idle is a bad
experience), and a worst-10% week no worse than about −8%. Horizon defaults to 7 days; the agent asks if you plan
to hold longer, which favours wider ranges.

Prototype result, 2026-12-09, SOL-USDC, $100 position:

| Pool (bin size) | Best | In range | Fees | vs holding | Net APR | Worst 10% week |
|---|---|---|---|---|---|---|
| 5rCf (0.04%, the 222% headline) | 69 bins | 27% | 158% | −199% | −40% | −7.2% |
| BGm1 (0.10%) | 41 bins | 39% | 244% | −191% | +53% | −6.4% |
| BVRb (0.20%) | 21 bins | 39% | 259% | −185% | +73% | −5.9% |
| Cgqw (0.80%) | 7 bins | 48% | 262% | −183% | +79% | −5.2% |

Caveats to show the user: two weeks is one market regime; overlapping windows aren't independent samples;
fees assume other LPs behave as they do today. Present it as "in the last two weeks this range would have…",
never as a forecast.

## News and order flow: news-aware, not news-driven

Checked 2026-12-09 with the Pro key:
- `GET /news?coin_id=<id>` works: up to 10 headlines (title, source, `posted_at`, `related_coin_ids`), no article
  body, no history beyond those 10.
- Coverage is good for majors (SOL: newest under 1 hour old, on-topic: ETF outflows, FOMC today) and weak for the
  long tail (BONK newest 15 days old, WIF 78 days, RAY 65 hours; 0 of 10 items only about that token).
- Pool order flow is on-chain, so it covers every token: `/onchain/networks/solana/pools/{pool}` has buys, sells,
  buyers, sellers and volume for 5m / 15m / 30m / 1h / 6h / 24h; `/pools/{pool}/trades` has the last 300 trades.

Neither headlines nor the 300-trade window has history we can backtest, so neither may pick a direction on its own.
How each signal is used:

1. **Volatility regime (automatic, measurable).** News moves markets through volatility, and that shows up in the
   candles within hours. Compare realized volatility over the last 24h with the 14-day figure, and 1h/6h volume
   with its 14-day hourly average. If the recent regime is hotter, scale the replayed price paths up by
   `max(1, σ24h / σ14d)` before running the backtest, so the optimizer widens the range for the market we're in now.
2. **Event risk from headlines (automatic guardrail).** Claude tags fresh (≤72h), token-specific headlines into
   event types: scheduled high-impact events (rate decisions, token unlocks, ETF rulings), exploits or depegs,
   listings or delistings, routine. Scheduled events widen the range one step and add a warning ("FOMC decision
   today: expect a bigger move"). Exploits, depegs and delistings block the deposit with an explanation. Routine
   news changes nothing. Stale or off-topic news is ignored, and the card says no recent token news was found.
3. **Direction (user's choice, with context).** One-sided is offered when it matches the user's goal: sell into a
   rally (one-sided in the held token above the price) or buy dips (one-sided in the quote token below). The agent
   shows the flow (e.g. "24h: 94 sellers vs 60 buyers, price +0.6%") and the headlines as context, labelled as
   context, not a forecast. It never switches to one-sided by itself because of sentiment.

Agent tool: `get_token_context(token, pool?)` returns fresh token headlines, pool flow by window, and the volatility
regime, so the agent can explain why it chose a range or why it suggests waiting.

## Preview (what the sign card shows)

- Price range in dollars (e.g. "SOL $57.10 – $63.90"), shape and width.
- Rent from the simulation, and that it comes back when the position is closed in Meteora (verify this in the
  program before stating it, as we did for Kamino).
- Warnings: impermanent loss; earns nothing while the price is outside the range; one-sided sells your token
  as price moves through the range.
- Refuse up front if SOL balance < deposit + rent + fees, saying the exact SOL needed.

## Positions and PnL

- Read the wallet's DLMM positions on-chain: amounts of X and Y, unclaimed fees, range, in range or not.
- Value = amounts and fees at CoinGecko prices.
- PnL for positions opened through YieldMax: tracked like swaps (what was sent), measured against keeping it.
  Positions opened elsewhere show value and fees, no PnL.
- Row links "Open in Meteora" to exit.

## Steps

1. Install the SDK; CommonJS config; a `meteora-dlmm` data helper (pool, active bin, prices).
2. `/api/build` + sign card switch to build-at-sign-time (keeps the agent's preview card as is).
3. Adapter: one-sided first (single transaction), simulated on the sample wallet.
4. Balanced: Jupiter swap + deposit as two transactions.
5. Agent: `shape` and `width` on `prepare_deposit`; prompt guidance.
6. Positions: DLMM rows with in-range state and fees.
7. Test: simulate every shape and width on the sample wallet; a real small deposit needs about 0.1 SOL.

## Not in scope

Closing positions, claiming fees, rebalancing — link out to Meteora.
