import 'server-only';
import path from 'node:path';
import { ConversationStore } from './store';

export * from './store';

/**
 * The app's conversation store: one SQLite file shared by every route.
 * CONVERSATIONS_DB overrides the path (the Docker image keeps it on a volume).
 * Kept on globalThis so `next dev` reloads don't open a second connection.
 */
const g = globalThis as typeof globalThis & { __conversationStore?: ConversationStore };

export function conversations(): ConversationStore {
  const cached = g.__conversationStore;
  // After a `next dev` reload the cached store can be an older version of the class, without
  // the methods added since: open a new one. (The old connection is left alone; dev only.)
  if (cached && Object.getOwnPropertyNames(ConversationStore.prototype).every((k) => k in cached)) return cached;
  const file = process.env.CONVERSATIONS_DB?.trim() || path.join(process.cwd(), '.data/conversations.db');
  g.__conversationStore = new ConversationStore(file);
  return g.__conversationStore;
}
