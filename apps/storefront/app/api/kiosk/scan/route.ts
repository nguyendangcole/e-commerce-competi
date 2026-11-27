import type { NextRequest } from 'next/server';
import { cleanEpcs, lookupTags } from '@/lib/kiosk';
import { fail, guard, langOf, ok, originOf } from '../_shared';

export const dynamic = 'force-dynamic';

/**
 * POST /api/kiosk/scan { session_id, epcs: [{ epc, rssi? }] | string[], lang? }
 *   → { items: ScannedItem[], unknown: string[] }      (lib/kiosk.ts)
 */
export async function POST(req: NextRequest) {
  const blocked = guard(req, 'scan', 240);
  if (blocked) return blocked;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const epcs = cleanEpcs(body?.epcs);
  if (!epcs.length) return fail(400, 'empty', 'No valid EPC in the request.');
  try {
    return ok(await lookupTags(epcs, langOf(body?.lang), originOf(req)));
  } catch (err) {
    console.error('[kiosk/scan]', err);
    return fail(503, 'unavailable', 'The catalogue is unavailable right now.');
  }
}
