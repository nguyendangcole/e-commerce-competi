import { NextResponse, type NextRequest } from 'next/server';
import { parseProfile } from '@/lib/assistant';
import { coloursTool, contactTool, orderTool, ordersTool, requestTool, sizeTool, ToolError } from '@/lib/assistant-tools';
import { sessionCustomerId } from '@/lib/auth';
import { clientIp, rateLimited } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * POST /api/assistant/tools/<tool> — the assistant's tools
 * (lib/assistant-tools.ts; contract in docs/ASSISTANT-WORKSPACE.md § 7):
 * size · colours · orders · order · request · contact. JSON in, JSON out.
 *
 * Errors: { error: { code, message, field? } } with 400 invalid | not_eligible,
 * 404 not_found | unknown_tool, 413 too_large, 429 rate_limited, 503 unavailable.
 */

const MAX_BODY = 16 * 1024;

function fail(status: number, code: string, message: string, extra?: { field?: string; headers?: Record<string, string> }) {
  return NextResponse.json(
    { error: { code, message, ...(extra?.field ? { field: extra.field } : {}) } },
    { status, headers: { 'Cache-Control': 'no-store', ...extra?.headers } }
  );
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return fail(413, 'too_large', 'Nội dung dài quá, bạn rút gọn giúp mình nhé.');

  const ip = clientIp(req);
  let wait = rateLimited('assistant-tools', ip, 30, 60_000);
  const customerId = await sessionCustomerId();
  // Order lookups by number + email: a tight hourly limit for guests, so order numbers can't be guessed.
  if (!wait && !customerId && (tool === 'order' || tool === 'request')) wait = rateLimited('order-lookup', ip, 10, 60 * 60_000);
  if (wait) return fail(429, 'rate_limited', 'Bạn thử nhiều lần quá, đợi một lát rồi thử lại nha.', { headers: { 'Retry-After': String(wait) } });

  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (typeof body !== 'object' || Array.isArray(body)) return fail(400, 'invalid', 'Dữ liệu gửi lên chưa đúng, bạn thử lại nhé.');

  try {
    let result: unknown;
    switch (tool) {
      case 'size':
        result = await sizeTool(body);
        break;
      case 'colours':
        result = await coloursTool(body, parseProfile(body.profile));
        break;
      case 'orders':
        result = await ordersTool(customerId);
        break;
      case 'order':
        result = await orderTool(body, customerId);
        break;
      case 'request':
        result = await requestTool(body, customerId);
        break;
      case 'contact':
        result = await contactTool(body);
        break;
      default:
        return fail(404, 'unknown_tool', 'Mình không có công cụ này.');
    }
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (err instanceof ToolError) return fail(err.status, err.code, err.message, { field: err.field });
    console.error(`[assistant:${tool}]`, err);
    return fail(503, 'unavailable', 'Bên mình đang trục trặc một chút, bạn thử lại sau ít phút nhé.');
  }
}
