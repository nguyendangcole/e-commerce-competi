import { NextResponse, type NextRequest } from 'next/server';
import { endSession } from '@/lib/auth';

/** GET /account/logout — Haravan's sign-out link. */
export async function GET(req: NextRequest) {
  await endSession();
  return NextResponse.redirect(new URL('/', req.nextUrl.origin), 303);
}
