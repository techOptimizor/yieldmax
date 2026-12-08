// Server-side configuration. Never import this from client components.

export const config = {
  coingecko: {
    apiKey: process.env.COINGECKO_API_KEY ?? "",
    // "pro" for paid keys (incl. the hackathon Analyst key), "demo" for free demo keys.
    plan: (process.env.COINGECKO_API_PLAN ?? "pro") as "pro" | "demo",
  },
  solanaRpcUrl: process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com",
  anthropicModel: process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5",
  /** Max USD value a single prepared deposit may move (safety rail). */
  maxDepositUsd: Number(process.env.MAX_DEPOSIT_USD ?? 5000),
};

export const MINTS = {
  SOL: "So11111111111111111111111111111111111111112", // wrapped SOL; native SOL is normalized to this
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
} as const;
