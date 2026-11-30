import { NextResponse, type NextRequest } from 'next/server';
import { endSession } from '@/lib/auth';
import { siteUrl } from '@/lib/origin';

/** GET /account/logout — Haravan's sign-out link. */
export async function GET(req: NextRequest) {
  await endSession();
  return NextResponse.redirect(siteUrl(req, '/'), 303);
}
