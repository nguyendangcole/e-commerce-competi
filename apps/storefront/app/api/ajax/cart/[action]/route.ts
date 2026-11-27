import { NextResponse, type NextRequest } from 'next/server';
import { addToCart, changeLine, CartError, clearCart, getCart, toCart, updateCart } from '@/lib/cart';
import { readBody } from '@/lib/forms';

export const dynamic = 'force-dynamic';

/**
 * POST /cart/add.js | /cart/change.js | /cart/update.js | /cart/clear.js
 * Accepts form-encoded bodies (what assets/theme.js sends) and JSON.
 * Responses match Haravan: add → the added line item, the rest → the cart.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  try {
    const body = await readBody(req);
    switch (action) {
      case 'add': {
        const id = Number(body.get('id'));
        const quantity = Number(body.get('quantity') || 1);
        const raw = await addToCart(id, quantity, body.properties());
        const cart = await toCart(raw);
        const item = cart.items.find((i) => i.variant_id === id);
        return NextResponse.json(item ?? cart);
      }
      case 'change': {
        const raw = await changeLine({
          id: body.get('id'),
          line: body.get('line') ? Number(body.get('line')) : null,
          quantity: Number(body.get('quantity') ?? 0),
        });
        return NextResponse.json(await toCart(raw));
      }
      case 'update': {
        const raw = await updateCart({
          updates: body.updates(),
          note: body.has('note') ? String(body.get('note') ?? '') : undefined,
          attributes: body.attributes(),
        });
        return NextResponse.json(await toCart(raw));
      }
      case 'clear':
        await clearCart();
        return NextResponse.json(await getCart());
      default:
        return NextResponse.json({ status: 404, message: 'Not Found', description: 'Unknown cart action' }, { status: 404 });
    }
  } catch (err) {
    if (err instanceof CartError) return NextResponse.json(err.toJSON(), { status: err.status });
    throw err;
  }
}
