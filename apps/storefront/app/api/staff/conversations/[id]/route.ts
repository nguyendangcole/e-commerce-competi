import type { NextRequest } from 'next/server';
import { conversations } from '@/lib/conversations';
import { fail, ok, requireStaff } from '@/lib/conversations/http';
import { staffConversation } from '@/lib/conversations/views';

export const dynamic = 'force-dynamic';

/**
 * GET /api/staff/conversations/<id>?after=<message id>
 *   → { staff, conversation, messages, droppedReplies, evidence? }
 *
 * Everything in the conversation, staff-only notes included. `droppedReplies`
 * counts the AI replies that were stopped because a person had taken over.
 * A decoy conversation also has its `evidence` (lib/conversations/store.ts), to review.
 *
 * Errors: 401 unauthorized, 404 not_found.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireStaff();
  if ('response' in auth) return auth.response;
  const { id } = await params;
  const store = conversations();
  const conversation = store.get(id.slice(0, 64));
  if (!conversation) return fail(404, 'not_found', 'No such conversation.');
  const after = Number(req.nextUrl.searchParams.get('after')) || 0;
  return ok({
    staff: auth.staff,
    conversation: staffConversation(conversation),
    messages: store.messages(conversation.id, { after, audience: 'staff', limit: 500 }),
    droppedReplies: store.droppedReplies(conversation.id),
    ...(conversation.channel === 'decoy' ? { evidence: store.evidence(conversation.id) } : {}),
  });
}
