/**
 * Server-side conversations with exactly one owner at a time.
 *
 *   assistant  the shop's AI, talking to the shopper (channel "shop")
 *   staff      a person; the AI may still write notes for staff, never to the shopper
 *   decoy      the decoy AI, talking to a scammer (channel "decoy")
 *
 * Every owner change bumps `version`. An AI reply starts with beginReply(),
 * which records the owner and version it was asked under, and is written by
 * commitReply() only if both are unchanged. A reply still being generated when
 * a person takes over is therefore dropped (and logged as `reply_dropped`)
 * instead of reaching the shopper. The check and the insert run in one
 * transaction, so nothing can slip in between them.
 *
 * Evidence: what a scammer gave the decoy (a bank account, a link, a phone
 * number). It stays "pending" until a staff member approves or rejects it;
 * only approved evidence counts in reported() (GET /api/check-account), because
 * a number someone mentioned is not yet proof of anything.
 *
 * Plain node:sqlite (Node >= 22.13): no 'server-only' and no path aliases, so
 * `node --test` can import this file directly. The app uses the shared
 * instance from ./index.ts.
 */
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type Owner = 'assistant' | 'staff' | 'decoy';
export type AiOwner = 'assistant' | 'decoy';
export type Channel = 'shop' | 'decoy';
export type Role = 'customer' | 'assistant' | 'staff' | 'decoy' | 'scammer' | 'system';
/** "all": everyone in the conversation sees it. "staff": only the staff console does. */
export type Visibility = 'all' | 'staff';
export type Audience = 'customer' | 'staff';

export interface Conversation {
  id: string;
  channel: Channel;
  owner: Owner;
  version: number;
  /** The staff member who owns it; set only while owner is "staff". */
  assignee: string | null;
  /** The shopper asked for a person and nobody has taken the conversation yet. */
  waitingHuman: boolean;
  waitingSince: string | null;
  /** For a decoy conversation: the shop conversation it was started from. */
  sourceId: string | null;
  meta: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: number;
  conversationId: string;
  role: Role;
  body: string;
  author: string | null;
  visibility: Visibility;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface ConversationSummary extends Conversation {
  lastMessage: Pick<Message, 'role' | 'body' | 'createdAt'> | null;
}

export type EvidenceKind = 'bank_account' | 'link' | 'phone';
export type EvidenceStatus = 'pending' | 'approved' | 'rejected';

export interface Evidence {
  id: number;
  conversationId: string;
  kind: EvidenceKind;
  /** Normalised: digits for an account or phone, lower-case "host/path" for a link. */
  value: string;
  /** As written, plus what came with it: { text, bank, holder }. */
  detail: Record<string, unknown>;
  /** The message it was found in, and the words around it. */
  messageId: number | null;
  quote: string | null;
  status: EvidenceStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface EvidenceInput {
  kind: EvidenceKind;
  value: string;
  detail?: Record<string, unknown>;
  messageId?: number | null;
  quote?: string | null;
}

/** Approved evidence for one value, across every conversation. */
export interface Report {
  kind: EvidenceKind;
  value: string;
  reports: number;
  firstAt: string;
  lastAt: string;
  /** Banks named with an account (as written), most frequent first. */
  banks: string[];
}

export interface ConversationEvent {
  id: number;
  conversationId: string;
  type: string;
  actor: string | null;
  fromOwner: Owner | null;
  toOwner: Owner | null;
  version: number;
  detail: Record<string, unknown>;
  createdAt: string;
}

/** Proof that an AI reply was asked for under this owner and version. */
export interface ReplyTicket {
  conversationId: string;
  owner: AiOwner;
  version: number;
}

export type OwnershipErrorCode = 'not_found' | 'conflict' | 'forbidden' | 'invalid';

export class OwnershipError extends Error {
  code: OwnershipErrorCode;
  constructor(code: OwnershipErrorCode, message: string) {
    super(message);
    this.name = 'OwnershipError';
    this.code = code;
  }
}

/**
 * True for an OwnershipError from any copy of this module. `instanceof` is not
 * enough: the store lives on globalThis, and a route compiled separately (next
 * dev) can load its own copy of this file, with its own OwnershipError class.
 */
export function isOwnershipError(err: unknown): err is OwnershipError {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: unknown; code?: unknown };
  return e.name === 'OwnershipError' && (e.code === 'not_found' || e.code === 'conflict' || e.code === 'forbidden' || e.code === 'invalid');
}

export const MAX_BODY_CHARS = 4000;

/** The AI that owns a channel when no person does. */
export function aiOwnerOf(channel: Channel): AiOwner {
  return channel === 'decoy' ? 'decoy' : 'assistant';
}

/** Who sends inbound messages on a channel: the shopper or the scammer. */
export function inboundRoleOf(channel: Channel): 'customer' | 'scammer' {
  return channel === 'decoy' ? 'scammer' : 'customer';
}

const SCHEMA_VERSION = 2;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS conversations (
  id            TEXT PRIMARY KEY,
  channel       TEXT NOT NULL CHECK (channel IN ('shop', 'decoy')),
  owner         TEXT NOT NULL CHECK (owner IN ('assistant', 'staff', 'decoy')),
  version       INTEGER NOT NULL DEFAULT 0,
  assignee      TEXT,
  waiting_human INTEGER NOT NULL DEFAULT 0,
  waiting_since TEXT,
  source_id     TEXT REFERENCES conversations(id),
  meta          TEXT NOT NULL DEFAULT '{}',
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS conversations_by_update ON conversations (updated_at);

CREATE TABLE IF NOT EXISTS messages (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  role            TEXT NOT NULL CHECK (role IN ('customer', 'assistant', 'staff', 'decoy', 'scammer', 'system')),
  body            TEXT NOT NULL,
  author          TEXT,
  visibility      TEXT NOT NULL DEFAULT 'all' CHECK (visibility IN ('all', 'staff')),
  meta            TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS messages_by_conversation ON messages (conversation_id, id);

CREATE TABLE IF NOT EXISTS events (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  type            TEXT NOT NULL,
  actor           TEXT,
  from_owner      TEXT,
  to_owner        TEXT,
  version         INTEGER NOT NULL,
  detail          TEXT NOT NULL DEFAULT '{}',
  created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_by_conversation ON events (conversation_id, id);

CREATE TABLE IF NOT EXISTS evidence (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  kind            TEXT NOT NULL CHECK (kind IN ('bank_account', 'link', 'phone')),
  value           TEXT NOT NULL,
  detail          TEXT NOT NULL DEFAULT '{}',
  message_id      INTEGER REFERENCES messages(id),
  quote           TEXT,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by     TEXT,
  reviewed_at     TEXT,
  created_at      TEXT NOT NULL,
  UNIQUE (conversation_id, kind, value)
);
CREATE INDEX IF NOT EXISTS evidence_by_value ON evidence (kind, value, status);
`;

type Row = Record<string, unknown>;

function parseJson(value: unknown): Record<string, unknown> {
  if (typeof value !== 'string' || !value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function toConversation(r: Row): Conversation {
  return {
    id: String(r.id),
    channel: r.channel as Channel,
    owner: r.owner as Owner,
    version: Number(r.version),
    assignee: (r.assignee as string | null) ?? null,
    waitingHuman: Number(r.waiting_human) === 1,
    waitingSince: (r.waiting_since as string | null) ?? null,
    sourceId: (r.source_id as string | null) ?? null,
    meta: parseJson(r.meta),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function toMessage(r: Row): Message {
  return {
    id: Number(r.id),
    conversationId: String(r.conversation_id),
    role: r.role as Role,
    body: String(r.body),
    author: (r.author as string | null) ?? null,
    visibility: r.visibility as Visibility,
    meta: parseJson(r.meta),
    createdAt: String(r.created_at),
  };
}

function toEvent(r: Row): ConversationEvent {
  return {
    id: Number(r.id),
    conversationId: String(r.conversation_id),
    type: String(r.type),
    actor: (r.actor as string | null) ?? null,
    fromOwner: (r.from_owner as Owner | null) ?? null,
    toOwner: (r.to_owner as Owner | null) ?? null,
    version: Number(r.version),
    detail: parseJson(r.detail),
    createdAt: String(r.created_at),
  };
}

function toEvidence(r: Row): Evidence {
  return {
    id: Number(r.id),
    conversationId: String(r.conversation_id),
    kind: r.kind as EvidenceKind,
    value: String(r.value),
    detail: parseJson(r.detail),
    messageId: r.message_id == null ? null : Number(r.message_id),
    quote: (r.quote as string | null) ?? null,
    status: r.status as EvidenceStatus,
    reviewedBy: (r.reviewed_by as string | null) ?? null,
    reviewedAt: (r.reviewed_at as string | null) ?? null,
    createdAt: String(r.created_at),
  };
}

const EVIDENCE_KINDS: EvidenceKind[] = ['bank_account', 'link', 'phone'];

function cleanBody(body: string): string {
  const text = String(body ?? '').trim();
  if (!text) throw new OwnershipError('invalid', 'The message is empty.');
  if (text.length > MAX_BODY_CHARS) throw new OwnershipError('invalid', `The message is longer than ${MAX_BODY_CHARS} characters.`);
  return text;
}

function cleanActor(actor: string): string {
  const name = String(actor ?? '').trim().slice(0, 128);
  if (!name) throw new OwnershipError('invalid', 'A staff member is required.');
  return name;
}

export interface StoreOptions {
  /** Clock, for tests. */
  now?: () => Date;
}

export class ConversationStore {
  #db: DatabaseSync;
  #now: () => Date;

  /** `file` is a path to the SQLite database, or ':memory:'. */
  constructor(file: string, options: StoreOptions = {}) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.#db = new DatabaseSync(file);
    this.#now = options.now ?? (() => new Date());
    this.#db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
    const current = Number((this.#db.prepare('PRAGMA user_version').get() as Row).user_version);
    if (current < SCHEMA_VERSION) {
      this.#db.exec(SCHEMA);
      this.#db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    }
  }

  close(): void {
    this.#db.close();
  }

  #stamp(): string {
    return this.#now().toISOString();
  }

  #tx<T>(fn: () => T): T {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.#db.exec('COMMIT');
      return result;
    } catch (err) {
      this.#db.exec('ROLLBACK');
      throw err;
    }
  }

  #require(id: string): Conversation {
    const row = this.#db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) as Row | undefined;
    if (!row) throw new OwnershipError('not_found', 'No such conversation.');
    return toConversation(row);
  }

  #event(c: Conversation, type: string, actor: string | null, toOwner: Owner | null, version: number, detail: Record<string, unknown> = {}) {
    this.#db
      .prepare('INSERT INTO events (conversation_id, type, actor, from_owner, to_owner, version, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(c.id, type, actor, c.owner, toOwner, version, JSON.stringify(detail), this.#stamp());
  }

  #insertMessage(conversationId: string, role: Role, body: string, author: string | null, visibility: Visibility, meta: Record<string, unknown>): Message {
    const at = this.#stamp();
    const res = this.#db
      .prepare('INSERT INTO messages (conversation_id, role, body, author, visibility, meta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(conversationId, role, body, author, visibility, JSON.stringify(meta), at);
    this.#db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(at, conversationId);
    return { id: Number(res.lastInsertRowid), conversationId, role, body, author, visibility, meta, createdAt: at };
  }

  create(input: { channel?: Channel; sourceId?: string | null; meta?: Record<string, unknown> } = {}): Conversation {
    const channel: Channel = input.channel === 'decoy' ? 'decoy' : 'shop';
    const id = randomUUID();
    const at = this.#stamp();
    return this.#tx(() => {
      if (input.sourceId) this.#require(input.sourceId);
      this.#db
        .prepare('INSERT INTO conversations (id, channel, owner, version, source_id, meta, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?)')
        .run(id, channel, aiOwnerOf(channel), input.sourceId ?? null, JSON.stringify(input.meta ?? {}), at, at);
      const c = this.#require(id);
      this.#event(c, 'created', null, c.owner, 0);
      return c;
    });
  }

  get(id: string): Conversation | null {
    const row = this.#db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) as Row | undefined;
    return row ? toConversation(row) : null;
  }

  /** A message from the outside party: the shopper on "shop", the scammer on "decoy". */
  addInbound(id: string, body: string, meta: Record<string, unknown> = {}): { message: Message; conversation: Conversation } {
    const text = cleanBody(body);
    return this.#tx(() => {
      const c = this.#require(id);
      const message = this.#insertMessage(id, inboundRoleOf(c.channel), text, null, 'all', meta);
      return { message, conversation: this.#require(id) };
    });
  }

  /** Ask to write an AI reply. Null when a person owns the conversation: the AI must stay silent. */
  beginReply(id: string): ReplyTicket | null {
    const c = this.#require(id);
    if (c.owner === 'staff') return null;
    return { conversationId: c.id, owner: c.owner, version: c.version };
  }

  /**
   * Write the AI reply if the owner and version are still the ones on the
   * ticket. Returns null, and logs `reply_dropped`, when they are not.
   */
  commitReply(ticket: ReplyTicket, body: string, meta: Record<string, unknown> = {}): Message | null {
    return this.commitReplies(ticket, [{ body, meta }])?.[0] ?? null;
  }

  /**
   * Several messages in a row from one reply (the decoy sends short ones, as
   * people do): all of them or, when the owner or version changed, none.
   */
  commitReplies(ticket: ReplyTicket, parts: { body: string; meta?: Record<string, unknown> }[]): Message[] | null {
    const texts = parts.map((p) => cleanBody(p.body));
    if (!texts.length) throw new OwnershipError('invalid', 'The message is empty.');
    return this.#tx(() => {
      const c = this.#require(ticket.conversationId);
      if (c.owner !== ticket.owner || c.version !== ticket.version) {
        const chars = texts.reduce((n, t) => n + t.length, 0);
        this.#event(c, 'reply_dropped', ticket.owner, null, c.version, { ticket_owner: ticket.owner, ticket_version: ticket.version, chars, ...(texts.length > 1 ? { messages: texts.length } : {}) });
        return null;
      }
      return texts.map((text, i) => this.#insertMessage(c.id, ticket.owner, text, null, 'all', parts[i].meta ?? {}));
    });
  }

  /** The shopper asked for a person. The AI keeps answering until someone takes over. */
  requestHuman(id: string, reason = ''): Conversation {
    return this.#tx(() => {
      const c = this.#require(id);
      if (c.owner === 'staff' || c.waitingHuman) return c;
      const at = this.#stamp();
      this.#db.prepare('UPDATE conversations SET waiting_human = 1, waiting_since = ?, updated_at = ? WHERE id = ?').run(at, at, id);
      this.#event(c, 'human_requested', null, null, c.version, reason ? { reason: reason.slice(0, 300) } : {});
      return this.#require(id);
    });
  }

  /**
   * A staff member takes the conversation. From now on beginReply() returns
   * null and any reply still in flight is dropped. Pass the version the staff
   * member was looking at, so two people cannot both take it.
   */
  takeOver(id: string, staff: string, expectedVersion?: number): Conversation {
    const who = cleanActor(staff);
    return this.#tx(() => {
      const c = this.#require(id);
      if (c.owner === 'staff') {
        if (c.assignee === who) return c;
        throw new OwnershipError('conflict', `Already handled by ${c.assignee}.`);
      }
      if (expectedVersion !== undefined && expectedVersion !== c.version) {
        throw new OwnershipError('conflict', 'The conversation changed. Reload and try again.');
      }
      const version = c.version + 1;
      this.#db
        .prepare("UPDATE conversations SET owner = 'staff', assignee = ?, version = ?, waiting_human = 0, waiting_since = NULL, updated_at = ? WHERE id = ?")
        .run(who, version, this.#stamp(), id);
      this.#event(c, 'take_over', who, 'staff', version);
      return this.#require(id);
    });
  }

  /** The staff member who owns the conversation gives it back to the channel's AI. */
  handBack(id: string, staff: string, note = ''): Conversation {
    const who = cleanActor(staff);
    return this.#tx(() => {
      const c = this.#require(id);
      if (c.owner !== 'staff') throw new OwnershipError('conflict', 'Nobody owns this conversation.');
      if (c.assignee !== who) throw new OwnershipError('forbidden', `Only ${c.assignee} can hand it back.`);
      const to = aiOwnerOf(c.channel);
      const version = c.version + 1;
      this.#db.prepare('UPDATE conversations SET owner = ?, assignee = NULL, version = ?, updated_at = ? WHERE id = ?').run(to, version, this.#stamp(), id);
      this.#event(c, 'hand_back', who, to, version, note ? { note: note.slice(0, 500) } : {});
      return this.#require(id);
    });
  }

  /** A staff message to the shopper or scammer; only the owning staff member may write. */
  addStaffMessage(id: string, staff: string, body: string, meta: Record<string, unknown> = {}): Message {
    const who = cleanActor(staff);
    const text = cleanBody(body);
    return this.#tx(() => {
      const c = this.#require(id);
      if (c.owner !== 'staff') throw new OwnershipError('conflict', 'Take the conversation before replying.');
      if (c.assignee !== who) throw new OwnershipError('forbidden', `Handled by ${c.assignee}.`);
      return this.#insertMessage(id, 'staff', text, who, 'all', meta);
    });
  }

  /**
   * A note only the staff console shows: the AI's briefing, a suggested reply,
   * a verification result. Allowed whoever owns the conversation, because it
   * never reaches the shopper.
   */
  addStaffNote(id: string, role: 'assistant' | 'decoy' | 'system', body: string, meta: Record<string, unknown> = {}): Message {
    const text = cleanBody(body);
    return this.#tx(() => {
      this.#require(id);
      return this.#insertMessage(id, role, text, null, 'staff', meta);
    });
  }

  /**
   * Changes the conversation's `meta`, read and written in one transaction:
   * `change` gets the current meta and returns the new one (e.g. the summary
   * of its message checks, lib/verify/view.ts). Not an owner change and not
   * activity, so neither `version` nor `updatedAt` moves.
   */
  updateMeta(id: string, change: (meta: Record<string, unknown>) => Record<string, unknown>): Conversation {
    return this.#tx(() => {
      const c = this.#require(id);
      const next = change({ ...c.meta });
      this.#db.prepare('UPDATE conversations SET meta = ? WHERE id = ?').run(JSON.stringify(next && typeof next === 'object' ? next : {}), id);
      return this.#require(id);
    });
  }

  /** Messages after `after` (a message id), oldest first. Shoppers never see staff-only notes. */
  messages(id: string, options: { after?: number; audience?: Audience; limit?: number } = {}): Message[] {
    const after = Math.max(0, Math.floor(options.after ?? 0));
    const limit = Math.min(500, Math.max(1, Math.floor(options.limit ?? 200)));
    const staffOnly = options.audience === 'staff' ? '' : "AND visibility = 'all'";
    const rows = this.#db
      .prepare(`SELECT * FROM messages WHERE conversation_id = ? AND id > ? ${staffOnly} ORDER BY id LIMIT ?`)
      .all(id, after, limit) as Row[];
    return rows.map(toMessage);
  }

  /** For the staff console: people waiting first, then most recently active. */
  list(filter: { channel?: Channel; owner?: Owner; waitingHuman?: boolean; limit?: number } = {}): ConversationSummary[] {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (filter.channel) {
      where.push('c.channel = ?');
      args.push(filter.channel);
    }
    if (filter.owner) {
      where.push('c.owner = ?');
      args.push(filter.owner);
    }
    if (filter.waitingHuman !== undefined) {
      where.push('c.waiting_human = ?');
      args.push(filter.waitingHuman ? 1 : 0);
    }
    const limit = Math.min(200, Math.max(1, Math.floor(filter.limit ?? 50)));
    const sql = `
      SELECT c.*, m.role AS last_role, m.body AS last_body, m.created_at AS last_at
      FROM conversations c
      LEFT JOIN messages m ON m.id = (SELECT MAX(id) FROM messages WHERE conversation_id = c.id AND visibility = 'all')
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY c.waiting_human DESC, c.updated_at DESC
      LIMIT ?`;
    const rows = this.#db.prepare(sql).all(...args, limit) as Row[];
    return rows.map((r) => ({
      ...toConversation(r),
      lastMessage: r.last_body == null ? null : { role: r.last_role as Role, body: String(r.last_body), createdAt: String(r.last_at) },
    }));
  }

  events(id: string): ConversationEvent[] {
    const rows = this.#db.prepare('SELECT * FROM events WHERE conversation_id = ? ORDER BY id').all(id) as Row[];
    return rows.map(toEvent);
  }

  /**
   * Records what was found in a conversation. A value already recorded there
   * keeps its status; only the details it lacked (bank, holder…) are filled in.
   * Returns the evidence that is new.
   */
  addEvidence(conversationId: string, items: EvidenceInput[]): Evidence[] {
    return this.#tx(() => {
      this.#require(conversationId);
      const added: Evidence[] = [];
      for (const item of items) {
        const value = String(item.value ?? '').trim().slice(0, 300);
        if (!value || !EVIDENCE_KINDS.includes(item.kind)) continue;
        const detail = item.detail ?? {};
        const existing = this.#db.prepare('SELECT * FROM evidence WHERE conversation_id = ? AND kind = ? AND value = ?').get(conversationId, item.kind, value) as Row | undefined;
        if (existing) {
          const before = parseJson(existing.detail);
          const filled = { ...detail, ...Object.fromEntries(Object.entries(before).filter(([, v]) => v != null && v !== '')) };
          this.#db.prepare('UPDATE evidence SET detail = ? WHERE id = ?').run(JSON.stringify(filled), Number(existing.id));
          continue;
        }
        const res = this.#db
          .prepare('INSERT INTO evidence (conversation_id, kind, value, detail, message_id, quote, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(conversationId, item.kind, value, JSON.stringify(detail), item.messageId ?? null, item.quote ? String(item.quote).slice(0, 300) : null, this.#stamp());
        added.push(toEvidence(this.#db.prepare('SELECT * FROM evidence WHERE id = ?').get(Number(res.lastInsertRowid)) as Row));
      }
      return added;
    });
  }

  /** The evidence of one conversation, oldest first. */
  evidence(conversationId: string): Evidence[] {
    return (this.#db.prepare('SELECT * FROM evidence WHERE conversation_id = ? ORDER BY id').all(conversationId) as Row[]).map(toEvidence);
  }

  /** A staff member approves (into the warning list) or rejects a piece of evidence; logged as an event. */
  reviewEvidence(id: number, staff: string, status: 'approved' | 'rejected' | 'pending'): Evidence {
    const who = cleanActor(staff);
    if (status !== 'approved' && status !== 'rejected' && status !== 'pending') throw new OwnershipError('invalid', 'Unknown status.');
    return this.#tx(() => {
      const row = this.#db.prepare('SELECT * FROM evidence WHERE id = ?').get(id) as Row | undefined;
      if (!row) throw new OwnershipError('not_found', 'No such evidence.');
      const before = toEvidence(row);
      const at = status === 'pending' ? null : this.#stamp();
      this.#db.prepare('UPDATE evidence SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?').run(status, status === 'pending' ? null : who, at, id);
      const c = this.#require(before.conversationId);
      this.#event(c, 'evidence_reviewed', who, null, c.version, { evidence: id, kind: before.kind, from: before.status, to: status });
      return toEvidence(this.#db.prepare('SELECT * FROM evidence WHERE id = ?').get(id) as Row);
    });
  }

  /** How often a value was approved as evidence, across all conversations; null when never. */
  reported(kind: EvidenceKind, value: string): Report | null {
    const rows = this.#db
      .prepare("SELECT * FROM evidence WHERE kind = ? AND value = ? AND status = 'approved' ORDER BY reviewed_at")
      .all(kind, String(value ?? '').trim()) as Row[];
    if (!rows.length) return null;
    const list = rows.map(toEvidence);
    const banks = new Map<string, number>();
    for (const e of list) {
      const bank = typeof e.detail.bank === 'string' ? e.detail.bank.trim() : '';
      if (bank) banks.set(bank, (banks.get(bank) ?? 0) + 1);
    }
    return {
      kind,
      value: list[0].value,
      reports: list.length,
      firstAt: list[0].reviewedAt ?? list[0].createdAt,
      lastAt: list[list.length - 1].reviewedAt ?? list[list.length - 1].createdAt,
      banks: [...banks.entries()].sort((a, b) => b[1] - a[1]).map(([b]) => b),
    };
  }

  /** How many AI replies were stopped because a person had taken over (for the demo and the report). */
  droppedReplies(id?: string): number {
    const row = (id
      ? this.#db.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'reply_dropped' AND conversation_id = ?").get(id)
      : this.#db.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'reply_dropped'").get()) as Row;
    return Number(row.n);
  }
}
