// Small fetch helper with an in-memory TTL cache (server-side only).

type Entry = { at: number; value: unknown };
const cache = new Map<string, Entry>();

export class HttpError extends Error {
  constructor(public status: number, public url: string, body: string) {
    super(`HTTP ${status} for ${url}: ${body.slice(0, 200)}`);
  }
}

export async function getJson<T>(
  url: string,
  opts: { headers?: Record<string, string>; ttlMs?: number; cacheKey?: string } = {},
): Promise<T> {
  const key = opts.cacheKey ?? url;
  const ttl = opts.ttlMs ?? 60_000;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value as T;

  const res = await fetch(url, {
    headers: { accept: "application/json", ...(opts.headers ?? {}) },
    cache: "no-store",
  });
  if (!res.ok) throw new HttpError(res.status, key, await res.text());
  const value = (await res.json()) as T;
  cache.set(key, { at: Date.now(), value });
  return value;
}

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export const now = () => new Date().toISOString();
