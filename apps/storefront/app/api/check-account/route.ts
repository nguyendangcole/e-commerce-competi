import { NextResponse, type NextRequest } from 'next/server';
import { conversations } from '@/lib/conversations';
import { clientIp, rateLimited } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * GET /api/check-account?account=<number>  — "kiểm tra số tài khoản trước khi chuyển"
 *
 * For a wallet or bank app to ask before a transfer: has this account been
 * reported as receiving scam money? Only accounts a staff member approved
 * from the decoy's evidence count (lib/conversations/store.ts reported()).
 * Nothing about the conversations is returned.
 *
 * → 200 { account, reported: true, reports, banks, firstReportedAt, lastReportedAt, message }
 *       { account, reported: false, message }
 * Errors: 400 invalid, 429 rate_limited. Open to any origin (read-only).
 */
const CORS = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };

function reply(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...CORS, ...headers } });
}

export async function GET(req: NextRequest) {
  const wait = rateLimited('check-account', clientIp(req), 30, 60_000);
  if (wait) return reply({ error: { code: 'rate_limited', message: 'Too many requests.' } }, 429, { 'Retry-After': String(wait) });
  const account = (req.nextUrl.searchParams.get('account') ?? '').replace(/[\s.\-]/g, '');
  if (!/^\d{6,19}$/.test(account)) return reply({ error: { code: 'invalid', message: 'account: 6 to 19 digits.' } }, 400);
  const r = conversations().reported('bank_account', account);
  if (!r) {
    return reply({
      account,
      reported: false,
      message: 'Số tài khoản này chưa có trong danh sách cảnh báo. Điều đó không có nghĩa là an toàn: đừng chuyển tiền theo yêu cầu qua tin nhắn hay cuộc gọi lạ.',
    });
  }
  return reply({
    account,
    reported: true,
    reports: r.reports,
    banks: r.banks,
    firstReportedAt: r.firstAt,
    lastReportedAt: r.lastAt,
    message: `Số tài khoản này đã bị báo cáo là tài khoản nhận tiền lừa đảo (${r.reports} lần, đã có nhân viên xác nhận). Đừng chuyển tiền.`,
  });
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET, OPTIONS' } });
}
