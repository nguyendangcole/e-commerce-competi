import { after, NextResponse, type NextRequest } from 'next/server';
import { sessionCustomerId } from '@/lib/auth';
import { briefInBackground } from '@/lib/brief';
import { answer, parseProfile, type AssistantReply, type HistoryItem, type Profile } from '@/lib/assistant';
import { clientIp, rateLimited } from '@/lib/rate-limit';
import { kioskAuthorized, kioskEnabled, parseKioskChat, type KioskChat } from '@/lib/kiosk';
import { conversations, type Conversation, type ConversationStore, type ReplyTicket } from '@/lib/conversations';
import { HUMAN_REQUESTED_REPLY, storedInboundText, storedReplyText, wantsHuman } from '@/lib/conversations/handoff';
import { publicConversation } from '@/lib/conversations/views';
import { chatIntent, recordCheck, VERIFY_OFFER_REPLY, verifyChatReply, verifyMessage } from '@/lib/verify';

export const dynamic = 'force-dynamic';

/**
 * POST /api/assistant → AssistantReply (lib/assistant.ts; contract in
 * docs/ASSISTANT-UX.md § 7), plus the server-side conversation:
 *
 *   application/json     { message, history?, similar?, profile?, kiosk?, conversation_id? }
 *
 * Every shopper message is stored in the conversation (lib/conversations; a
 * new one is started when `conversation_id` is missing or unknown) and the
 * reply carries `conversation` (who owns it now) and `message_ids`.
 *
 *   A staff member owns the conversation → no AI reply: { reply: "", handed_over: true, conversation }.
 *   A staff member took over while the reply was being written → the reply is
 *   dropped, not sent: { reply: "", handed_over: true, dropped: true, conversation }.
 *   "Let me talk to a person" → the conversation is flagged for staff and the
 *   assistant says so; it keeps answering until someone takes over.
 *   A message the shopper received, pasted in ("Đơn #1003 lỗi, bấm link để hoàn
 *   tiền…") → "Xác minh với chính chủ" (lib/verify) instead of the shopping
 *   assistant: the reply carries a `verdict` block and `bubble: false`, and the
 *   evidence is left as a note only staff see, and `meta.check` puts the
 *   conversation in the console's "Tin đáng ngờ". Asking about such a message
 *   without pasting it → an offer of the check (`tools: ["verify"]`).
 *
 * The kiosk (a shared screen) is not stored and never handed over.
 *
 * `profile` is the shopper's style profile (docs/ASSISTANT-WORKSPACE.md § 4.3).
 * `kiosk` comes from the in-store kiosk only: { scanned, viewing, lang }
 * (docs/architecture/rfid_self_scan_kiosk.md § 6.2).
 *
 * Errors: { error: { code, message } } with 400 empty, 413 too_large,
 * 429 rate_limited, 503 unavailable.
 */

/** A 500-character message plus 6 history items, with room to spare. */
const MAX_BODY = 256 * 1024;
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;
/** Shared with /api/verify: each check is two LLM calls. */
const VERIFY_LIMIT = 10;

function fail(status: number, code: string, message: string, headers?: Record<string, string>) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function parseHistory(value: unknown): HistoryItem[] {
  let list = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list
    .slice(-6)
    .filter((h) => h && typeof h === 'object' && (h.role === 'user' || h.role === 'bot'))
    .map((h) => ({ role: h.role, text: typeof h.text === 'string' ? h.text.slice(0, 500) : '', turn: h.turn ?? null }));
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** An empty reply for when the AI stays silent: the client shows nothing from the assistant. */
function silentReply(conversation: Conversation, extra: Record<string, unknown>) {
  const body = {
    reply: '',
    products: [],
    links: [],
    followups: [],
    tools: [],
    source: 'store',
    turn: null,
    notice: null,
    handed_over: true,
    conversation: publicConversation(conversation),
    ...extra,
  };
  return NextResponse.json(body, { headers: { 'Cache-Control': 'no-store' } });
}

/** Only for testing the hand-over race locally: holds every reply back this long. Ignored in production. */
function testDelayMs(): number {
  if (process.env.NODE_ENV === 'production') return 0;
  return Math.min(30_000, Math.max(0, Number(process.env.ASSISTANT_REPLY_DELAY_MS) || 0));
}

export async function POST(req: NextRequest) {
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return fail(413, 'too_large', 'Tin nhắn dài quá, bạn rút gọn giúp mình nha.');

  const wait = rateLimited('assistant', clientIp(req), RATE_LIMIT, RATE_WINDOW_MS);
  if (wait) return fail(429, 'rate_limited', 'Bạn nhắn hơi nhanh, chờ chút rồi gửi lại nha.', { 'Retry-After': String(wait) });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const message = str(body?.message).trim().slice(0, 500);
  const history: HistoryItem[] = parseHistory(body?.history);
  const similar = str(body?.similar).slice(0, 300) || null;
  const profile: Profile | null = parseProfile(body?.profile);
  const conversationId = str(body?.conversation_id).trim().slice(0, 64);
  const kiosk: KioskChat | null = body?.kiosk && kioskEnabled() && kioskAuthorized(req) ? parseKioskChat(body.kiosk) : null;

  if (!message && !similar) return fail(400, 'empty', 'Bạn nhập tin nhắn trước nha.');

  const input = { message, history, similar, profile, kiosk };

  try {
    // The kiosk is a shared screen: no stored conversation, no hand-over.
    if (kiosk) return NextResponse.json(await answer(input), { headers: { 'Cache-Control': 'no-store' } });

    const store = conversations();
    let conversation = conversationId ? store.get(conversationId) : null;
    if (!conversation || conversation.channel !== 'shop') conversation = store.create({ channel: 'shop' });
    const inbound = store.addInbound(conversation.id, storedInboundText({ message, similar }));
    conversation = inbound.conversation;
    const customerId = inbound.message.id;

    // A person owns the conversation: the AI says nothing.
    if (conversation.owner === 'staff') return silentReply(conversation, { message_ids: { customer: customerId } });

    const ticket = store.beginReply(conversation.id);
    if (!ticket) return silentReply(store.get(conversation.id)!, { message_ids: { customer: customerId } });

    if (!similar && wantsHuman(message)) {
      const wasWaiting = conversation.waitingHuman;
      store.requestHuman(conversation.id, 'asked_in_chat');
      // The briefing card for whoever takes it (lib/brief), once the answer is sent.
      if (!wasWaiting) after(() => briefInBackground(conversation!.id));
      return finishReply(store, ticket, customerId, {
        reply: HUMAN_REQUESTED_REPLY,
        products: [],
        links: [],
        followups: [],
        source: 'store',
        turn: null,
        notice: null,
        tools: [],
      });
    }

    const intent = similar ? null : await chatIntent(message);
    if (intent === 'offer') return finishReply(store, ticket, customerId, VERIFY_OFFER_REPLY);
    if (intent === 'verify') {
      if (rateLimited('verify', clientIp(req), VERIFY_LIMIT, RATE_WINDOW_MS)) {
        return finishReply(store, ticket, customerId, { ...VERIFY_OFFER_REPLY, reply: 'Bạn kiểm tra hơi nhiều tin nhắn, thử lại sau ít phút nhé. Trong lúc chờ, đừng bấm link, đừng đọc mã OTP và đừng chuyển tiền.', tools: [] });
      }
      const outcome = await verifyMessage(message, { customerId: await sessionCustomerId(), signal: req.signal });
      // For whoever takes the chat, even if someone took it while this was running ("Tin đáng ngờ" on /staff).
      recordCheck(store, conversation.id, outcome, { via: 'chat', message });
      return finishReply(store, ticket, customerId, verifyChatReply(outcome));
    }

    const delay = testDelayMs();
    if (delay) await new Promise((r) => setTimeout(r, delay));

    return finishReply(store, ticket, customerId, await answer(input));
  } catch (err) {
    console.error('[assistant]', err);
    return fail(503, 'unavailable', 'Trợ lý đang tạm gián đoạn, bạn thử lại sau ít phút nha.');
  }
}

/** Store the reply if the assistant still owns the conversation; otherwise drop it and stay silent. */
function finishReply(store: ConversationStore, ticket: ReplyTicket, customerId: number, reply: AssistantReply) {
  const saved = store.commitReply(ticket, storedReplyText(reply), { source: reply.source, products: reply.products.map((p) => p.product_id) });
  const now = store.get(ticket.conversationId)!;
  if (!saved) return silentReply(now, { dropped: true, message_ids: { customer: customerId } });
  return NextResponse.json(
    { ...reply, conversation: publicConversation(now), message_ids: { customer: customerId, reply: saved.id } },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
