import { NextResponse, type NextRequest } from 'next/server';
import { addToCart, CartError, changeLine, clearCart, updateCart } from '../cart';
import { getVariant } from '../data/queries';
import { formRedirectUrl } from '../forms';
import { returnTo, type FormBody } from './types';
import { publicOrigin, siteUrl } from '../origin';

/**
 * The no-JavaScript cart forms: POST /cart/add (product form), POST /cart
 * (templates/cart.liquid — updates[], note, checkout), /cart/change and
 * /cart/clear. The .js variants are the Ajax API (app/api/ajax/cart).
 */
export async function handleCartForm(req: NextRequest, path: string[], body: FormBody): Promise<NextResponse | null> {
  if (path[0] !== 'cart' || path.length > 2) return null;
  const action = path[1] ?? '';
  const to = (p: string) => NextResponse.redirect(siteUrl(req, p), 303);

  switch (action) {
    case 'add': {
      const id = Number(body.get('id'));
      try {
        await addToCart(id, Number(body.get('quantity') || 1), body.properties());
        return to(returnTo(body, '/cart'));
      } catch (err) {
        if (!(err instanceof CartError)) throw err;
        // Back to the product the shopper came from, with Haravan's error text.
        const product = id ? (await getVariant(id))?.product.url : null;
        const referer = sameOriginPath(req, req.headers.get('referer'));
        const back = returnTo(body, '') || referer || product || '/cart';
        return NextResponse.redirect(formRedirectUrl(req, back, 'product', { error: err.description }), 303);
      }
    }
    case '': {
      await updateCart({
        updates: body.updates(),
        note: body.has('note') ? String(body.get('note') ?? '') : undefined,
        attributes: body.attributes(),
      });
      return to(body.has('checkout') ? '/checkout' : '/cart');
    }
    case 'change': {
      try {
        await changeLine({
          id: body.get('id'),
          line: body.get('line') ? Number(body.get('line')) : null,
          quantity: Number(body.get('quantity') ?? 0),
        });
      } catch (err) {
        if (!(err instanceof CartError)) throw err;
        return NextResponse.redirect(formRedirectUrl(req, '/cart', 'cart', { error: err.description }), 303);
      }
      return to('/cart');
    }
    case 'clear':
      await clearCart();
      return to('/cart');
    default:
      return null;
  }
}

function sameOriginPath(req: NextRequest, href: string | null): string | null {
  if (!href) return null;
  try {
    const url = new URL(href);
    return url.origin === publicOrigin(req) ? url.pathname + url.search : null;
  } catch {
    return null;
  }
}
