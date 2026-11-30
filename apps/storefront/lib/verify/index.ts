import 'server-only';
import channelsFile from '@/data/verify/channels.json';
import tinNhiemMangFile from '@/data/verify/tin-nhiem-mang.json';
import { conversations } from '@/lib/conversations';
import { getCatalog } from '@/lib/data/catalog';
import { store } from '@/lib/data/store';
import { isLlmError, llm } from '@/lib/llm';
import type { Order } from '@/lib/types';
import { chatCheckIntent, extractClaims, type Claims } from './claims';
import { explainVerdict } from './explain';
import { checkClaims, officialChannels, trustRegistry, type OfficialChannels, type OrderCheck, type OrderFacts } from './rules';
import type { VerifyOutcome } from './view';

export * from './claims';
export * from './explain';
export * from './rules';
export * from './view';

/**
 * "Xác minh với chính chủ" for the app:
 *   1. claimsOf: what the pasted message claims (LLM, checked against the text; rules as fallback)
 *   2. checkClaims: fixed rules against the official channels, the shopper's orders and the policy
 *   3. explainVerdict: a few plain sentences about the verdict (LLM, checked; template as fallback)
 * The LLM never decides the verdict.
 */

export async function claimsOf(text: string, signal?: AbortSignal): Promise<Claims> {
  const { shop } = await getCatalog();
  return extractClaims(text, {
    llm: llm(),
    shopName: shop.name || null,
    signal,
    onFallback: (err) =>
      console.warn('[verify] claims from rules:', isLlmError(err) ? `${err.kind}${err.status ? ` ${err.status}` : ''}` : String(err).slice(0, 200)),
  });
}

/** In the chat: should this shopper message be verified (lib/verify/claims.ts chatCheckIntent)? */
export async function chatIntent(text: string): Promise<'verify' | 'offer' | null> {
  const { shop } = await getCatalog();
  return chatCheckIntent(text, { shopName: shop.name || null });
}

/** Sites certified by Tín Nhiệm Mạng (data/verify/tin-nhiem-mang.json, built by npm run build:tin-nhiem-mang). */
const certifiedSites = trustRegistry(tinNhiemMangFile as { domains: Record<string, string | null> });

/** The shop settings, the deployed site and data/verify/channels.json. */
export async function shopChannels(): Promise<OfficialChannels> {
  const { shop } = await getCatalog();
  return officialChannels({ shop, siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? null, extra: channelsFile as Partial<OfficialChannels> });
}

function factsOf(o: Order): OrderFacts {
  return {
    number: o.order_number,
    placedAt: o.created_at,
    cancelled: o.cancelled,
    financialStatus: o.financial_status,
    fulfillment: o.fulfillment_status === 'fulfilled' ? 'fulfilled' : o.fulfillment_status === 'partial' ? 'partial' : 'unfulfilled',
    paymentMethod: o.payment_method,
    // The store keeps money in subunits (×100).
    totalVnd: Math.round(o.total_price / 100),
    shippingVnd: Math.round(o.shipping_price / 100),
  };
}

/**
 * The orders a message names, as far as this shopper may see them: their own
 * (signed in) or the ones placed with the email they gave. Anyone else's order
 * and a number that does not exist give the same answer, so the check can't be
 * used to learn which orders exist.
 */
async function lookUpOrders(numbers: number[], who: { customerId: number | null; email: string | null }): Promise<Map<number, OrderCheck>> {
  const out = new Map<number, OrderCheck>();
  if (!who.customerId && !who.email) return out;
  const s = await store();
  for (const n of numbers.slice(0, 3)) {
    const o = await s.findOrderByNumber(n);
    const mine = !!o && ((!!who.customerId && o.customer_id === who.customerId) || (!!who.email && o.email.trim().toLowerCase() === who.email));
    out.set(n, mine && o ? { status: 'verified', facts: factsOf(o) } : { status: 'not_found' });
  }
  return out;
}

/** The accounts on the warning list: approved decoy evidence (lib/conversations/store.ts reported()). */
function reportedAccounts(numbers: string[]): Map<string, { reports: number; since: string }> {
  const out = new Map<string, { reports: number; since: string }>();
  if (!numbers.length) return out;
  try {
    const store = conversations();
    for (const n of numbers.slice(0, 5)) {
      const r = store.reported('bank_account', n);
      if (r) out.set(n, { reports: r.reports, since: r.firstAt });
    }
  } catch (err) {
    console.warn('[verify] warning list unavailable:', err instanceof Error ? err.message : err);
  }
  return out;
}

/** Throws MessageInputError for an empty or over-long message. */
export async function verifyMessage(
  text: string,
  opts: { customerId: number | null; email?: string | null; signal?: AbortSignal },
): Promise<VerifyOutcome> {
  const [claims, channels] = await Promise.all([claimsOf(text, opts.signal), shopChannels()]);
  const orders = await lookUpOrders(claims.orderNumbers, { customerId: opts.customerId, email: opts.email?.trim().toLowerCase() || null });
  const result = checkClaims(claims, { channels, orders, reported: reportedAccounts(claims.bankAccounts.map((a) => a.number)), certified: certifiedSites, text });
  const explanation = await explainVerdict(result, {
    llm: llm(),
    channels,
    // The LLM just failed on step 1: don't make the shopper wait for it again.
    skipLlm: claims.source === 'rules',
    signal: opts.signal,
    onFallback: (reason) => console.warn('[verify] explanation from template:', reason),
  });
  return { claims, result, explanation };
}
