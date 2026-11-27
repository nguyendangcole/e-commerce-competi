# Porting the Aura Fashion theme to Next.js

How the Liquid theme in `theme-source/` became the React server components in
`components/` and the routes in `app/`. Read this before changing a component,
and follow it when porting anything new from the theme.

## The goal: identical HTML

The storefront must look and behave **exactly** like the Haravan theme. Three
things make that possible:

1. **Same CSS.** `app/theme.css` is the theme's `src/tailwind.css`, unchanged.
   Tailwind scans `theme-source/**/*.liquid` as well as our TSX, so the compiled
   CSS contains every class the theme ever used.
2. **Same JavaScript.** `public/theme.js` is the theme's `assets/theme.js`,
   unchanged. It drives the cart, wishlist, quick add, swatches, predictive
   search, rails, reveal animations and the back-to-top button through
   `data-*` attributes.
3. **Same markup.** Every component outputs the same elements, classes, ids,
   `data-*` and `aria-*` attributes, inline SVGs and Vietnamese copy as the
   snippet it replaces. The inline `<script>` blocks in the snippets are
   carried over verbatim.

The Haravan URL and JSON contract is also kept (`/cart.js`, `/cart/add.js`,
`/cart/change.js`, `/cart/update.js`, `/products/<handle>.js`, form posts to the
page URL), so the theme's scripts run unchanged. See `middleware.ts`.

## Rules

- **Server components only.** Components are `async function`s. Do not use
  `'use client'`, hooks, state or React event handlers. Interactivity comes from
  `theme.js` and the snippets' own inline scripts.
- **Inline scripts** are copied with
  `<script dangerouslySetInnerHTML={{ __html: SCRIPT }} />`. Keep the script text
  as a module-level `const` string. When it needs a Liquid value, interpolate
  `json(value)` from `lib/liquid.ts`. Watch for backticks and `${` inside the
  original JS when using a template literal.
- **Plain `<a href>`**, never `next/link`. Every navigation is a full page
  load, as on Haravan, so the inline scripts run on every page.
- **Plain `<img>`**, with `imgUrl()` / `imageSrcset()` from `lib/liquid.ts`.
- **JSX attribute names:** `className`, `htmlFor`, `tabIndex`, `srcSet`,
  `fetchPriority`, `autoComplete`, `maxLength`, `strokeWidth`,
  `strokeLinecap`, `strokeLinejoin`, `fillRule`, `clipRule`, `viewBox`,
  `crossOrigin`, `acceptCharset`, `readOnly`, `colSpan`, `inputMode`,
  `enterKeyHint`. Keep `data-*` and `aria-*` as they are. A valueless data
  attribute becomes `data-foo=""`. Inline `style="…"` becomes a style object;
  for a CSS custom property use `style={{ '--x': v } as React.CSSProperties}`.
- **Whitespace:** JSX drops the newlines between elements. Where the Liquid
  relied on a space between inline elements or text, add `{' '}`.
- **HTML strings** (rich-text descriptions, page content, settings HTML) are
  rendered with `dangerouslySetInnerHTML`.

## Two things that are different from a normal Next.js app

- **The page body is never hydrated.** The theme's scripts change the DOM as
  the page loads (wishlist badge, tabs, rails, filter chips). React would
  treat each change as a hydration mismatch, then throw the server HTML away
  and re-render it, detaching everything the scripts had wired up. So
  `components/StaticBody.tsx` renders `<body>` on the server and an empty
  `dangerouslySetInnerHTML` on the client, and React keeps the server markup
  as it is. As a result, **nothing inside the body can be a working client
  component**. Keep all interactivity in plain inline scripts, as the theme
  does.
- **404s come from middleware, not `notFound()`.** Next 15 sends an empty
  body for a `notFound()` thrown inside a dynamic page and fills it in with
  client React, which never runs here. `middleware.ts` asks
  `lib/data/exists.ts` whether the product, collection, page or article
  exists. When it does not, the request is rewritten to an unmatched path, so
  `app/not-found.tsx` renders on the server with the store chrome. The
  `notFound()` calls left in pages are only a backstop. For a page that must
  refuse access (orders, thank-you), redirect instead.

## Liquid → TypeScript

| Liquid | Here |
| --- | --- |
| `settings.x` | `const settings = await getSettings()` (`lib/data/queries.ts`) |
| `shop.*` | `await getShop()` |
| `all_products[h]`, `collections[h]`, `collections[h].products` | `getProduct`, `getCollection`, `getCollectionProducts(h, limit)` |
| collection page (tags, sort_by, paginate) | `getCollectionView(handle, { tagPath, sortBy, page, perPage })` |
| `linklists[h]` | `getLinklist(h)` |
| `blogs[h]`, `blog.articles`, `pages[h]` | `getBlog`, `getArticles`, `getArticle`, `getPage` |
| `search` | `search(q, type)` |
| `{% paginate %}` | `paginate(total, page, perPage, urlFor)` |
| `cart` | `getCart()` (`lib/cart.ts`) |
| `customer` | `currentCustomer()` (`lib/auth.ts`) |
| `template` | `currentTemplate()` (`lib/request.ts`) |
| `canonical_url` | `canonicalUrl()` (`lib/request.ts`) |
| `\| money`, `\| handleize`, `\| img_url`, `\| strip_html`, `\| truncate(words)`, `\| date`, `\| json`, `\| newline_to_br` | same names in `lib/liquid.ts` |
| `x != blank` | `!isBlank(x)` |
| `settings.x != false` / `== false` | `settings.x !== false` / `=== false` — an unset setting counts as on |
| `{% include 'snippet', a: 1 %}` | `<Snippet a={1} />` — include params become props |
| `{% form 'type' %}` | `<LiquidForm type="type">` plus `await formState('type')` for `form.posted_successfully` / `form.errors` |

**Money.** Every price is in subunits (VND × 100), exactly as on Haravan. Format
it with `money()`. Never divide by 100 by hand, except in JSON-LD, which the
theme already did.

## Forms

A form posts to the page's own URL. `middleware.ts` rewrites the POST to
`app/api/form/[...path]/route.ts`, which hands it to the handlers in
`lib/handlers/*.ts`. A handler validates the input, writes through
`store()` (`lib/data/store.ts`), then redirects with
`NextResponse.redirect(formRedirectUrl(...), 303)` back to `return_to`. The page
then reads the result with `formState(type)`.

## Pages

Each `page.tsx`:

1. exports `generateMetadata()` using `pageMetadata()` from `lib/seo.ts`
   (same `<title>` rules as `layout/theme.liquid`);
2. renders `<Breadcrumbs …/>` first, except on the index, cart and customer
   pages, where the snippet renders nothing anyway;
3. renders the head snippets (`<FbOpenGraphTags>`, `<StructuredData>`,
   `<LcpPreload>`). React 19 hoists `<meta>` and `<link>` into `<head>`;
4. renders the template's content, and calls `notFound()` when the object is
   missing.

## Checking your work

```bash
npx tsc --noEmit                                  # must pass
NEXT_DIST_DIR=.next-mine npx next dev -p 3199     # own dist dir → no clash
curl -s localhost:3199/<path> | grep '<class you ported>'
```

Compare the output with the Liquid source line by line: every class, data
attribute and piece of copy should be there.
