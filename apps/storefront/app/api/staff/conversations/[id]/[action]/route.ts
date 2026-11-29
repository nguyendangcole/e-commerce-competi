import { after, type NextRequest } from 'next/server';
import { briefConversation, briefInBackground, briefStale } from '@/lib/brief';
import { conversations } from '@/lib/conversations';
import { fail, ok, ownershipFailure, requireStaff, sameOrigin } from '@/lib/conversations/http';
import { staffConversation } from '@/lib/conversations/views';
import { handToDecoy } from '@/lib/decoy';
import { rateLimited } from '@/lib/rate-limit';
import { checkHandled } from '@/lib/verify/view';

export const dynamic = 'force-dynamic';

/**
 * POST /api/staff/conversations/<id>/<action>
 *
 *   take-over  { version }  → { conversation }   the AI stops talking to the shopper;
 *                                                 a suspicious message check counts as handled
 *   reply      { body }     → { conversation, message }   only the staff member who took it
 *   hand-back  { note? }    → { conversation }   the AI answers again
 *   brief      {}           → { conversation }   rewrite the briefing card (meta.brief, lib/brief)
 *   decoy      {}           → { conversation, decoy }   "giao cho mồi nhử": the shopper's scam
 *                                                 message goes to a new decoy conversation (lib/decoy)
 *
 * `version` is the conversation version the staff member was looking at, so
 * two people can't take the same conversation (409 conflict).
 *
 * Errors: 400 invalid, 401 unauthorized, 403 forbidden, 404 not_found | unknown_action,
 * 409 conflict, 413 too_large, 429 rate_limited.
 */
const MAX_BODY = 16 * 1024;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; action: string }> }) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request refused.');
  const auth = await requireStaff();
  if ('response' in auth) return auth.response;
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return fail(413, 'too_large', 'That message is too long.');
  const wait = rateLimited('staff-actions', auth.staff, 120, 60_000);
  if (wait) return fail(429, 'rate_limited', 'Too many requests — try again in a moment.', { 'Retry-After': String(wait) });

  const { id, action } = await params;
  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const store = conversations();
  const conversationId = id.slice(0, 64);

  try {
    switch (action) {
      case 'take-over': {
        const version = typeof body.version === 'number' && Number.isInteger(body.version) ? body.version : undefined;
        const taken = store.takeOver(conversationId, auth.staff, version);
        // Out of "Tin đáng ngờ": a person is on it now (lib/verify/view.ts).
        const seen = taken.meta.check ? store.updateMeta(taken.id, (m) => ({ ...m, check: checkHandled(m.check, auth.staff, new Date().toISOString()) })) : taken;
        // The card, if the chat moved on since it was written (or there is none yet).
        const last = store.messages(taken.id, { audience: 'staff', limit: 500 }).at(-1)?.id ?? 0;
        if (taken.channel === 'shop' && briefStale(seen, last)) after(() => briefInBackground(taken.id));
        return ok({ conversation: staffConversation(seen) });
      }
      case 'reply': {
        const message = store.addStaffMessage(conversationId, auth.staff, typeof body.body === 'string' ? body.body : '');
        return ok({ conversation: staffConversation(store.get(conversationId)!), message });
      }
      case 'hand-back': {
        const note = typeof body.note === 'string' ? body.note : '';
        return ok({ conversation: staffConversation(store.handBack(conversationId, auth.staff, note)) });
      }
      case 'brief': {
        if (rateLimited('staff-brief', auth.staff, 20, 60_000)) return fail(429, 'rate_limited', 'Too many requests — try again in a moment.');
        const c = await briefConversation(conversationId, { signal: req.signal });
        if (!c) return fail(400, 'invalid', 'Chưa có gì để tóm tắt.');
        return ok({ conversation: staffConversation(c) });
      }
      case 'decoy': {
        if (rateLimited('staff-decoy', auth.staff, 10, 60_000)) return fail(429, 'rate_limited', 'Too many requests — try again in a moment.');
        const { decoy, shop } = await handToDecoy(conversationId, auth.staff, req.signal);
        return ok({ conversation: staffConversation(shop), decoy: staffConversation(decoy) });
      }
      default:
        return fail(404, 'unknown_action', `Unknown action: ${action}.`);
    }
  } catch (err) {
    return ownershipFailure(err);
  }
}
