import type { Conversation, Message, Owner, Role } from './store';

/** What the shopper's browser may see of a conversation. */
export interface PublicConversation {
  id: string;
  owner: Owner;
  version: number;
  /** Name of the staff member handling it, when one is. */
  staff: string | null;
  waitingHuman: boolean;
}

export interface PublicMessage {
  id: number;
  role: Role;
  body: string;
  /** Staff member's name for staff messages. */
  author: string | null;
  createdAt: string;
}

export function publicConversation(c: Conversation): PublicConversation {
  return { id: c.id, owner: c.owner, version: c.version, staff: c.owner === 'staff' ? c.assignee : null, waitingHuman: c.waitingHuman };
}

export function publicMessage(m: Message): PublicMessage {
  return { id: m.id, role: m.role, body: m.body, author: m.role === 'staff' ? m.author : null, createdAt: m.createdAt };
}

/** A short name for the staff console: "Khách #1A2B". */
export function conversationLabel(c: Pick<Conversation, 'id' | 'channel'>): string {
  const tag = c.id.replace(/-/g, '').slice(0, 4).toUpperCase();
  return c.channel === 'decoy' ? `Mồi nhử #${tag}` : `Khách #${tag}`;
}

/** The staff console sees everything, plus a label. */
export function staffConversation<T extends Conversation>(c: T): T & { label: string } {
  return { ...c, label: conversationLabel(c) };
}

/** The "scammer" side of a decoy conversation (/mo-phong): no notes, no evidence. */
export interface DecoyChannelConversation {
  id: string;
  /** "decoy": the decoy AI answers; "staff": a person answers as the same character. */
  owner: Owner;
  persona: string;
}

export interface DecoyChannelMessage {
  id: number;
  /** A staff member who took over writes as the decoy character, so their messages are "decoy" here. */
  role: 'scammer' | 'decoy';
  body: string;
  createdAt: string;
}

export function decoyChannelConversation(c: Conversation, persona: string): DecoyChannelConversation {
  return { id: c.id, owner: c.owner, persona };
}

/** Null for anything the scammer side must not see. */
export function decoyChannelMessage(m: Message): DecoyChannelMessage | null {
  if (m.visibility !== 'all') return null;
  if (m.role === 'scammer') return { id: m.id, role: 'scammer', body: m.body, createdAt: m.createdAt };
  if (m.role === 'decoy' || m.role === 'staff') return { id: m.id, role: 'decoy', body: m.body, createdAt: m.createdAt };
  return null;
}
