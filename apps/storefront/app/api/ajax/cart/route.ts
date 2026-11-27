import { NextResponse } from 'next/server';
import { getCart } from '@/lib/cart';

export const dynamic = 'force-dynamic';

/** GET /cart.js */
export async function GET() {
  return NextResponse.json(await getCart(), { headers: { 'Cache-Control': 'no-store' } });
}
