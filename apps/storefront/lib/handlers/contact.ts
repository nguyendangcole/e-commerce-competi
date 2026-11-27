import { NextResponse, type NextRequest } from 'next/server';
import { store } from '../data/store';
import { formRedirectUrl, isEmail } from '../forms';
import { returnTo, type FormBody } from './types';

/**
 * POST /contact (or the page's own URL) — Haravan's two contact-endpoint forms:
 *   form_type=customer → newsletter signup (footer, band, popup);
 *   form_type=contact  → contact page and the product page's back-in-stock form.
 */
export async function handleContactForm(req: NextRequest, path: string[], body: FormBody): Promise<NextResponse | null> {
  const posted = body.get('form_type');
  const isContactPath = path.length === 1 && path[0] === 'contact';
  // Also claimed when posted to the page's own URL (/ arrives as 'root').
  if (!isContactPath && posted !== 'customer' && posted !== 'contact') return null;
  const formType = posted === 'customer' ? 'customer' : 'contact';
  const pagePath = isContactPath || path[0] === 'root' ? '/' : `/${path.join('/')}`;
  const back = returnTo(body, pagePath);
  const contact = body.group('contact');
  const email = (contact.email ?? '').trim();
  const done = (outcome: { ok: true } | { error: string }) =>
    NextResponse.redirect(formRedirectUrl(req, back, formType, outcome, 'contact_form'), 303);

  if (!isEmail(email)) return done({ error: 'email_invalid' });

  try {
    const s = await store();
    if (formType === 'customer') {
      await s.subscribeNewsletter(email, contact.tags || back);
    } else {
      const text = (contact.body ?? '').trim();
      if (!text) return done({ error: 'body_required' });
      await s.createContactMessage({
        name: contact.name?.trim() || null,
        email,
        phone: contact.phone?.trim() || null,
        body: text,
      });
    }
  } catch (err) {
    console.error('[contact]', err);
    return done({ error: 'server' });
  }
  return done({ ok: true });
}
