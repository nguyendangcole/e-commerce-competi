import type { NextRequest } from 'next/server';
import { conversations, isOwnershipError } from '@/lib/conversations';
import { fail, ok } from '@/lib/conversations/http';
import { decoyChannelConversation, decoyChannelMessage } from '@/lib/conversations/views';
import { decoyTurn, MAX_SCAMMER_CHARS, PERSONA } from '@/lib/decoy';
import { clientIp, rateLimited } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * The scammer's side of a decoy conversation (the simulation page /mo-phong).
 *
 *   GET  /api/decoy/<id>?after=<message id> → { conversation, messages }
 *   POST /api/decoy/<id>  { message }       → { conversation, messages, handed_over, dropped }
 *
 * POST stores the scammer's message and returns cô Tư's reply with it (1 to 3
 * short messages, in order), unless a staff member owns the conversation (then
 * they answer, and their messages arrive by GET, shown as cô Tư's). Notes and
 * evidence are never served here.
 *
 * Errors: 400 empty | too_long, 404 not_found, 409 limit, 429 rate_limited, 503 unavailable.
 */
function load(id: string) {
  const store = conversations();
  const c = store.get(id.slice(0, 64));
  return c && c.channel === 'decoy' ? { store, c } : null;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const wait = rateLimited('decoy-poll', clientIp(req), 120, 60_000);
  if (wait) return fail(429, 'rate_limited', 'Too many requests.', { 'Retry-After': String(wait) });
  const found = load((await params).id);
  if (!found) return fail(404, 'not_found', 'Không có phiên mô phỏng này.');
  const after = Number(req.nextUrl.searchParams.get('after')) || 0;
  const messages = found.store.messages(found.c.id, { after, audience: 'staff' }).map(decoyChannelMessage).filter(Boolean);
  return ok({ conversation: decoyChannelConversation(found.c, PERSONA.name), messages });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const wait = rateLimited('decoy', clientIp(req), 20, 60_000);
  if (wait) return fail(429, 'rate_limited', 'Bạn nhắn hơi nhanh, chờ chút nhé.', { 'Retry-After': String(wait) });
  const found = load((await params).id);
  if (!found) return fail(404, 'not_found', 'Không có phiên mô phỏng này.');
  const body = ((await req.json().catch(() => null)) ?? {}) as { message?: unknown };
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) return fail(400, 'empty', 'Nhập tin nhắn.');
  if (message.length > MAX_SCAMMER_CHARS) return fail(400, 'too_long', `Tin nhắn dài quá ${MAX_SCAMMER_CHARS} ký tự.`);
  try {
    const t = await decoyTurn(found.c.id, message, { signal: req.signal });
    const messages = [t.scammerMessage, ...t.replies].map(decoyChannelMessage).filter(Boolean);
    return ok({ conversation: decoyChannelConversation(t.conversation, PERSONA.name), messages, handed_over: t.replies.length === 0, dropped: t.dropped });
  } catch (err) {
    if (err instanceof Error && err.name === 'DecoyLimitError') return fail(409, 'limit', err.message);
    if (isOwnershipError(err)) return fail(404, 'not_found', 'Không có phiên mô phỏng này.');
    if (req.signal.aborted) return fail(499, 'aborted', 'Đã hủy.');
    console.error('[decoy] turn failed:', err instanceof Error ? err.message : err);
    return fail(503, 'unavailable', 'Chưa gửi được, bạn thử lại nhé.');
  }
}
