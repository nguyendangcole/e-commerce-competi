import { NextResponse, type NextRequest } from 'next/server';
import { sessionCustomerId } from '@/lib/auth';
import { conversations } from '@/lib/conversations';
import { clientIp, rateLimited } from '@/lib/rate-limit';
import { MessageInputError, recordCheck, verifyMessage, verifyView, type VerifyOutcome } from '@/lib/verify';

export const dynamic = 'force-dynamic';

/**
 * POST /api/verify — "Xác minh với chính chủ": is this message really from the shop?
 *
 *   { message: string, email?: string, conversation_id?: string }
 *     message          the text the shopper received (≤ 3000 characters)
 *     email            the email of their order, to check an order number without signing in
 *     conversation_id  the chat it was checked from (the assistant's "Kiểm tra tin nhắn lạ"
 *                      card): the result is left there for staff only (a note, and
 *                      `meta.check` for the console's "Tin đáng ngờ")
 *
 * → 200 {
 *     verdict: "scam" | "suspicious" | "consistent" | "unknown", label,
 *     headline, findings: [{ rule, level, text, quote, basis }], advice: string[],
 *     explanation: { text, source: "llm" | "template" }   (show as plain text: never turn it into links)
 *     claims: { claimedSender, topic, orderNumbers, amounts, links, phones, bankAccounts, requests, urgency },
 *     source: "llm" | "rules"   (rules: the LLM was unavailable, the regex rules read the message)
 *     message: the checked text, echoed for the chat's card
 *   }
 * (lib/verify/view.ts)
 *
 * Orders are only checked for the signed-in shopper's own orders, or with the
 * order's email (lib/verify/index.ts). The verdict comes from fixed rules
 * (lib/verify/rules.ts), never from the LLM.
 *
 * Errors: { error: { code, message } } with 400 empty | too_long | invalid_email | invalid_body,
 * 413 too_large, 429 rate_limited, 503 unavailable.
 */

const MAX_BODY = 16 * 1024;
const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 60_000;

function fail(status: number, code: string, message: string, headers?: Record<string, string>) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

export async function POST(req: NextRequest) {
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return fail(413, 'too_large', 'Tin nhắn quá dài.');
  const wait = rateLimited('verify', clientIp(req), RATE_LIMIT, RATE_WINDOW_MS);
  if (wait) return fail(429, 'rate_limited', 'Bạn kiểm tra hơi nhiều, thử lại sau ít phút nhé.', { 'Retry-After': String(wait) });

  let body: { message?: unknown; email?: unknown; conversation_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail(400, 'invalid_body', 'Gửi JSON dạng { "message": "…" }.');
  }
  const message = typeof body?.message === 'string' ? body.message : '';
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase().slice(0, 200) : '';
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(400, 'invalid_email', 'Email chưa đúng.');

  try {
    const outcome = await verifyMessage(message, { customerId: await sessionCustomerId(), email: email || null, signal: req.signal });
    const checked = message.normalize('NFC').trim();
    noteInConversation(typeof body?.conversation_id === 'string' ? body.conversation_id.trim().slice(0, 64) : '', outcome, checked);
    return NextResponse.json(verifyView(outcome, { message: checked }), { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (err instanceof MessageInputError) return fail(400, err.code, err.message);
    if (req.signal.aborted) return fail(499, 'aborted', 'Đã hủy.');
    console.error('[verify] failed:', err instanceof Error ? err.message : err);
    return fail(503, 'unavailable', 'Chưa kiểm tra được lúc này, bạn thử lại sau nhé.');
  }
}

/**
 * Leaves the result in the shopper's chat for staff (never shown to the shopper).
 * Whoever owns the chat, so a person who has taken over sees what was checked.
 */
function noteInConversation(id: string, outcome: VerifyOutcome, message: string) {
  if (!id) return;
  try {
    const store = conversations();
    const c = store.get(id);
    if (!c || c.channel !== 'shop') return;
    recordCheck(store, id, outcome, { via: 'tool', message });
  } catch (err) {
    console.warn('[verify] note not saved:', err instanceof Error ? err.message : err);
  }
}
