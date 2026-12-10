// News-aware, not news-driven: CoinGecko headlines become event flags (a guardrail), and pool order flow is shown
// as context. Neither picks a direction on its own, because neither has history we can test against.

import Anthropic from "@anthropic-ai/sdk";
import { getCoinId, getCoinNews, getPoolFlow, type FlowWindow, type NewsItem } from "@/lib/data/coingecko";
import { now } from "@/lib/data/http";
import type { Source } from "@/lib/types";

const FRESH_HOURS = 72;
const MODEL = process.env.ANTHROPIC_FAST_MODEL ?? "claude-haiku-5-5";

export type EventType = "scheduled_high_impact" | "exploit_or_depeg" | "delisting" | "listing" | "routine";
export type Verdict = "block" | "widen" | "none";

/** CoinGecko maps some mints to a wrapper coin with no news; use the underlying coin. */
const COIN_ID_OVERRIDES: Record<string, string> = {
  So11111111111111111111111111111111111111112: "solana",
};

export interface TaggedHeadline {
  title: string;
  source: string;
  postedAt: string;
  url: string;
  hoursAgo: number;
  type: EventType;
  /** True when the headline's subject is the token itself, not another project that uses it. */
  aboutToken: boolean;
  why: string;
}

export interface TokenNews {
  mint: string;
  symbol: string;
  coinId: string | null;
  /** Fresh headlines (≤72h) with an event tag. Empty when CoinGecko has nothing recent. */
  headlines: TaggedHeadline[];
  /** Newest headline age in hours, fresh or not (null when there's no news at all). */
  newestHours: number | null;
  verdict: Verdict;
  note: string;
}

export interface TokenContext {
  tokens: TokenNews[];
  flow: Record<"h1" | "h6" | "h24", FlowWindow> | null;
  verdict: Verdict;
  /** Human sentences for the preview: why we block, widen, or change nothing. */
  notes: string[];
  sources: Source[];
}

const cache = new Map<string, { at: number; value: TokenNews }>();

let client: Anthropic | null = null;

/** Tag headlines with Claude. Forced tool use gives structured output. */
async function tag(symbol: string, items: NewsItem[]): Promise<{ type: EventType; aboutToken: boolean; why: string }[]> {
  client ??= new Anthropic();
  const list = items.map((n, i) => `${i}. [${n.postedAt}] ${n.title} (${n.source})`).join("\n");
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    tool_choice: { type: "tool", name: "tag_events" },
    tools: [
      {
        name: "tag_events",
        description: "Record an event type for every headline, in order.",
        input_schema: {
          type: "object",
          properties: {
            tags: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  index: { type: "integer" },
                  type: { type: "string", enum: ["scheduled_high_impact", "exploit_or_depeg", "delisting", "listing", "routine"] },
                  about_token: {
                    type: "boolean",
                    description: `True only if the event happens to ${symbol} itself (its issuer, its network, its peg, its listing), or is a market-wide macro event. False when another project, pair or protocol merely uses, holds or trades against ${symbol}.`,
                  },
                  why: { type: "string", description: "Under 15 words." },
                },
                required: ["index", "type", "about_token", "why"],
              },
            },
          },
          required: ["tags"],
        },
      },
    ],
    messages: [
      {
        role: "user",
        content: `Tag each headline about ${symbol} by the kind of event it reports, for someone deciding how wide a liquidity range to set.

- scheduled_high_impact: a dated event in the next few days likely to move ${symbol}'s price sharply (central-bank rate decision, large token unlock, ETF ruling, major network upgrade or vote).
- exploit_or_depeg: a hack, exploit, insolvency, or a pegged or staked ${symbol} trading away from its peg. Only if it is about ${symbol} itself or the protocol behind it.
- delisting: ${symbol} being delisted or halted on a major venue.
- listing: ${symbol} itself newly listed on a major venue (a new pair quoted in ${symbol} is not a ${symbol} listing).
- routine: price commentary, predictions, roundups, partnerships, fundraising, anything else.

Opinion and price predictions are routine. When unsure, use routine. A hack of some other protocol where ${symbol} was stolen is about that protocol, not ${symbol}: set about_token false.

${list}`,
      },
    ],
  });
  const block = res.content.find((b) => b.type === "tool_use");
  const tags = ((block?.type === "tool_use" ? block.input : {}) as { tags?: { index: number; type: EventType; about_token?: boolean; why: string }[] }).tags ?? [];
  return items.map((_, i) => {
    const t = tags.find((x) => x.index === i);
    return { type: t?.type ?? "routine", aboutToken: t?.about_token === true, why: t?.why ?? "" };
  });
}

async function newsFor(mint: string, symbol: string): Promise<{ news: TokenNews; sources: Source[] }> {
  const hit = cache.get(mint);
  if (hit && Date.now() - hit.at < 15 * 60_000) return { news: hit.value, sources: [] };
  const coinId = COIN_ID_OVERRIDES[mint] ?? (await getCoinId(mint));
  const sources: Source[] = [];
  if (!coinId) {
    const value: TokenNews = { mint, symbol, coinId, headlines: [], newestHours: null, verdict: "none", note: `CoinGecko doesn't list news for ${symbol}.` };
    cache.set(mint, { at: Date.now(), value });
    return { news: value, sources };
  }
  const { news, source } = await getCoinNews(coinId);
  sources.push(source);
  const hoursAgo = (n: NewsItem) => (Date.now() - Date.parse(n.postedAt)) / 3_600_000;
  const fresh = news.filter((n) => hoursAgo(n) <= FRESH_HOURS);
  const newestHours = news.length ? Math.min(...news.map(hoursAgo)) : null;
  let headlines: TaggedHeadline[] = [];
  if (fresh.length) {
    const tags = await tag(symbol, fresh).catch(() => fresh.map(() => ({ type: "routine" as EventType, aboutToken: false, why: "Couldn't tag (model unavailable)." })));
    headlines = fresh.map((n, i) => ({ ...n, hoursAgo: Math.round(hoursAgo(n)), ...tags[i] }));
    sources.push({ provider: "CoinGecko", endpoint: "/news (tagged by Claude)", fetchedAt: now() });
  }
  const has = (t: EventType) => headlines.filter((h) => h.type === t && h.aboutToken);
  const blockers = [...has("exploit_or_depeg"), ...has("delisting")];
  const wideners = [...has("scheduled_high_impact"), ...has("listing")];
  const verdict: Verdict = blockers.length ? "block" : wideners.length ? "widen" : "none";
  const note =
    verdict === "block"
      ? `${symbol}: "${blockers[0].title}" (${blockers[0].source}, ${blockers[0].hoursAgo}h ago). ${blockers[0].why}`
      : verdict === "widen"
        ? `${symbol}: "${wideners[0].title}" (${wideners[0].hoursAgo}h ago). Expect a bigger move than usual.`
        : !news.length
          ? `No CoinGecko news for ${symbol}.`
          : !fresh.length
            ? `No ${symbol} news in the last ${FRESH_HOURS} hours (newest is ${Math.round((newestHours ?? 0) / 24)} days old).`
            : `${fresh.length} recent ${symbol} headline${fresh.length > 1 ? "s" : ""}, none a high-impact event.`;
  const value: TokenNews = { mint, symbol, coinId, headlines, newestHours, verdict, note };
  cache.set(mint, { at: Date.now(), value });
  return { news: value, sources };
}

/** News for each token of a pair, plus the pool's order flow. Never throws: missing data is reported, not fatal. */
export async function getTokenContext(tokens: { mint: string; symbol: string }[], pool?: string): Promise<TokenContext> {
  const [newsResults, flowResult] = await Promise.all([
    Promise.all(tokens.map((t) => newsFor(t.mint, t.symbol).catch(() => null))),
    pool ? getPoolFlow(pool).catch(() => null) : Promise.resolve(null),
  ]);
  const ok = newsResults.filter((x): x is NonNullable<typeof x> => !!x);
  const verdict: Verdict = ok.some((x) => x.news.verdict === "block") ? "block" : ok.some((x) => x.news.verdict === "widen") ? "widen" : "none";
  const notes = ok.map((x) => x.news.note);
  if (ok.length < tokens.length) notes.push("Couldn't load news for every token; no news-based adjustments for those.");
  return {
    tokens: ok.map((x) => x.news),
    flow: flowResult?.flow ?? null,
    verdict,
    notes,
    sources: [...ok.flatMap((x) => x.sources), ...(flowResult ? [flowResult.source] : [])],
  };
}

/** One line on order flow, clearly context rather than a forecast. */
export function describeFlow(flow: TokenContext["flow"], baseSymbol: string): string | null {
  if (!flow) return null;
  const d = flow.h24;
  const chg = d.priceChangePct === null ? "" : `, price ${d.priceChangePct >= 0 ? "+" : ""}${d.priceChangePct.toFixed(1)}%`;
  return `Last 24h in this pool: ${d.buyers} wallets bought ${baseSymbol}, ${d.sellers} sold${chg}. Context, not a forecast.`;
}
