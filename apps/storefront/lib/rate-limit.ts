import 'server-only';
import type { NextRequest } from 'next/server';

/**
 * In-memory sliding-window rate limits, per server instance — enough to stop a
 * runaway client or someone guessing order numbers, not a distributed quota.
 */
const buckets = new Map<string, Map<string, number[]>>();

/** Seconds to wait when `key` has used up `limit` hits in `windowMs`, else 0 (and the hit is counted). */
export function rateLimited(bucket: string, key: string, limit: number, windowMs: number): number {
  let hits = buckets.get(bucket);
  if (!hits) buckets.set(bucket, (hits = new Map()));
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return Math.ceil((windowMs - (now - recent[0])) / 1000);
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, times] of hits) if (now - times[times.length - 1] > windowMs) hits.delete(k);
  return 0;
}

export function clientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0].trim() || req.headers.get('x-real-ip') || 'local';
}
