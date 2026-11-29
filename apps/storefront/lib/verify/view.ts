/**
 * "Xác minh với chính chủ" as the outside world sees it: the JSON for the
 * shopper's browser (/api/verify and the chat's verdict card), the reply the
 * chat assistant sends, and the note the staff console shows.
 *
 * No runtime imports, so `node --test` can load this file (tests/verify-view.test.mjs).
 */
import type { AssistantReply } from '../assistant';
import type { Claims } from './claims';
import type { Explanation } from './explain';
import type { Finding, FindingLevel, Verdict, VerdictCode } from './rules';

export interface VerifyOutcome {
  claims: Claims;
  result: Verdict;
  explanation: Explanation;
}

export const VERDICT_LABEL: Record<VerdictCode, string> = {
  scam: 'Lừa đảo',
  suspicious: 'Đáng ngờ',
  consistent: 'Khớp thông tin chính thức',
  unknown: 'Chưa đủ căn cứ',
};

/** What the browser gets. The explanation is plain text: never turn it into links. */
export interface VerifyView {
  verdict: VerdictCode;
  label: string;
  headline: string;
  findings: Finding[];
  advice: string[];
  explanation: { text: string; source: Explanation['source'] };
  claims: Pick<Claims, 'claimedSender' | 'topic' | 'orderNumbers' | 'amounts' | 'links' | 'phones' | 'bankAccounts' | 'requests' | 'urgency'>;
  /** Who read the message: the LLM, or the regex rules when it was unavailable. */
  source: Claims['source'];
  /** The checked text, when it is not already in the conversation (pasted into the tool card). */
  message?: string;
}

export function verifyView(o: VerifyOutcome, opts: { message?: string | null } = {}): VerifyView {
  const { claimedSender, topic, orderNumbers, amounts, links, phones, bankAccounts, requests, urgency } = o.claims;
  return {
    verdict: o.result.verdict,
    label: VERDICT_LABEL[o.result.verdict],
    headline: o.result.headline,
    findings: o.result.findings,
    advice: o.result.advice,
    explanation: { text: o.explanation.text, source: o.explanation.source },
    claims: { claimedSender, topic, orderNumbers, amounts, links, phones, bankAccounts, requests, urgency },
    source: o.claims.source,
    ...(opts.message ? { message: opts.message } : {}),
  };
}

/** The chat assistant's reply to a pasted message: the explanation, drawn inside the verdict card. */
export function verifyChatReply(o: VerifyOutcome): AssistantReply {
  return {
    reply: o.explanation.text,
    products: [],
    links: [],
    followups: [],
    source: o.claims.source === 'llm' ? 'ai' : 'store',
    turn: null,
    notice: null,
    tools: [],
    blocks: [{ type: 'verdict', data: verifyView(o) }],
    bubble: false,
  };
}

/** The shopper asked about a suspicious message without pasting it. */
export const VERIFY_OFFER_REPLY: AssistantReply = {
  reply:
    'Bạn dán nguyên văn tin nhắn (hoặc kể lại cuộc gọi) vào đây, mình sẽ đối chiếu với đơn hàng, kênh liên hệ chính thức và chính sách của shop. Trong lúc chờ, đừng bấm link, đừng đọc mã OTP và đừng chuyển tiền nhé.',
  products: [],
  links: [],
  followups: [],
  source: 'store',
  turn: null,
  notice: null,
  tools: ['verify'],
};

const MARK: Record<FindingLevel, string> = { danger: '[Nguy hiểm]', warning: '[Cảnh báo]', ok: '[Khớp]', info: '[Lưu ý]' };
const NOTE_MESSAGE_CHARS = 1500;

/**
 * The staff-only note left in the conversation, so whoever takes the chat
 * sees the verdict and the evidence without asking the shopper again.
 * `message`: the checked text when it is not a chat message already.
 */
export function verifyNote(o: VerifyOutcome, opts: { message?: string | null } = {}): string {
  const r = o.result;
  const lines = [`Kiểm tra tin nhắn: ${VERDICT_LABEL[r.verdict].toUpperCase()}. ${r.headline}`];
  if (opts.message) {
    const m = opts.message.trim();
    lines.push(`Tin khách dán vào công cụ kiểm tra:\n«${m.length > NOTE_MESSAGE_CHARS ? `${m.slice(0, NOTE_MESSAGE_CHARS)}…` : m}»`);
  }
  if (r.findings.length) {
    lines.push('Dấu hiệu:');
    // The quote only when the sentence doesn't already say it ("đơn #1003", the urgent words).
    for (const f of r.findings) lines.push(`${MARK[f.level]} ${f.text}${f.quote && !f.text.includes(f.quote) ? ` (trong tin: “${f.quote}”)` : ''}`);
  }
  const reader = o.claims.source === 'llm' ? `AI${o.claims.model ? ` (${o.claims.model})` : ''}` : 'quy tắc (AI không trả lời)';
  lines.push(`Đọc tin: ${reader}. Kết luận: quy tắc cố định. Lời giải thích: ${o.explanation.source === 'llm' ? 'AI viết, đã qua kiểm tra' : 'mẫu có sẵn'}.`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// The conversation's record of its checks: the staff console's "Tin đáng ngờ"

/** `meta.check` of a conversation: what its message checks found, for the staff console. */
export interface CheckSummary {
  /** The most serious verdict of any check so far (scam > suspicious > unknown > consistent). */
  verdict: VerdictCode;
  label: string;
  headline: string;
  /** When that check was made. */
  at: string;
  /** The text of that check (≤ NOTE_MESSAGE_CHARS), for "giao cho mồi nhử" (lib/decoy). Staff only. */
  message: string | null;
  /** Checks made in this conversation, and how many came out scam or suspicious. */
  count: number;
  flagged: number;
  /** The staff member who took the conversation after the last alarming check. */
  handledBy: string | null;
  handledAt: string | null;
}

const SEVERITY: Record<VerdictCode, number> = { scam: 3, suspicious: 2, unknown: 1, consistent: 0 };

export const isAlarming = (verdict: unknown): boolean => verdict === 'scam' || verdict === 'suspicious';

function asSummary(value: unknown): CheckSummary | null {
  const v = value as Partial<CheckSummary> | null;
  return v && typeof v === 'object' && typeof v.verdict === 'string' && v.verdict in SEVERITY ? (v as CheckSummary) : null;
}

/** The summary after one more check. A new alarm reopens a conversation someone had already handled. */
export function mergeCheck(prev: unknown, o: VerifyOutcome, at: string, message: string | null = null): CheckSummary {
  const before = asSummary(prev);
  const v = o.result.verdict;
  const worse = !before || SEVERITY[v] >= SEVERITY[before.verdict];
  const alarm = isAlarming(v);
  return {
    verdict: worse ? v : before.verdict,
    label: worse ? VERDICT_LABEL[v] : before.label,
    headline: worse ? o.result.headline : before.headline,
    at: worse ? at : before.at,
    message: worse ? (message ? message.trim().slice(0, NOTE_MESSAGE_CHARS) : null) : (before.message ?? null),
    count: (before?.count ?? 0) + 1,
    flagged: (before?.flagged ?? 0) + (alarm ? 1 : 0),
    handledBy: alarm ? null : (before?.handledBy ?? null),
    handledAt: alarm ? null : (before?.handledAt ?? null),
  };
}

/** A staff member took the conversation: its alarm has been seen (it leaves "Tin đáng ngờ"). */
export function checkHandled(prev: unknown, staff: string, at: string): CheckSummary | null {
  const before = asSummary(prev);
  if (!before || !isAlarming(before.verdict) || before.handledAt) return before;
  return { ...before, handledBy: staff, handledAt: at };
}

/** What recordCheck needs of the conversation store (lib/conversations/store.ts). */
export interface CheckStore {
  addStaffNote(id: string, role: 'system', body: string, meta: Record<string, unknown>): unknown;
  updateMeta(id: string, change: (meta: Record<string, unknown>) => Record<string, unknown>): unknown;
}

/**
 * Leaves a check in the shopper's conversation, for staff only: the note
 * with the evidence and the conversation's `meta.check`.
 * via "chat": the shopper pasted the message into the chat (it is already a
 * message there); "tool": into the "Kiểm tra tin nhắn lạ" card (quoted in the note).
 * `message`: the checked text either way (kept in meta.check for the decoy).
 */
export function recordCheck(store: CheckStore, conversationId: string, o: VerifyOutcome, opts: { via: 'chat' | 'tool'; message?: string | null; at?: string }): void {
  const at = opts.at ?? new Date().toISOString();
  store.addStaffNote(conversationId, 'system', verifyNote(o, { message: opts.via === 'tool' ? opts.message : null }), { kind: 'verify', verdict: o.result.verdict, via: opts.via });
  store.updateMeta(conversationId, (meta) => ({ ...meta, check: mergeCheck(meta.check, o, at, opts.message ?? null) }));
}
