import 'server-only';
import { conversations, type Conversation } from '@/lib/conversations';
import { llm } from '@/lib/llm';
import { briefInput, writeBrief, type Brief } from './brief';

export * from './brief';

/**
 * Writes (or rewrites) the briefing card of a shop conversation into
 * `meta.brief`, for the staff console. Staff only: the shopper's views never
 * include meta. Returns null for a conversation that has nothing to brief.
 */
export async function briefConversation(id: string, opts: { signal?: AbortSignal } = {}): Promise<Conversation | null> {
  const store = conversations();
  const c = store.get(id);
  if (!c || c.channel !== 'shop') return null;
  const messages = store.messages(id, { audience: 'staff', limit: 500 });
  if (!messages.some((m) => m.role === 'customer')) return null;
  const brief = await writeBrief(briefInput(c.meta, messages, store.events(id)), {
    llm: llm(),
    signal: opts.signal,
    onFallback: (reason) => console.warn('[brief] from template:', reason),
  });
  return store.updateMeta(id, (meta) => {
    // A newer card written meanwhile wins.
    const current = meta.brief as Brief | undefined;
    return current && current.upTo > brief.upTo ? meta : { ...meta, brief };
  });
}

/** Is the card missing or older than the conversation's last message? */
export function briefStale(c: Conversation, lastMessageId: number): boolean {
  const b = c.meta.brief as Brief | undefined;
  return !b || b.upTo < lastMessageId;
}

/** For after(): writes the card in the background, never throws. */
export async function briefInBackground(id: string): Promise<void> {
  try {
    await briefConversation(id);
  } catch (err) {
    console.warn('[brief] failed:', err instanceof Error ? err.message : err);
  }
}
