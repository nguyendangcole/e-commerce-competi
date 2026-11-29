import { after, NextResponse, type NextRequest } from 'next/server';
import { sessionCustomerId } from '@/lib/auth';
import { briefInBackground } from '@/lib/brief';
import { answer, answerStream, AssistantInputError, parseProfile, type AssistantReply, type HistoryItem, type Profile } from '@/lib/assistant';
import { clientIp, rateLimited } from '@/lib/rate-limit';
import { kioskAuthorized, kioskEnabled, parseKioskChat, type KioskChat } from '@/lib/kiosk';
import { conversations, type Conversation, type ConversationStore, type ReplyTicket } from '@/lib/conversations';
import { guardStream, HUMAN_REQUESTED_REPLY, storedInboundText, storedReplyText, wantsHuman } from '@/lib/conversations/handoff';
import { publicConversation } from '@/lib/conversations/views';
import { chatIntent, recordCheck, VERIFY_OFFER_REPLY, verifyChatReply, verifyMessage } from '@/lib/verify';

export const dynamic = 'force-dynamic';

/**
 * POST /api/assistant → AssistantReply (lib/assistant.ts; contract in
 * docs/ASSISTANT-UX.md § 7), plus the server-side conversation:
 *
 *   application/json     { message, history?, similar?, profile?, kiosk?, conversation_id? }
 *   multipart/form-data  message, image (jpeg/png/webp ≤ 5 MB), image_color?, history? (JSON), profile? (JSON), conversation_id?
 *
 * Every shopper message is stored in the conversation (lib/conversations; a
 * new one is started when `conversation_id` is missing or unknown) and the
 * reply carries `conversation` (who owns it now) and `message_ids`.
 *
 *   A staff member owns the conversation → no AI reply: { reply: "", handed_over: true, conversation }.
 *   A staff member took over while the reply was being written → the reply is
 *   dropped, not sent: { reply: "", handed_over: true, dropped: true, conversation }
 *   (streamed: a final `dropped` event instead of `done`).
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
 * Errors: { error: { code, message } } with 400 empty | invalid_image,
 * 413 too_large, 429 rate_limited, 503 unavailable.
 */

const MAX_BODY = 6 * 1024 * 1024;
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
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return fail(413, 'too_large', 'That photo is too large.');

  const wait = rateLimited('assistant', clientIp(req), RATE_LIMIT, RATE_WINDOW_MS);
  if (wait) return fail(429, 'rate_limited', 'Too many messages — try again in a moment.', { 'Retry-After': String(wait) });

  let message = '';
  let history: HistoryItem[] = [];
  let image: Blob | null = null;
  let imageName = '';
  let imageColor: string | null = null;
  let similar: string | null = null;
  let profile: Profile | null = null;
  let kiosk: KioskChat | null = null;
  let sessionId: string | null = null;
  let conversationId = '';

  if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    if (!form) return fail(400, 'empty', 'Please type a message.');
    message = str(form.get('message'));
    history = parseHistory(form.get('history'));
    const file = form.get('image');
    if (file && typeof file !== 'string' && file.size > 0) {
      image = file;
      imageName = (file as File).name || 'photo.jpg';
    }
    imageColor = str(form.get('image_color')).toLowerCase().slice(0, 20) || null;
    profile = parseProfile(form.get('profile'));
    sessionId = str(form.get('session_id')).trim().slice(0, 128) || null;
    conversationId = str(form.get('conversation_id')).trim().slice(0, 64);
  } else {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    message = str(body?.message);
    history = parseHistory(body?.history);
    similar = str(body?.similar).slice(0, 300) || null;
    profile = parseProfile(body?.profile);
    sessionId = str(body?.session_id).trim().slice(0, 128) || null;
    conversationId = str(body?.conversation_id).trim().slice(0, 64);
    if (body?.kiosk && kioskEnabled() && kioskAuthorized(req)) kiosk = parseKioskChat(body.kiosk);
  }

  message = message.trim().slice(0, 500);
  if (!message && !image && !similar) return fail(400, 'empty', 'Please type a message.');

  const wantsStream =
    req.nextUrl.searchParams.get('stream') === '1' ||
    (req.headers.get('accept') || '').includes('text/event-stream');

  const input = { message, history, image, imageName, imageColor, similar, profile, kiosk, session_id: sessionId };

  try {
    // The kiosk is a shared screen: no stored conversation, no hand-over.
    if (kiosk) return await replyWithoutConversation(input, wantsStream);

    const store = conversations();
    let conversation = conversationId ? store.get(conversationId) : null;
    if (!conversation || conversation.channel !== 'shop') conversation = store.create({ channel: 'shop' });
    const inbound = store.addInbound(conversation.id, storedInboundText({ message, hasImage: !!image, similar }), image ? { image: true } : {});
    conversation = inbound.conversation;
    const customerId = inbound.message.id;

    // A person owns the conversation: the AI says nothing.
    if (conversation.owner === 'staff') return silentReply(conversation, { message_ids: { customer: customerId } });

    const ticket = store.beginReply(conversation.id);
    if (!ticket) return silentReply(store.get(conversation.id)!, { message_ids: { customer: customerId } });

    if (!image && !similar && wantsHuman(message)) {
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

    const intent = image || similar ? null : await chatIntent(message);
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

    if (wantsStream) {
      const stream = await answerStream(input);
      if (stream) return streamReply(store, ticket, customerId, stream);
    }
    return finishReply(store, ticket, customerId, await answer(input));
  } catch (err) {
    if (err instanceof AssistantInputError) return fail(err.status, err.code, err.message);
    console.error('[assistant]', err);
    return fail(503, 'unavailable', 'The assistant is unavailable right now.');
  }
}

async function replyWithoutConversation(input: Parameters<typeof answer>[0], wantsStream: boolean) {
  if (wantsStream) {
    const stream = await answerStream(input);
    if (stream) return new NextResponse(stream, { headers: streamHeaders() });
  }
  return NextResponse.json(await answer(input), { headers: { 'Cache-Control': 'no-store' } });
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

function streamReply(store: ConversationStore, ticket: ReplyTicket, customerId: number, stream: ReadableStream<Uint8Array>) {
  const guarded = guardStream(stream, {
    stillOwner() {
      const c = store.get(ticket.conversationId);
      return !!c && c.owner === ticket.owner && c.version === ticket.version;
    },
    commit(reply) {
      const saved = store.commitReply(ticket, storedReplyText(reply as { reply?: string; products?: unknown[] }), { source: 'ai', streamed: true });
      if (!saved) return null;
      return { conversation: publicConversation(store.get(ticket.conversationId)!), message_ids: { customer: customerId, reply: saved.id } };
    },
    dropped() {
      const c = store.get(ticket.conversationId);
      return { handed_over: true, conversation: c ? publicConversation(c) : null, message_ids: { customer: customerId } };
    },
  });
  return new NextResponse(guarded, { headers: streamHeaders() });
}

function streamHeaders() {
  return {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
  };
}
