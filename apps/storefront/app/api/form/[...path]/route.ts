import { NextResponse, type NextRequest } from 'next/server';
import { readBody } from '@/lib/forms';
import type { FormHandler } from '@/lib/handlers/types';
import { handleCartForm } from '@/lib/handlers/cart';
import { handleContactForm } from '@/lib/handlers/contact';
import { handleCommentForm } from '@/lib/handlers/comments';
import { handleAccountForm } from '@/lib/handlers/account';
import { handleCheckoutForm } from '@/lib/handlers/checkout';

export const dynamic = 'force-dynamic';


/**
 * Every storefront form POST lands here (middleware.ts rewrites POST <path> →
 * /api/form/<path>). Each handler returns a response for the paths it owns, or
 * null to pass. Responses are 303 redirects (Post/Redirect/Get).
 */
const HANDLERS: FormHandler[] = [handleCartForm, handleContactForm, handleCommentForm, handleAccountForm, handleCheckoutForm];

export async function POST(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const body = await readBody(req);
  for (const handler of HANDLERS) {
    const res = await handler(req, path, body);
    if (res) return res;
  }
  return NextResponse.json({ status: 404, message: 'Not Found' }, { status: 404 });
}
