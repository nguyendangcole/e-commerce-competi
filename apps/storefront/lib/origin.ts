import type { NextRequest } from 'next/server';

/**
 * The origin the browser reached us on. Behind Caddy, `next start -H 0.0.0.0`
 * makes req.nextUrl.origin `https://0.0.0.0:3000`, so redirects built from it
 * send the browser nowhere. The proxy's Host / X-Forwarded-* headers carry the
 * real one; without a proxy (next dev) Host is already right.
 */
export function publicOrigin(req: NextRequest): string {
  const first = (name: string) => req.headers.get(name)?.split(',')[0].trim() || null;
  const host = first('x-forwarded-host') || first('host');
  const proto = first('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '');
  return host ? `${proto}://${host}` : req.nextUrl.origin;
}

/** Absolute URL for a path on this site, as the browser sees it. */
export function siteUrl(req: NextRequest, path: string): URL {
  return new URL(path, publicOrigin(req));
}
