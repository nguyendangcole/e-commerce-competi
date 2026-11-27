import type { NextRequest } from 'next/server';
import { simulatorCatalogue, simulatorEnabled } from '@/lib/kiosk';
import { fail, guard, ok } from '../_shared';

export const dynamic = 'force-dynamic';

/** GET /api/kiosk/simulator → the scan simulator's product list (off with KIOSK_SIMULATOR=0). */
export async function GET(req: NextRequest) {
  const blocked = guard(req, 'simulator', 60);
  if (blocked) return blocked;
  if (!simulatorEnabled()) return fail(404, 'not_found', 'The simulator is off.');
  return ok({ products: await simulatorCatalogue() });
}
