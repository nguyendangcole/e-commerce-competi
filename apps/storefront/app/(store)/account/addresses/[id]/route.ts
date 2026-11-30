import { NextResponse, type NextRequest } from 'next/server';
import { siteUrl } from '@/lib/origin';

/**
 * GET /account/addresses/<id>[?_method=delete] — the Xóa link's href when
 * scripts are off. Deleting on a GET would be forgeable, so it only returns to
 * the address book; the POST (lib/handlers/account.ts) does the work.
 */
export function GET(req: NextRequest) {
  return NextResponse.redirect(siteUrl(req, '/account/addresses'), 303);
}
