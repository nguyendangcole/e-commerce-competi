import { NextResponse, type NextRequest } from 'next/server';
import { conversations } from '@/lib/conversations';
import { publicConversation } from '@/lib/conversations/views';
import { clientIp, rateLimited } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * POST /api/conversations → { conversation }
 *
 * Starts a server-side shop conversation owned by the assistant. The id it
 * returns is what the shopper's browser keeps and polls with
 * (GET /api/conversations/<id>).
 *
 * Errors: { error: { code, message } } with 429 rate_limited.
 */
export async function POST(req: NextRequest) {
  const wait = rateLimited('conversations-create', clientIp(req), 10, 60_000);
  if (wait) {
    return NextResponse.json(
      { error: { code: 'rate_limited', message: 'Too many new conversations — try again in a moment.' } },
      { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': String(wait) } }
    );
  }
  const conversation = conversations().create({ channel: 'shop' });
  return NextResponse.json({ conversation: publicConversation(conversation) }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
