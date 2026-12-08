// Risk scoring. Each factor adds points (0 = safe, 100 = very risky) with a plain-language reason.
// Inputs come mostly from CoinGecko (token security, pool liquidity and volatility).

import { getTokenSecurity } from "@/lib/data/coingecko";
import { MINTS } from "@/lib/config";
import type { Opportunity, RiskAssessment, RiskFactor, RiskLevel, Source, TokenSecurity } from "@/lib/types";

const BLUE_CHIP = new Set<string>([MINTS.SOL, MINTS.USDC, MINTS.USDT]);

export function levelFor(score: number): RiskLevel {
  if (score < 15) return "very-low";
  if (score < 30) return "low";
  if (score < 50) return "medium";
  if (score < 70) return "high";
  return "very-high";
}

/** Token-level risk from CoinGecko token info. */
export function tokenFactors(sec: TokenSecurity | null, symbol: string): RiskFactor[] {
  if (!sec) return [];
  const f: RiskFactor[] = [];
  if (sec.mintAuthority && sec.mintAuthority !== "no")
    f.push({ label: `${symbol}: mint authority live`, impact: 20, detail: "New tokens can still be minted, diluting holders." });
  if (sec.freezeAuthority && sec.freezeAuthority !== "no" && !BLUE_CHIP.has(sec.mint))
    f.push({ label: `${symbol}: freeze authority live`, impact: 10, detail: "The issuer can freeze token accounts." });
  if (sec.isHoneypot === true) f.push({ label: `${symbol}: honeypot flag`, impact: 60, detail: "CoinGecko flags this token as a possible honeypot." });
  if (sec.top10Pct !== null && sec.top10Pct > 50)
    f.push({ label: `${symbol}: concentrated holders`, impact: sec.top10Pct > 75 ? 20 : 10, detail: `Top 10 holders own ${sec.top10Pct.toFixed(1)}% of supply.` });
  if (sec.gtScore !== null && sec.gtScore < 40)
    f.push({ label: `${symbol}: low GT score`, impact: 15, detail: `CoinGecko GT score is ${sec.gtScore.toFixed(0)}/100.` });
  return f;
}

/** Strategy- and pool-level risk. */
export function strategyFactors(opp: Opportunity): RiskFactor[] {
  const f: RiskFactor[] = [];
  if (opp.kind === "lp") {
    const blueChipPair = BLUE_CHIP.has(opp.depositMint) && opp.pairMint !== undefined && BLUE_CHIP.has(opp.pairMint);
    f.push({
      label: "LP: impermanent loss",
      impact: blueChipPair ? 20 : 30,
      detail: "Price moves between the two tokens can cost more than the fees earned.",
    });
    if (opp.protocol === "meteora-dlmm" || /concentrated|clmm|whirlpool|orca/i.test(opp.name + opp.protocol))
      f.push({
        label: "Concentrated liquidity",
        impact: 10,
        detail: "Earns fees only while price stays in your range; needs monitoring and rebalancing.",
      });
  }
  if (opp.kind === "vault") f.push({ label: "Strategy vault", impact: 30, detail: "Returns depend on an active trading, credit or RWA strategy run by a third party, usually through a separate token." });
  if (opp.kind === "lend") f.push({ label: "Lending", impact: 5, detail: "Smart-contract and bad-debt risk of the lending market." });
  if (opp.kind === "stake") f.push({ label: "Liquid staking", impact: 5, detail: "Smart-contract risk and small depeg risk of the staking token." });

  if (opp.tvlUsd < 250_000) f.push({ label: "Very small pool", impact: 25, detail: `Only $${Math.round(opp.tvlUsd).toLocaleString()} deposited.` });
  else if (opp.tvlUsd < 2_000_000) f.push({ label: "Small pool", impact: 10, detail: `$${(opp.tvlUsd / 1e6).toFixed(2)}M deposited.` });

  if (opp.apyMean30d !== null && opp.apyMean30d > 0 && opp.apy > opp.apyMean30d * 2 && opp.apy > 10)
    f.push({ label: "APY spike", impact: 10, detail: `Today's ${opp.apy.toFixed(1)}% is more than twice the 30-day average of ${opp.apyMean30d.toFixed(1)}%.` });
  if (opp.apy > 100) f.push({ label: "Extreme APY", impact: 10, detail: "APYs above 100% rarely last; treat as a snapshot." });
  if (opp.apyReward && opp.apyReward > opp.apy * 0.5)
    f.push({ label: "Mostly reward-token yield", impact: 10, detail: "Over half the yield is paid in reward tokens whose price can fall." });
  return f;
}

export function assess(factors: RiskFactor[]): RiskAssessment {
  const score = Math.min(100, factors.reduce((s, f) => s + f.impact, 0));
  return { score, level: levelFor(score), factors };
}

/** Full assessment for one opportunity, fetching CoinGecko token security for non-blue-chip tokens. */
export async function assessOpportunity(opp: Opportunity): Promise<{ risk: RiskAssessment; sources: Source[] }> {
  const factors = strategyFactors(opp);
  const sources: Source[] = [];
  const mints = [opp.depositMint, opp.pairMint].filter((m): m is string => !!m && !BLUE_CHIP.has(m));
  const secs = await Promise.all(mints.map((m) => getTokenSecurity(m).catch(() => null)));
  secs.forEach((sec, i) => {
    if (!sec) return;
    sources.push(sec.source);
    const sym = mints[i] === opp.depositMint ? opp.depositSymbol : opp.pairSymbol ?? "pair";
    factors.push(...tokenFactors(sec, sym));
  });
  return { risk: assess(factors), sources };
}

/** Quick assessment without network calls (used for ranking long lists). */
export function quickAssess(opp: Opportunity): RiskAssessment {
  return assess(strategyFactors(opp));
}
