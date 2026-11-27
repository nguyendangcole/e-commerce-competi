import type { NextRequest, NextResponse } from 'next/server';
import type { readBody } from '../forms';

export type FormBody = Awaited<ReturnType<typeof readBody>>;

/** Returns a response for the POST paths it owns, or null to let the next handler try. */
export type FormHandler = (req: NextRequest, path: string[], body: FormBody) => Promise<NextResponse | null>;

/** Where to send the shopper after a form: the page the form was on, same-origin paths only. */
export function returnTo(body: FormBody, fallback: string): string {
  const r = body.get('return_to') ?? '';
  return r.startsWith('/') && !r.startsWith('//') ? r : fallback;
}
