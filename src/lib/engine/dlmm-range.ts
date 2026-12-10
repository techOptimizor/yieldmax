// Choose a Meteora DLMM range by replaying the pool's own recent history (no guessing).
//
// For each candidate (width × shape) we replay every `horizon`-long window of the last ~3 weeks of hourly candles,
// starting a position centred on that moment's price, and measure:
// - fees: each hour's volume is spread over the bins it traded through; in each bin we earn
//   volume × fee × ours / (ours + other LPs'). Other LPs' liquidity is read by offset from the price, because most of
//   it is actively managed and follows the price.
// - versus holding: every bin is a range order at its price, so the position's end value is exact given the end price.
// Score = average (fees + versus holding), annualized. Guardrails: enough time in range, and a tolerable bad week.
//
// Pure function: no network. Prices are the pool's X priced in Y (the unit bins use).

export type RangeMode = "balanced" | "x-only" | "y-only";
export type Shape = "spot" | "curve" | "bidask";
export type WidthPref = "auto" | "narrow" | "default" | "wide";

export interface Candle {
  t: number;
  h: number;
  l: number;
  c: number;
  volumeUsd: number;
}

export interface RangeInputs {
  candles: Candle[]; // hourly, oldest first, X priced in Y
  binStep: number; // basis points per bin
  feeRate: number; // base fee as a fraction, e.g. 0.002
  /** Other LPs' liquidity in USD, by bin offset from the active bin. */
  profile: Map<number, number>;
  depositUsd: number;
  horizonHours: number;
  mode: RangeMode;
  width?: WidthPref;
  /** ≥ 1: multiply replayed moves by this, so a hotter market than the history picks wider ranges. */
  volScale?: number;
  /** Widen the chosen range one step (e.g. a scheduled high-impact event). */
  widen?: boolean;
}

export interface RangeStats {
  feeApr: number; // %
  vsHoldApr: number; // %, negative = worse than keeping the tokens
  netApr: number; // %
  inRangePct: number; // % of hours the price sat inside the range
  worstWeekPct: number; // 10th-percentile window result, % of deposit (not annualized)
}

export interface RangeCandidate {
  shape: Shape;
  /** Bin offsets from the active bin at deposit time, inclusive. */
  minOffset: number;
  maxOffset: number;
  bins: number;
  stats: RangeStats;
  passes: boolean;
}

export interface RangeChoice {
  best: RangeCandidate;
  alternatives: RangeCandidate[];
  windows: number;
  horizonHours: number;
  historyHours: number;
  /** Hourly realized volatility: last 24h vs the whole history. */
  vol: { recentPct: number; historyPct: number; scale: number };
  notes: string[];
}

export const MAX_BINS = 69; // one position transaction

const BALANCED_HALF_WIDTHS = [3, 6, 10, 15, 20, 25, 34]; // bins = 2w + 1
const ONE_SIDED_BINS = [5, 10, 15, 25, 35, 50, 69];
const SHAPES: Shape[] = ["spot", "curve", "bidask"];
const MIN_IN_RANGE = { balanced: 35, oneSided: 20 };
const WORST_WEEK_FLOOR = -8; // %

/** Share of the deposit in each bin offset. Curve favours bins near the price, BidAsk the far ones. */
export function weights(shape: Shape, minOffset: number, maxOffset: number): [number, number][] {
  const span = Math.max(Math.abs(minOffset), Math.abs(maxOffset), 1);
  const ks: number[] = [];
  for (let k = minOffset; k <= maxOffset; k++) ks.push(k);
  const raw = ks.map((k) => {
    const d = Math.abs(k) / span;
    return shape === "spot" ? 1 : shape === "curve" ? Math.exp(-((d * 2) ** 2)) : 0.15 + d;
  });
  const sum = raw.reduce((a, b) => a + b, 0);
  return ks.map((k, i) => [k, raw[i] / sum]);
}

function stdev(xs: number[]): number {
  if (xs.length < 2) return 0;
  return Math.sqrt(xs.reduce((s, x) => s + x * x, 0) / xs.length);
}

function candidates(mode: RangeMode, width: WidthPref): [number, number][] {
  const pick = <T,>(xs: T[]): T[] => {
    const third = Math.ceil(xs.length / 3);
    if (width === "narrow") return xs.slice(0, third);
    if (width === "wide") return xs.slice(-third);
    if (width === "default") return xs.slice(third - 1, xs.length - third + 1);
    return xs;
  };
  if (mode === "balanced") return pick(BALANCED_HALF_WIDTHS).map((w) => [-w, w]);
  // One-sided: the held token sits on its own side of the price. X is sold as the price rises; Y buys as it falls.
  return pick(ONE_SIDED_BINS).map((n) => (mode === "x-only" ? [0, n - 1] : [-(n - 1), 0]));
}

function replay(inp: RangeInputs, shape: Shape, minOffset: number, maxOffset: number, H: number, scale: number) {
  const { candles, binStep, feeRate, profile, depositUsd } = inp;
  const r = 1 + binStep / 10_000;
  const lnr = Math.log(r);
  const far = median([...profile.values()]);
  const wts = weights(shape, minOffset, maxOffset);
  const results: number[] = [];
  let fees = 0;
  let vsHold = 0;
  let inRange = 0;
  let n = 0;
  for (let s = 0; s + H < candles.length; s += 6) {
    const p0 = candles[s].c;
    // Offset of a price from the window's start price, in bins, with moves scaled by `scale`.
    const off = (p: number) => Math.round((scale * Math.log(p / p0)) / lnr);
    const share = new Map(wts.map(([k, f]) => [k, f * depositUsd]));
    let f = 0;
    let inr = 0;
    for (let h = s + 1; h <= s + H; h++) {
      const { h: hi, l: lo, c, volumeUsd } = candles[h];
      const bc = off(c);
      if (bc >= minOffset && bc <= maxOffset) inr++;
      const b0 = Math.min(off(lo), bc), b1 = Math.max(off(hi), bc);
      // Bins outside our range earn us nothing; skip them quickly.
      if (b1 < minOffset || b0 > maxOffset) continue;
      const per = (volumeUsd * feeRate) / (b1 - b0 + 1);
      for (let b = Math.max(b0, minOffset); b <= Math.min(b1, maxOffset); b++) {
        const ours = share.get(b) ?? 0;
        if (ours > 0) f += per * (ours / (ours + (profile.get(b - bc) ?? far)));
      }
    }
    // Versus holding, in units of the deposit. Bins above the price hold X, below hold Y, the active bin half each.
    const endRatio = Math.exp(scale * Math.log(candles[s + H].c / p0)); // pEnd / p0, scaled
    let pos = 0;
    let hold = 0;
    for (const [k, w] of wts) {
      const pb = r ** k; // bin price / p0
      const xPart = k > 0 ? w : k < 0 ? 0 : w / 2;
      const yPart = w - xPart;
      // X part: valued in Y at p0, amount = xPart. Converted to Y at pb if price ends above the bin.
      pos += endRatio >= pb ? xPart * pb : xPart * endRatio;
      // Y part: converted to X at pb if price ends below the bin.
      pos += endRatio <= pb ? (yPart / pb) * endRatio : yPart;
      hold += xPart * endRatio + yPart;
    }
    const feeFrac = f / depositUsd;
    const ilFrac = (pos - hold) / 1; // deposit = 1 in these units
    fees += feeFrac;
    vsHold += ilFrac;
    inRange += inr / H;
    results.push(feeFrac + ilFrac);
    n++;
  }
  results.sort((a, b) => a - b);
  const yr = 8760 / H;
  return {
    windows: n,
    stats: {
      feeApr: (fees / n) * yr * 100,
      vsHoldApr: (vsHold / n) * yr * 100,
      netApr: ((fees + vsHold) / n) * yr * 100,
      inRangePct: (inRange / n) * 100,
      worstWeekPct: (results[Math.floor(results.length * 0.1)] ?? 0) * 100,
    } satisfies RangeStats,
  };
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function chooseRange(inp: RangeInputs): RangeChoice {
  const notes: string[] = [];
  const { candles } = inp;
  if (candles.length < 72) throw new Error("Not enough price history for this pool to choose a range (need 3 days of hourly candles).");

  // Horizon: keep at least 2 days of start points so there are several windows to average.
  let H = Math.max(24, Math.round(inp.horizonHours));
  const maxH = candles.length - 48;
  if (H > maxH) {
    notes.push(`History covers ${Math.floor(candles.length / 24)} days, so the backtest uses ${Math.floor(maxH / 24)}-day windows instead of ${Math.round(H / 24)}.`);
    H = maxH;
  }

  // Volatility regime: if the last day moved more than usual, replay history at today's volatility.
  const rets = candles.slice(1).map((c, i) => Math.log(c.c / candles[i].c));
  const historyPct = stdev(rets) * 100;
  const recentPct = stdev(rets.slice(-24)) * 100;
  const scale = Math.max(inp.volScale ?? 1, historyPct > 0 ? Math.min(2.5, Math.max(1, recentPct / historyPct)) : 1);
  if (scale > 1.15) notes.push(`The last 24 hours moved ${scale.toFixed(1)}× more than the 3-week average, so history is replayed at today's volatility.`);

  // One unusual hour (a burst of trades into a thin pool) shouldn't dominate every window that contains it:
  // cap each hour's volume at the 99th percentile of the history.
  const vols = candles.map((c) => c.volumeUsd).sort((a, b) => a - b);
  const cap = vols[Math.floor(vols.length * 0.99)] ?? Infinity;
  if (candles.some((c) => c.volumeUsd > cap)) inp = { ...inp, candles: candles.map((c) => (c.volumeUsd > cap ? { ...c, volumeUsd: cap } : c)) };

  const oneSided = inp.mode !== "balanced";
  const minIn = oneSided ? MIN_IN_RANGE.oneSided : MIN_IN_RANGE.balanced;
  const all: RangeCandidate[] = [];
  let windows = 0;
  for (const [minOffset, maxOffset] of candidates(inp.mode, inp.width ?? "auto")) {
    for (const shape of SHAPES) {
      const { stats, windows: w } = replay(inp, shape, minOffset, maxOffset, H, scale);
      windows = w;
      const passes = stats.inRangePct >= minIn && stats.worstWeekPct >= WORST_WEEK_FLOOR;
      all.push({ shape, minOffset, maxOffset, bins: maxOffset - minOffset + 1, stats, passes });
    }
  }
  const passing = all.filter((c) => c.passes).sort((a, b) => b.stats.netApr - a.stats.netApr);
  let best: RangeCandidate;
  if (passing.length) best = passing[0];
  else {
    // Nothing met both guardrails: take the one with the mildest bad week, and say so.
    best = [...all].sort((a, b) => b.stats.worstWeekPct - a.stats.worstWeekPct)[0];
    notes.push(
      `No range met both guardrails (in range ≥ ${minIn}% of the time and a worst-10% week above ${WORST_WEEK_FLOOR}%); this is the one with the mildest bad week.`,
    );
  }

  if (inp.widen) {
    const wider = all
      .filter((c) => c.shape === best.shape && c.bins > best.bins)
      .sort((a, b) => a.bins - b.bins)[0];
    if (wider) {
      best = wider;
      notes.push("Widened one step because of a scheduled high-impact event.");
    }
  }

  const alternatives = (passing.length ? passing : all)
    .filter((c) => c !== best)
    .sort((a, b) => b.stats.netApr - a.stats.netApr)
    .slice(0, 3);
  return { best, alternatives, windows, horizonHours: H, historyHours: candles.length, vol: { recentPct, historyPct, scale }, notes };
}

/** Price (X in Y) at a bin offset from a reference price. */
export function priceAtOffset(price: number, binStep: number, offset: number): number {
  return price * (1 + binStep / 10_000) ** offset;
}
