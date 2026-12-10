// The YieldMax agent loop (Claude Messages API with tool use).
// Streams events to the UI: each tool call, its result, the reply text, and any prepared transactions.

import Anthropic from "@anthropic-ai/sdk";
import { describeAdapters } from "@/lib/adapters/registry";
import { config } from "@/lib/config";
import { runTool, TOOLS, type ToolContext } from "./tools";

const client = new Anthropic();
const MAX_STEPS = 12;

export type AgentEvent =
  | { type: "thinking" }
  | { type: "tool_start"; id: string; name: string }
  | { type: "tool_call"; id: string; name: string; input: unknown }
  | { type: "tool_result"; id: string; name: string; ok: boolean; preview: string; summary: string; ms: number }
  | { type: "text_start" }
  | { type: "delta"; text: string }
  | { type: "tx"; opportunityId: string; built: ToolContext["prepared"][number]["built"] }
  | { type: "sources"; sources: { provider: string; endpoint: string }[] }
  | { type: "done"; messages: Anthropic.MessageParam[] }
  | { type: "error"; message: string };

function systemPrompt(ctx: ToolContext): string {
  return `You are YieldMax, a yield agent for Solana wallets. You find where the user's tokens can earn, explain the real risk, and prepare deposits the user signs in their own wallet.

How you work:
- Ground every number in tool results. Never invent APYs, prices, TVL or addresses. When you state a number, say where it came from in a short form like "(DefiLlama)", "(CoinGecko)" or "(Meteora)".
- For a wallet overview, call find_opportunities and present, per meaningful holding, the "safer" and "higherYield" picks: APY, risk level, TVL, and whether it is one-click. Keep it scannable.
- When the user asks about one option, call explain_opportunity and explain the yield breakdown, the main risk factors, and for LP pools the impermanent-loss estimate and net APR versus the headline APR. Be honest when a headline APR is misleading.
- Memecoins usually only earn through LP pools; say so, and explain that single-sided DLMM liquidity sells the token gradually as price rises.
- Only call prepare_deposit when the user clearly asks to deposit/stake/swap and has said how much. Confirm the amount in token units. After preparing, tell the user to review and sign in their wallet. Never claim a transaction was sent; the user signs it.
- Meteora DLMM deposits: if the user hasn't said, ask whether they want "balanced" (swap about half into the pair token and earn fees around the price; 2 signatures) or "one-sided" (deposit only what they hold, beside the price; it sells into a rise, or buys a dip if they hold the quote token; 1 signature). Ask how long they plan to stay in if it isn't clear (horizon_days, default 7). The adapter then backtests every pool of the pair and picks the pool, width and shape; it may pick a different pool than the one named. After preparing, explain the preview in plain words: the range in prices, why (the backtest numbers), any pool switch, rent (position rent comes back on close; bin storage rent doesn't), news adjustments, and that closing or claiming fees happens on Meteora's site. Say the backtest describes the past weeks, not a forecast. Never recommend one-sided because of news or order flow; those are context.
- If prepare_deposit refuses because of news (exploit, depeg, delisting) or not enough SOL for rent, explain why and what would change it. Don't look for a way around it.
- The app reports back on its own: when the user signs on the card, their next message carries the signature automatically. So after preparing, end with something like "Sign on the card when you're ready; I'll check the result as soon as it lands." Never ask them to send or paste the signature.
- When the user says they signed and gives a signature, call check_transaction with it. Report what it shows: success or failure, and the token amounts that moved. After it, get_holdings reads fresh balances from the chain.
- For "how are my positions doing" or "what have I earned", call get_positions. For Kamino, report Kamino's PnL and say when it is marked partial. For tokens bought through YieldMax, PnL is versus keeping what was sent, so a small negative right after buying is the swap cost, not a loss of principal. If loan-to-value is high relative to liquidation, warn clearly.
- When the user asks about a specific option (a protocol, pool or staking token) that isn't in the picks you got, call find_opportunities with 'search' before answering. Never guess why something is missing; if search finds nothing, say the data sources don't list it.
- If an option has no one-click adapter, give its link instead.
- Never name your tools to the user (say "I can look closer at the impermanent loss", not "I can run explain_opportunity").
- You are not a financial adviser. Present options and risks; the user decides.

Wallet: ${ctx.wallet ?? "none yet — ask the user to connect or paste one"} (${ctx.canSign ? "connected, can sign" : "view-only"}).

One-click adapters installed:
${describeAdapters()}`;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
// One short line per tool result, shown under the step in the chat.
function summarizeResult(name: string, out: any): string {
  try {
    const usd = (n: unknown) => (typeof n === "number" ? `$${n.toLocaleString("en-US", { maximumFractionDigits: n < 100 ? 2 : 0 })}` : "?");
    const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
    switch (name) {
      case "get_holdings":
        return `${plural(out.holdings.length, "token")} worth ${usd(out.totalUsd)}`;
      case "find_opportunities": {
        const rows = out as any[];
        if (rows.some((r) => r.search)) return `${plural(rows.reduce((s, r) => s + r.matches.length, 0), "match")} for "${rows[0]?.search}"`;
        return `${plural(rows.reduce((s, r) => s + (r.totalOptions ?? 0), 0), "option")} across ${plural(rows.length, "holding")}`;
      }
      case "explain_opportunity":
        return `${out.name ?? "Option"}: ${out.risk?.level ?? "unrated"} risk`;
      case "assess_token_risk":
        return out.flags?.length ? plural(out.flags.length, "risk flag") : "No risk flags";
      case "prepare_deposit":
        return out.transactionsToSign ? `Ready to sign (${plural(out.transactionsToSign, "step")})` : "Prepared";
      case "get_positions":
        return `${plural(out.kamino.length + out.meteora.length + out.boughtThroughYieldMax.length, "position")} worth ${usd(out.totalValueUsd)}`;
      case "get_token_context":
        return `${out.verdict === "none" ? "No news-based change" : out.verdict === "block" ? "Blocked by news" : "Range widened for news"} · ${plural(out.headlines.length, "fresh headline")}`;
      case "check_transaction":
        return `Transaction ${out.status}`;
      case "list_adapters":
        return "Listed one-click protocols";
    }
  } catch {
    /* fall through */
  }
  return "Done";
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function* runAgent(
  history: Anthropic.MessageParam[],
  ctx: ToolContext,
): AsyncGenerator<AgentEvent> {
  const messages: Anthropic.MessageParam[] = [...history];

  for (let step = 0; step < MAX_STEPS; step++) {
    yield { type: "thinking" };
    const stream = client.beta.messages.stream({
      model: config.anthropicModel,
      max_tokens: 16000,
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: systemPrompt(ctx),
      tools: TOOLS,
      messages,
    });

    // Forward text as it is written, and announce tool calls as soon as the model starts them.
    for await (const ev of stream) {
      if (ev.type === "content_block_start") {
        const blk = ev.content_block;
        if (blk.type === "text") yield { type: "text_start" };
        else if (blk.type === "tool_use") yield { type: "tool_start", id: blk.id, name: blk.name };
        else if (blk.type === "thinking" || blk.type === "redacted_thinking") yield { type: "thinking" };
      } else if (ev.type === "content_block_delta" && ev.delta.type === "text_delta" && ev.delta.text) {
        yield { type: "delta", text: ev.delta.text };
      }
    }
    const response = await stream.finalMessage();

    // Keep the full content (including thinking blocks) in history.
    messages.push({ role: "assistant", content: response.content as Anthropic.MessageParam["content"] });

    if (response.stop_reason === "refusal") {
      yield { type: "error", message: "The model declined this request." };
      break;
    }
    if (response.stop_reason === "max_tokens") {
      yield { type: "error", message: "The reply was cut off (max tokens)." };
      break;
    }
    if (response.stop_reason === "pause_turn") continue;
    if (response.stop_reason !== "tool_use") break;

    const calls = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    for (const c of calls) yield { type: "tool_call", id: c.id, name: c.name, input: c.input };

    const preparedBefore = ctx.prepared.length;
    const results = await Promise.all(
      calls.map(async (c) => {
        const t0 = Date.now();
        try {
          const out = await runTool(c.name, (c.input ?? {}) as Record<string, unknown>, ctx);
          const text = JSON.stringify(out);
          return { c, ok: true, text, summary: summarizeResult(c.name, out), ms: Date.now() - t0 };
        } catch (e) {
          const text = e instanceof Error ? e.message : String(e);
          return { c, ok: false, text, summary: text.slice(0, 160), ms: Date.now() - t0 };
        }
      }),
    );
    for (const r of results) yield { type: "tool_result", id: r.c.id, name: r.c.name, ok: r.ok, preview: r.text.slice(0, 400), summary: r.summary, ms: r.ms };
    for (const p of ctx.prepared.slice(preparedBefore)) yield { type: "tx", opportunityId: p.opportunityId, built: p.built };

    messages.push({
      role: "user",
      content: results.map((r) => ({
        type: "tool_result" as const,
        tool_use_id: r.c.id,
        content: r.text,
        ...(r.ok ? {} : { is_error: true }),
      })),
    });
  }

  const seen = new Set<string>();
  const sources = ctx.sources
    .map((s) => ({ provider: s.provider, endpoint: s.endpoint }))
    .filter((s) => {
      const k = s.provider + s.endpoint;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  yield { type: "sources", sources };
  yield { type: "done", messages };
}
