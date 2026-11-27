import type { NextRequest } from 'next/server';
import { getCatalog } from '@/lib/data/catalog';
import { store } from '@/lib/data/store';
import { KIOSK_STRINGS } from '@/lib/kiosk-i18n';
import { fail, guard, langOf, ok } from '../_shared';

export const dynamic = 'force-dynamic';

const REASONS = { size: 'Another size / colour', fitting_room: 'Open a fitting room', question: 'More advice', other: 'Something else' } as const;

/**
 * POST /api/kiosk/staff { session_id, reason, handle?, size?, note?, lang? } → { ok, reply }
 * Saved as a contact message for now (spec § 6.1); real-time staff alerts come later.
 */
export async function POST(req: NextRequest) {
  const blocked = guard(req, 'staff', 6);
  if (blocked) return blocked;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const reason = typeof body?.reason === 'string' && body.reason in REASONS ? (body.reason as keyof typeof REASONS) : null;
  if (!reason) return fail(400, 'invalid', 'Pick a reason.');
  const lang = langOf(body?.lang);
  const catalog = await getCatalog();
  const product = typeof body?.handle === 'string' ? catalog.products.find((p) => p.handle === body.handle) : null;
  const size = typeof body?.size === 'string' ? body.size.slice(0, 10) : null;
  const note = typeof body?.note === 'string' ? body.note.slice(0, 300) : null;
  try {
    await (await store()).createContactMessage({
      name: 'In-store kiosk',
      email: catalog.shop.email,
      phone: null,
      body: [
        `[Kiosk] ${REASONS[reason]}`,
        product ? `Product: ${product.title} (${product.variants[0]?.sku?.replace(/-[^-]+$/, '') ?? product.handle})` : null,
        size ? `Size: ${size}` : null,
        note ? `Note: ${note}` : null,
        `Session: ${String(body?.session_id ?? '').slice(0, 40)}`,
      ]
        .filter(Boolean)
        .join('\n'),
    });
  } catch (err) {
    console.error('[kiosk/staff]', err);
    return fail(503, 'unavailable', KIOSK_STRINGS[lang]['staff.failed']);
  }
  return ok({ ok: true, reply: KIOSK_STRINGS[lang]['staff.sent'] });
}
