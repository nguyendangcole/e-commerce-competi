import { NextResponse, type NextRequest } from 'next/server';
import { storefrontObjectExists } from '@/lib/data/exists';

/**
 * Keeps Haravan's URL contract so the theme's JavaScript runs unchanged:
 *
 *   GET  /cart.js, /products/<h>.js       → JSON endpoints   (app/api/ajax/…)
 *   POST /cart/add.js, /cart/change.js …  → JSON endpoints   (app/api/ajax/…)
 *   POST <any storefront path>            → form handlers    (app/api/form/…)
 *
 * It also tags every request with the Haravan template name (x-template), which
 * the root layout prints as <body class="template-…">, exactly like
 * layout/theme.liquid did.
 */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const method = req.method.toUpperCase();

  // Ajax API
  if (pathname === '/cart.js' || pathname === '/cart.json') return rewrite(req, '/api/ajax/cart');
  const cartAction = pathname.match(/^\/cart\/(add|change|update|clear)\.js(on)?$/);
  if (cartAction) return rewrite(req, `/api/ajax/cart/${cartAction[1]}`);
  const productJson = pathname.match(/^\/products\/([^/]+)\.js(on)?$/);
  if (productJson) return rewrite(req, `/api/ajax/products/${productJson[1]}`);

  // Form posts: the same path serves the page (GET) and its form (POST).
  if (method === 'POST' && !req.headers.has('next-action') && !pathname.startsWith('/api/') && !pathname.startsWith('/_next/')) {
    return rewrite(req, `/api/form${pathname === '/' ? '/root' : pathname}`);
  }

  // A missing product/collection/page/article → an unmatched path, so Next
  // renders app/not-found.tsx on the server. (notFound() thrown inside a
  // dynamic page makes Next 15 ship an empty body and render the 404 with
  // client React, which this app never hydrates — see components/StaticBody.)
  if (method === 'GET' && (await storefrontObjectExists(pathname)) === false) {
    return rewrite(req, '/__not-found');
  }

  const headers = new Headers(req.headers);
  headers.set('x-template', templateFor(pathname));
  headers.set('x-pathname', pathname);
  headers.set('x-search', req.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}

function rewrite(req: NextRequest, to: string) {
  const url = req.nextUrl.clone();
  url.pathname = to;
  return NextResponse.rewrite(url);
}

/** Haravan template name for a storefront path (body class, breadcrumbs, title rules). */
function templateFor(path: string): string {
  if (path === '/') return 'index';
  if (path === '/collections') return 'list-collections';
  if (path.startsWith('/collections/')) return path.includes('/products/') ? 'product' : 'collection';
  if (path.startsWith('/products/')) return 'product';
  if (path === '/cart') return 'cart';
  if (path === '/search') return 'search';
  if (path === '/assistant') return 'page.assistant';
  if (path === '/kiosk') return 'kiosk';
  if (path === '/staff') return 'staff';
  if (path === '/mo-phong') return 'mo-phong';
  if (path.startsWith('/checkout')) return 'checkout';
  if (/^\/blogs\/[^/]+\/?$/.test(path) || /^\/blogs\/[^/]+\/tagged\//.test(path)) return 'blog';
  if (path.startsWith('/blogs/')) return 'article';
  if (path.startsWith('/pages/')) return 'page';
  if (path.startsWith('/account/login')) return 'customers[login]';
  if (path.startsWith('/account/register')) return 'customers[register]';
  if (path.startsWith('/account/addresses')) return 'customers[addresses]';
  if (path.startsWith('/account/orders')) return 'customers[order]';
  if (path.startsWith('/account/reset')) return 'customers[reset_password]';
  if (path.startsWith('/account/activate')) return 'customers[activate_account]';
  if (path.startsWith('/account')) return 'customers[account]';
  return '404';
}

export const config = {
  // Node runtime: the existence check reads the catalogue (fs / Supabase).
  runtime: 'nodejs',
  // Everything except Next internals and static files with an extension —
  // but DO include *.js / *.json under /cart and /products (the Ajax API).
  matcher: ['/((?!_next/|favicon\\.ico|theme\\.js|robots\\.txt|sitemap\\.xml).*)'],
};
