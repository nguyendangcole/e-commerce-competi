import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { kioskAuthorized, kioskEnabled } from '@/lib/kiosk';
import { clientIp, rateLimited } from '@/lib/rate-limit';
import { isKioskLang, KIOSK_DEFAULT_LANG, type KioskLang } from '@/lib/kiosk-i18n';

/** Shared by the /api/kiosk/* routes (docs/architecture/rfid_self_scan_kiosk.md § 6.1). */
export function fail(status: number, code: string, message: string) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function ok(data: unknown) {
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}

/** 404 when the kiosk is off, 401 without its token, 429 past `limit` calls a minute; else null. */
export function guard(req: NextRequest, bucket: string, limit: number): NextResponse | null {
  if (!kioskEnabled()) return fail(404, 'not_found', 'Not found.');
  if (!kioskAuthorized(req)) return fail(401, 'unauthorized', 'This kiosk is not authorised.');
  if (rateLimited(`kiosk:${bucket}`, clientIp(req), limit, 60_000)) return fail(429, 'rate_limited', 'Too many requests.');
  return null;
}

export function langOf(v: unknown): KioskLang {
  return isKioskLang(v) ? v : KIOSK_DEFAULT_LANG;
}

/** The origin the kiosk reached us on (a LAN address on the tablet), for QR links a phone can open. */
export function originOf(req: NextRequest): string {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '');
  return host ? `${proto}://${host}` : req.nextUrl.origin;
}
