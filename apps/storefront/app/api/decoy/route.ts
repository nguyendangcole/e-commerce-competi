import type { NextRequest } from 'next/server';
import { conversations } from '@/lib/conversations';
import { fail, ok } from '@/lib/conversations/http';
import { decoyChannelConversation, decoyChannelMessage } from '@/lib/conversations/views';
import { MAX_SCAMMER_CHARS, PERSONA, startDecoy } from '@/lib/decoy';
import { clientIp, rateLimited } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * POST /api/decoy  { message? } → { conversation, messages }
 *
 * Starts a session on the simulation channel (/mo-phong): the visitor plays a
 * scammer, the decoy AI plays the victim (lib/decoy). With `message`, that is
 * the scammer's first message and the reply comes with the answer.
 * Staff hand a shopper's scam message over with
 * POST /api/staff/conversations/<id>/decoy instead.
 *
 * Errors: 400 too_long, 429 rate_limited, 503 unavailable.
 */
export async function POST(req: NextRequest) {
  const wait = rateLimited('decoy-start', clientIp(req), 6, 10 * 60_000);
  if (wait) return fail(429, 'rate_limited', 'Bạn mở hơi nhiều phiên, thử lại sau ít phút nhé.', { 'Retry-After': String(wait) });
  const body = ((await req.json().catch(() => null)) ?? {}) as { message?: unknown };
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (message.length > MAX_SCAMMER_CHARS) return fail(400, 'too_long', `Tin nhắn dài quá ${MAX_SCAMMER_CHARS} ký tự.`);
  try {
    const { conversation, replies } = await startDecoy({ startedBy: 'simulation', firstMessage: message || null, signal: req.signal });
    const messages = conversations().messages(conversation.id, { audience: 'staff' }).map(decoyChannelMessage).filter(Boolean);
    return ok({ conversation: decoyChannelConversation(conversation, PERSONA.name), messages, reply_ids: replies.map((m) => m.id) }, 201);
  } catch (err) {
    if (req.signal.aborted) return fail(499, 'aborted', 'Đã hủy.');
    console.error('[decoy] start failed:', err instanceof Error ? err.message : err);
    return fail(503, 'unavailable', 'Chưa mở được phiên mô phỏng, bạn thử lại nhé.');
  }
}
