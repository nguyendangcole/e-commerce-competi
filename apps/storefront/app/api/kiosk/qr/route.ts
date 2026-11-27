import type { NextRequest } from 'next/server';
import QRCode from 'qrcode';
import { fail, guard, ok, originOf } from '../_shared';

export const dynamic = 'force-dynamic';

/** GET /api/kiosk/qr?path=/pages/returns-policy → { url, svg }: a store page to open on the shopper's phone. */
export async function GET(req: NextRequest) {
  const blocked = guard(req, 'qr', 60);
  if (blocked) return blocked;
  const path = req.nextUrl.searchParams.get('path') ?? '';
  // Same-site paths only.
  if (!/^\/(?!\/)[\w\-./?=&%]*$/.test(path) || path.length > 300) return fail(400, 'invalid', 'Not a store page.');
  const url = `${originOf(req)}${path}${path.includes('?') ? '&' : '?'}utm_source=kiosk`;
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  return ok({ url, svg });
}
