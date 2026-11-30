import 'server-only';
import { getCatalog } from '@/lib/data/catalog';
import { conversations, OwnershipError, type Conversation, type ConversationStore, type Evidence, type Message } from '@/lib/conversations';
import { conversationLabel } from '@/lib/conversations/views';
import { isLlmError, llm } from '@/lib/llm';
import { checkHandled, shopChannels } from '@/lib/verify';
import { extractClaims, MAX_MESSAGE_CHARS, ruleClaims } from '@/lib/verify/claims';
import { DECOY_SCHEMA, decoyMessages, decoyProblem, evidenceFrom, fallbackReply, goalsFrom, PERSONA, replyParts, stageFrom, trickAttempt, typedReplies, typingSeed, type TranscriptLine } from './persona';

export * from './persona';

/**
 * The decoy for the app: a conversation on the "decoy" channel, owned by the
 * decoy AI until a staff member takes it (lib/conversations/store.ts).
 *
 * Each scammer message is one turn. Two LLM calls run side by side:
 *   - reading the scammer's recent messages for evidence (the claim
 *     extraction of "Xác minh", lib/verify/claims.ts: every value must be in
 *     the text), stored as pending evidence for staff to review;
 *   - cô Tư's reply (lib/decoy/persona.ts): 1 to 3 short messages, checked
 *     before they are sent and replaced by a stalling turn when they fail a
 *     check or the LLM is down, then typed the way she types (typedReplies).
 * The messages go through beginReply/commitReplies like the shop assistant's
 * reply, all or none, so nothing reaches the scammer once a person has taken
 * over. Each keeps the text as written (meta.written): the LLM reads that, with
 * its diacritics, rather than the typed text, so it keeps writing them.
 */

/** Scammer messages per decoy conversation: bounds the LLM cost of one session. */
export const MAX_SCAMMER_MESSAGES = 60;
export const MAX_SCAMMER_CHARS = 1000;
/** The scammer's last messages read for evidence (≤ MAX_MESSAGE_CHARS in all). */
const EVIDENCE_WINDOW = 6;

export interface DecoyStats {
  persona: string;
  startedBy: string;
  turns: number;
  /** The scammer tried to get it out of its role. */
  tricks: number;
  /** Replies rejected by the checks (replaced by a stalling line). */
  blocked: number;
  /** The LLM did not answer (a stalling line was sent). */
  fallbacks: number;
  evidence: { total: number; pending: number; approved: number; rejected: number; accounts: number };
}

export class DecoyLimitError extends Error {
  constructor() {
    super('Phiên mô phỏng này đã đủ số tin nhắn. Hãy bắt đầu phiên mới.');
    this.name = 'DecoyLimitError';
  }
}

function statsOf(c: Conversation): DecoyStats {
  const d = (c.meta.decoy ?? {}) as Partial<DecoyStats>;
  return {
    persona: d.persona ?? PERSONA.key,
    startedBy: d.startedBy ?? 'simulation',
    turns: d.turns ?? 0,
    tricks: d.tricks ?? 0,
    blocked: d.blocked ?? 0,
    fallbacks: d.fallbacks ?? 0,
    evidence: d.evidence ?? { total: 0, pending: 0, approved: 0, rejected: 0, accounts: 0 },
  };
}

function evidenceCounts(list: Evidence[]): DecoyStats['evidence'] {
  return {
    total: list.length,
    pending: list.filter((e) => e.status === 'pending').length,
    approved: list.filter((e) => e.status === 'approved').length,
    rejected: list.filter((e) => e.status === 'rejected').length,
    accounts: list.filter((e) => e.kind === 'bank_account').length,
  };
}

/** Recounts the evidence in meta.decoy (after a turn or a review), plus any counters to add. */
export function refreshDecoyStats(store: ConversationStore, id: string, add: Partial<Record<'turns' | 'tricks' | 'blocked' | 'fallbacks', number>> = {}): Conversation {
  const counts = evidenceCounts(store.evidence(id));
  return store.updateMeta(id, (meta) => {
    const s = statsOf({ meta } as Conversation);
    return {
      ...meta,
      decoy: {
        ...s,
        turns: s.turns + (add.turns ?? 0),
        tricks: s.tricks + (add.tricks ?? 0),
        blocked: s.blocked + (add.blocked ?? 0),
        fallbacks: s.fallbacks + (add.fallbacks ?? 0),
        evidence: counts,
      },
    };
  });
}

/** The conversation as cô Tư's side sees it: a staff member who took over speaks as cô Tư; her own messages as written. */
function transcriptOf(messages: Message[]): TranscriptLine[] {
  return messages
    .filter((m) => m.visibility === 'all' && (m.role === 'scammer' || m.role === 'decoy' || m.role === 'staff'))
    .map((m) => ({
      role: m.role === 'scammer' ? 'scammer' : 'decoy',
      text: m.role === 'decoy' && typeof m.meta.written === 'string' && m.meta.written.trim() ? m.meta.written : m.body,
    }));
}

/** The scammer's latest messages, newest last, within the claim extraction's length limit. */
function recentScammer(messages: Message[]): { id: number; text: string }[] {
  const out: { id: number; text: string }[] = [];
  let total = 0;
  for (const m of [...messages].reverse()) {
    if (m.role !== 'scammer') continue;
    if (out.length >= EVIDENCE_WINDOW || total + m.body.length + 1 > MAX_MESSAGE_CHARS) break;
    out.unshift({ id: m.id, text: m.body });
    total += m.body.length + 1;
  }
  return out;
}

export interface TurnResult {
  conversation: Conversation;
  scammerMessage: Message;
  /** cô Tư's messages, in order; none when a person owns the conversation (or took it during the turn). */
  replies: Message[];
  dropped: boolean;
  evidenceAdded: Evidence[];
}

/** One scammer message and cô Tư's answer. Throws OwnershipError (not_found) and DecoyLimitError. */
export async function decoyTurn(id: string, text: string, opts: { signal?: AbortSignal } = {}): Promise<TurnResult> {
  const store = conversations();
  const c = store.get(id);
  if (!c || c.channel !== 'decoy') throw new OwnershipError('not_found', 'No such decoy conversation.');
  const before = store.messages(id, { audience: 'staff', limit: 500 });
  if (before.filter((m) => m.role === 'scammer').length >= MAX_SCAMMER_MESSAGES) throw new DecoyLimitError();

  const { message: scammerMessage } = store.addInbound(id, text.trim().slice(0, MAX_SCAMMER_CHARS));
  const ticket = store.beginReply(id);
  const all = [...before, scammerMessage];
  const scammerText = all.filter((m) => m.role === 'scammer').map((m) => m.body).join('\n');
  const [{ shop }, channels] = await Promise.all([getCatalog(), shopChannels()]);
  const shopName = shop.name || null;
  const model = llm();

  // Evidence: the LLM reads the recent scammer messages (rules if it can't).
  const sources = recentScammer(all);
  const reading = extractClaims(sources.map((s) => s.text).join('\n'), {
    llm: model,
    shopName,
    signal: opts.signal,
    onFallback: (err) => console.warn('[decoy] evidence from rules:', isLlmError(err) ? err.kind : String(err).slice(0, 200)),
  }).then((claims) => store.addEvidence(id, evidenceFrom(claims, sources, channels)));

  // The reply, aimed at what is still missing (what is already stored, plus what this message plainly has).
  const known = store.evidence(id).map((e) => ({ kind: e.kind, detail: e.detail }));
  const plain = ruleClaims(text, { shopName });
  const goals = goalsFrom([...known, ...evidenceFrom(plain, [{ id: scammerMessage.id, text }], channels).map((e) => ({ kind: e.kind, detail: e.detail ?? {} }))]);
  const turn = statsOf(c).turns;
  const writing = ticket ? writeReply(transcriptOf(all), goals, scammerText, turn, opts.signal) : Promise.resolve(null);

  const [evidenceAdded, written] = await Promise.all([reading, writing]);
  let replies: Message[] = [];
  let dropped = false;
  if (ticket && written) {
    const typed = typedReplies(written.parts, scammerText, typingSeed(turn, ...written.parts));
    const n = typed.length;
    const saved = store.commitReplies(
      ticket,
      typed.map((body, i) => ({
        body,
        meta: { source: written.source, model: written.model, problem: written.problem, written: written.parts[i], ...(n > 1 ? { part: i + 1, parts: n } : {}) },
      })),
    );
    replies = saved ?? [];
    dropped = !saved;
  }
  const conversation = refreshDecoyStats(store, id, {
    turns: 1,
    tricks: trickAttempt(text) ? 1 : 0,
    blocked: written?.problem ? 1 : 0,
    fallbacks: written?.source === 'fallback' && !written.problem ? 1 : 0,
  });
  return { conversation, scammerMessage, replies, dropped, evidenceAdded };
}

async function writeReply(lines: TranscriptLine[], goals: ReturnType<typeof goalsFrom>, scammerText: string, turn: number, signal?: AbortSignal) {
  // Where the scammer's script is: the reply (and the fallback) may not get ahead of it.
  const stage = stageFrom(lines, goals);
  const fallback = (problem: string | null) => ({ parts: fallbackReply(goals, turn, stage), source: 'fallback' as const, model: null, problem });
  const model = llm();
  if (!model.configured) return fallback(null);
  try {
    const r = await model.json<{ messages: unknown[] }>({
      messages: decoyMessages(lines, goals),
      schema: DECOY_SCHEMA,
      parse: (value) => {
        const messages = (value as { messages?: unknown } | null)?.messages;
        if (!Array.isArray(messages)) throw new Error('messages missing');
        return { messages };
      },
      maxTokens: 300,
      timeoutMs: 8000,
      deadlineMs: 12000,
      signal,
    });
    const parts = replyParts(r.value.messages);
    const problem = decoyProblem(parts, scammerText, stage);
    if (problem) {
      console.warn('[decoy] reply rejected:', problem);
      return fallback(problem);
    }
    return { parts, source: 'llm' as const, model: r.model, problem: null };
  } catch (err) {
    if (signal?.aborted) throw err;
    console.warn('[decoy] reply from fallback:', isLlmError(err) ? err.kind : String(err).slice(0, 200));
    return fallback(null);
  }
}

/** A decoy conversation; `firstMessage` (the scam message) gets cô Tư's opening reply. */
export async function startDecoy(opts: { sourceId?: string | null; startedBy: string; firstMessage?: string | null; signal?: AbortSignal }) {
  const store = conversations();
  const c = store.create({
    channel: 'decoy',
    sourceId: opts.sourceId ?? null,
    meta: { decoy: { ...statsOf({ meta: {} } as Conversation), startedBy: opts.startedBy } },
  });
  if (!opts.firstMessage?.trim()) return { conversation: c, replies: [] as Message[] };
  const t = await decoyTurn(c.id, opts.firstMessage, { signal: opts.signal });
  return { conversation: t.conversation, replies: t.replies };
}

/**
 * "Giao cho mồi nhử": the scam message a shopper checked goes to a new decoy
 * conversation, which answers the scammer from there. Throws OwnershipError:
 * not_found, invalid (no suspicious message to hand over), conflict (already handed).
 */
export async function handToDecoy(shopId: string, staff: string, signal?: AbortSignal) {
  const store = conversations();
  const shop = store.get(shopId);
  if (!shop || shop.channel !== 'shop') throw new OwnershipError('not_found', 'No such conversation.');
  const existing = typeof shop.meta.decoyId === 'string' ? store.get(shop.meta.decoyId) : null;
  if (existing) throw new OwnershipError('conflict', `Đã giao cho ${conversationLabel(existing)}.`);
  const check = shop.meta.check as { verdict?: string; message?: string | null } | undefined;
  const message = check && (check.verdict === 'scam' || check.verdict === 'suspicious') ? check.message?.trim() : '';
  if (!message) throw new OwnershipError('invalid', 'Chưa có tin nhắn lừa đảo hay đáng ngờ nào để giao cho mồi nhử.');

  const { conversation, replies } = await startDecoy({ sourceId: shop.id, startedBy: staff, firstMessage: message, signal });
  // Handed over is handled: it leaves "Tin đáng ngờ" (lib/verify/view.ts).
  store.updateMeta(shop.id, (m) => ({ ...m, decoyId: conversation.id, check: checkHandled(m.check, staff, new Date().toISOString()) ?? m.check }));
  store.addStaffNote(shop.id, 'system', `${staff} đã giao tin nhắn lừa đảo cho mồi nhử (${conversationLabel(conversation)}). Mồi nhử AI nói chuyện với kẻ gian, không nói gì với khách.`, {
    kind: 'decoy',
    decoyId: conversation.id,
  });
  return { decoy: conversation, replies, shop: store.get(shop.id)! };
}
