# YieldMax — product context

**What it is:** a yield agent for one Solana wallet. It reads the wallet, finds where each token can earn (lending, liquid staking, vaults, LP pools), explains the real risk using CoinGecko data, prepares deposits the user signs in their own wallet, and tracks positions.

**Who uses it:** DeFi holders with idle tokens (stablecoins, SOL, memecoins) who already hunt incentives on EVM with tools like Merkl and want the same on Solana. Comfortable with wallets and APRs; skeptical of headline numbers. Also: hackathon judges trying it with a pasted or sample wallet.

**Primary job:** "What should my idle tokens be doing, and is it safe?" Secondary: understand one option deeply, deposit in one click, check how positions are doing.

**Use scene:** at a desk, often evenings, alongside a wallet extension and market tabs; long sessions of comparing numbers. Dark UI suits the scene.

**Surface mode:** Operate (app UI / dashboard). Scanability and trust outrank expression.

**Voice:** plain, direct, a little dry; like a good private banker's note. No hype, no emoji, no "🚀". States risk honestly, especially when a headline APR is misleading. Not financial advice.

**Product truths that must stay visible:**
- Every number is sourced (CoinGecko, DefiLlama, Meteora) and attributed; "Data by CoinGecko API" appears wherever CoinGecko data is shown.
- Headline LP APRs are not earnings; show net estimates after impermanent loss when known.
- The user always signs; the app never holds keys. Pasted wallets are view-only.

**Visual direction:** see docs/UI-PLAN.md (palette Abyss/Harbor/Tideline/Foam/Kelp/Coral, IBM Plex Sans + Mono for data, ledger table, idle-money sentence as the signature move, border-beam only on the sign card).
