// Known Solana liquid staking tokens. DefiLlama lists LST yields but not their mints,
// so we map project -> mint here. Only add mints that have been checked.

export interface Lst {
  symbol: string;
  mint: string;
  projects: string[]; // DefiLlama project slugs
}

export const LSTS: Lst[] = [
  { symbol: "JitoSOL", mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", projects: ["jito-liquid-staking"] },
  { symbol: "mSOL", mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", projects: ["marinade-liquid-staking"] },
  { symbol: "JupSOL", mint: "jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v", projects: ["jupiter-staked-sol"] },
  { symbol: "bSOL", mint: "bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1", projects: ["blazestake"] },
  { symbol: "INF", mint: "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm", projects: ["sanctum-infinity"] },
  { symbol: "hSOL", mint: "he1iusmfkpAdwvxLNGV8Y1iSbj4rUy6yMhEA3fotn9A", projects: ["helius-staked-sol"] },
  { symbol: "hyloSOL", mint: "hy1oXYgrBW6PVcJ4s6s2FKavRdwgWTXdfE69AxT7kPT", projects: ["hylo-lsts"] }, // Jupiter-verified, checked 2026-12-09
];

export function lstForProject(project: string): Lst | undefined {
  return LSTS.find((l) => l.projects.includes(project));
}

const STAKING_HINTS = ["staked-sol", "liquid-staking", "-lsts", "lst", "sanctum", "blazestake", "staking"];
export function isStakingProject(project: string) {
  return STAKING_HINTS.some((h) => project.includes(h));
}

const LENDING_HINTS = ["lend", "save", "marginfi", "project-0", "loopscale", "solend", "drift"];
export function isLendingProject(project: string) {
  return LENDING_HINTS.some((h) => project.includes(h));
}

const PROTOCOL_URLS: Record<string, string> = {
  "kamino-lend": "https://app.kamino.finance/",
  "kamino-liquidity": "https://app.kamino.finance/liquidity",
  "jupiter-lend": "https://jup.ag/lend",
  "meteora-dlmm": "https://app.meteora.ag/",
  "orca-dex": "https://www.orca.so/pools",
  save: "https://save.finance/",
  "jito-liquid-staking": "https://www.jito.network/staking/",
  "marinade-liquid-staking": "https://marinade.finance/",
  "sanctum-infinity": "https://app.sanctum.so/infinity",
};
export function protocolUrl(project: string): string | undefined {
  return PROTOCOL_URLS[project];
}
