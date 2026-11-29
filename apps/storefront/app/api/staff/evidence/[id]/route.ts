import type { NextRequest } from 'next/server';
import { conversations } from '@/lib/conversations';
import { fail, ok, ownershipFailure, requireStaff, sameOrigin } from '@/lib/conversations/http';
import { staffConversation } from '@/lib/conversations/views';
import { refreshDecoyStats } from '@/lib/decoy';

export const dynamic = 'force-dynamic';

/**
 * POST /api/staff/evidence/<id>  { status: "approved" | "rejected" | "pending" }
 *   → { evidence, conversation }
 *
 * A staff member decides on something the decoy collected. Only "approved"
 * evidence goes into the warning list (GET /api/check-account and the
 * message check, lib/verify); "pending" takes a decision back.
 *
 * Errors: 400 invalid, 401 unauthorized, 403 forbidden, 404 not_found.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return fail(403, 'forbidden', 'Cross-site request refused.');
  const auth = await requireStaff();
  if ('response' in auth) return auth.response;
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return fail(404, 'not_found', 'No such evidence.');
  const body = ((await req.json().catch(() => null)) ?? {}) as { status?: unknown };
  const status = body.status;
  if (status !== 'approved' && status !== 'rejected' && status !== 'pending') return fail(400, 'invalid', 'status: approved, rejected or pending.');
  const store = conversations();
  try {
    const evidence = store.reviewEvidence(id, auth.staff, status);
    const conversation = refreshDecoyStats(store, evidence.conversationId);
    return ok({ evidence, conversation: staffConversation(conversation) });
  } catch (err) {
    return ownershipFailure(err);
  }
}
