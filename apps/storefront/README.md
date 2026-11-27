# MODA Storefront

The **MODA** online store: a standalone Next.js port of the **Aura Fashion**
Haravan theme. The same UI, running on its own database instead of Haravan.

- **Same look.** The CSS (`app/theme.css`) and JavaScript (`public/theme.js`)
  are the theme's own files, unchanged. Every Liquid snippet was rewritten as a
  React server component that outputs the same HTML. The original Liquid is kept
  in `theme-source/` for reference. See [PORTING.md](PORTING.md).
- **Own backend.** Catalogue, menus, pages, blog, carts, customer accounts,
  checkout and orders are all served by this app. Data lives in **Supabase**
  (PostgreSQL). Until Supabase is connected, the app runs on the bundled demo
  data.

## Run it locally to preview the UI

You do not need a database, an account or any keys. The app runs on the
bundled demo data out of the box.

### 1. Prerequisites

- **Node.js 18.18 or newer** (20 LTS or 22 LTS recommended). Check with
  `node -v`; download it from <https://nodejs.org> if needed.
- **Git**, to clone the repository.

### 2. Get the code

```bash
git clone https://github.com/nguyendangcole/Project-retail_system_HK261.git
cd Project-retail_system_HK261
git checkout UI-creation        # or main, once the storefront has been merged
cd apps/storefront
```

### 3. Install and start

```bash
npm install                     # first time only, takes about a minute
cp .env.example .env.local      # first time only; leave every value empty
npm run dev
```

When the terminal prints `Ready`, open **<http://localhost:3000>**. Press
`Ctrl+C` in the terminal to stop the server.

On Windows (Command Prompt), use `copy .env.example .env.local` instead of `cp`.

### 4. What to look at

| Page | URL |
| --- | --- |
| Home | <http://localhost:3000/> |
| All products (filters, sort, "Load more") | <http://localhost:3000/collections/all> |
| A product: pick a size and click "Add to cart" to open the side cart | <http://localhost:3000/products/silk-long-sleeve-shirt> |
| Cart, then checkout | <http://localhost:3000/cart> |
| Journal (blog) | <http://localhost:3000/blogs/news> |
| Contact page | <http://localhost:3000/pages/contact> |
| Create an account | <http://localhost:3000/account/register> |

To try it on a phone, connect the phone to the same Wi-Fi and open the
`Network:` address that `npm run dev` prints (e.g. `http://192.168.1.10:3000`).

Things that are expected, not bugs:

- Homepage sections fade in as you scroll: that is the theme's own animation.
- The red bubble in the bottom-left corner is the MODA shopping assistant (see
  [AI shopping assistant](#ai-shopping-assistant-chat-bubble)). It works
  without any setup.
- Accounts and orders you create are saved to `.data/store.json` on your
  machine only. Delete that folder to start fresh.

### 5. Production preview (optional)

To see the site as it would run when deployed (faster, without the dev
indicator):

```bash
npm run build
AUTH_SECRET=any-long-random-string npm start    # http://localhost:3000
```

`AUTH_SECRET` is required in production mode: without it, signing in and
checkout fail with a server error.

### Troubleshooting

- **`Port 3000 is in use`**: another app is using the port. Run
  `npm run dev -- -p 3001` and open <http://localhost:3001>.
- **`npm install` fails or the Node version is too old**: upgrade Node.js
  (step 1), then delete `node_modules` and run `npm install` again.
- **The page looks unstyled or stale after pulling new changes**: stop the
  server, delete the `.next` folder, run `npm install`, then `npm run dev`.

### Demo data

With no database configured:

- the catalogue comes from `data/seed/tables.json`: 23 products, 9 collections,
  5 menus, 6 pages and 4 journal articles, all in English;
- customers, orders and form submissions are written to `.data/store.json`
  (git-ignored), so the whole flow works locally: register → cart → checkout →
  order history.

## AI shopping assistant (chat bubble)

The red bubble in the bottom-left corner opens the **MODA Assistant** chat
(markup in `components/ContactBubble.tsx`, behaviour in `public/assistant.js`,
styles in `app/assistant.css`; the UX spec is
[docs/ASSISTANT-UX.md](docs/ASSISTANT-UX.md)). It recommends products and
answers store questions. Product suggestions are always real products from
this store, with **Add to cart** and **Similar** buttons, and Zalo /
Messenger / hotline links stay in the footer.

- **Layouts.** A floating panel; **Expand** (≥ 1024 px wide) widens it to
  720 px; **Dock** (≥ 1280 px) pins it as a column on the right that stays
  open on every page, so shoppers can browse next to the chat. On phones it
  is a full-screen sheet.
- **Follow-ups.** "cheaper", "show more", "in black", "other colours",
  "size M", "like the second one" continue the previous request; chips under
  each reply offer the likely ones.
- **Photo search.** Attach a photo with the 📎 button, by dragging it onto the
  chat, or by pasting it (Ctrl/⌘+V). JPEG, PNG or WebP up to 10 MB; the
  browser shrinks it to 1280 px and strips its metadata before uploading.
- **Keyboard.** Enter sends, Shift+Enter adds a line, ↑ edits the last
  message, Esc closes, Ctrl/⌘+K opens the chat from anywhere.
- The conversation is kept for the visit (sessionStorage); the docked/expanded
  choice is remembered on the device (localStorage).

Behind it, `POST /api/assistant` (`lib/assistant.ts`) answers in one of two
ways:

- **With the team's AI backend.** Set `AI_BACKEND_URL` (e.g.
  `http://localhost:8000`) in `.env.local`, and product questions go to the
  FastAPI `POST /api/v1/chat` endpoint (retrieval + Qwen), and photos to
  `POST /api/v1/search/image`. Follow-ups are sent as a complete query
  (`"in red"` after `"black dress for a party"` → `"red dress party"`), plus the
  last six messages as `history` for when the backend starts reading it. Its answer is shown
  with product cards from this store's catalogue: the products the backend
  returns are matched to this store by SKU (`product_id` `SP00140` ↔ variant
  SKUs `SP00140-S`, `SP00140-M` …). If none of them is sold here, the built-in
  recommendation supplies the cards instead.
- **Built in (default).** With no backend configured, or when the backend is
  down or slow (`AI_BACKEND_TIMEOUT_MS`, default 25 s), a built-in assistant
  takes over. It understands category, colour, size, gender, occasion and
  budget ("black dress for a party under 800k") and recommends from the
  catalogue. Without photo search, a photo is matched by its main colour,
  and the chat says so.

Store questions (shipping, returns, sizing, orders, discount codes, payment,
contact) are always answered by the built-in assistant, from the store's
settings, so the answers stay exact.

### Assistant page and tools

`/assistant` is the same chat as a full page, with the tools on the left and
the shopper's style profile on the right (sparkle icon in the header, or
*Open full page* in the chat). Spec, in English and Vietnamese:
[docs/ASSISTANT-WORKSPACE.md](docs/ASSISTANT-WORKSPACE.md) ·
[docs/ASSISTANT-WORKSPACE.vi.md](docs/ASSISTANT-WORKSPACE.vi.md).

- **Find my size** works out a size from the shop's own size guide tables
  (theme settings), for a product (*Find my size* next to *Size guide*) or for
  tops, bottoms or shoes.
- **Colour match** finds the shopper's colour season from a camera frame or a
  selfie (MediaPipe Face Landmarker, in the browser; the photo is never
  uploaded) and/or four questions, then shows products in those colours.
- **Track my order**, **Returns & exchanges** and **Talk to a person** look an
  order up by number + email (or the signed-in customer's orders), send
  return / exchange / cancellation requests, and message the team with the
  conversation attached. Requests arrive as contact messages.
- The results are kept as a style profile on the device (`localStorage`,
  *Clear profile*) and rank the chat's suggestions. "In my colours" filters
  by the season's palette.
- `/assistant?tool=size` (or `colour`, `order`, `contact`) opens the page with
  that tool started, for emails and QR codes.

The tools are served by `POST /api/assistant/tools/<tool>`
(`lib/assistant-tools.ts`).

## In-store kiosk (`/kiosk`)

A self-scan screen for the shop floor: the shopper places an item on an RFID
reader, the screen shows its price, the sizes left **in this store**, other
colours and what to wear it with, and the assistant on the right already knows
which item it is. Spec, in English and Vietnamese:
[docs/architecture/rfid_self_scan_kiosk.md](../../docs/architecture/rfid_self_scan_kiosk.md) ·
[.vi.md](../../docs/architecture/rfid_self_scan_kiosk.vi.md).

**Try it on an 11" iPad (no reader needed):**

1. `npm run dev` on a computer on the same Wi-Fi as the iPad.
2. On the iPad, open Safari at the `Network:` address it prints, plus `/kiosk`
   (e.g. `http://192.168.1.10:3000/kiosk`).
3. *Share → Add to Home Screen*, then open it from the home screen: it runs full
   screen. Lock the iPad to it with *Guided Access* (Settings → Accessibility).
4. Tap **Simulate scan** (top bar) and tap a size to "place" that piece on the
   tray. *Sold tag* and *Unknown tag* show the other screens.

It works in landscape (1180 × 820: product | chat) and portrait (820 × 1180:
product over a chat sheet). With no activity for 90 seconds the screen asks
"Are you still there?", then clears the conversation and returns to the start.

**Readers.** Any UHF reader in keyboard (HID) mode works with no setup, iPad
included over Bluetooth: it types the EPC and Enter, and the kiosk takes it from
there — even while the chat box has focus. While such a reader is paired, iPadOS
hides the on-screen keyboard (it counts as a keyboard); the keyboard button in
the shortcut bar brings it back. A reader with an SDK can stream reads with
signal strength through a small local bridge: `/kiosk?bridge=1` connects to
`ws://127.0.0.1:8765` (spec § 6.3).

**Tags.** Until the `rfid_tags` table exists, every variant gets demo tags
built from the catalogue (`lib/kiosk.ts`): one per piece in stock, so the
sizes "in this store" equal `inventory_quantity`, plus one already-sold piece.

| Variable | Default | |
| --- | --- | --- |
| `KIOSK_ENABLED` | on in development | `1` turns `/kiosk` on in production |
| `KIOSK_TOKEN` | none | Requires `Authorization: Kiosk <token>`; open `/kiosk?token=…` once on the tablet |
| `KIOSK_SIMULATOR` | on | `0` hides the simulator |

Server: `POST /api/kiosk/scan`, `GET /api/kiosk/product/<handle>`,
`POST /api/kiosk/staff` (saved as a contact message), `GET /api/kiosk/qr`,
`GET /api/kiosk/simulator`; `POST /api/assistant` takes a `kiosk` field
(`{ scanned, viewing, lang }`) and answers questions about the item on the tray
(stock here, colours, pairing, fabric and care, price, size finder, in-store
returns and RFID tag policy) in Vietnamese or English. Other answers, and the
size finder card, are still in English.

## Testing with the MODA catalogue and a local database

The theme demo above has 23 sample products. To test the storefront against
the real MODA test set (the 50 filtered C2S SKUs) in a PostgreSQL database
that only lives on your machine, without touching the team's hosted
project, follow these steps:

1. **Build the MODA seed.** Put the `Dataset MODA` folder next to the repo
   (the default path is `../../../Dataset MODA` from this folder), or pass
   `--dataset <dir>`:
   ```bash
   npm run seed:build:moda
   # → data/seed/tables.moda.json + public/catalog/SP*.jpg (both git-ignored)
   ```
   Already enough to browse it without a database: set `CATALOG_SEED=moda` in
   `.env.local` and restart `npm run dev`.
2. **Start a local PostgreSQL + API.** Requires Docker Desktop to be running.
   The config is already in `supabase/config.toml`, and `supabase/schema.sql`
   is loaded automatically on the first start:
   ```bash
   npx supabase start            # first run downloads the images (a few minutes)
   npx supabase status -o env    # prints API_URL and SERVICE_ROLE_KEY
   ```
3. **Point the app at it.** In `.env.local`:
   ```
   SUPABASE_URL=http://127.0.0.1:54321
   SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY from step 2>
   ```
4. **Load the catalogue**, then restart `npm run dev`:
   ```bash
   npm run seed:supabase -- --seed moda --reset
   ```
   Always pass `--reset` when switching between the demo and the MODA seed, or
   the products of both stay in the database.

Orders, customers and stock changes from your tests are written to this local
database (port 54322, user/password `postgres`). `npx supabase db reset` wipes
it and reloads the schema; `npx supabase stop` shuts it down.

## Connecting Supabase

1. In the Supabase SQL editor, run [`supabase/schema.sql`](supabase/schema.sql).
2. Set the variables in `.env.local` (Project Settings → API):
   ```
   SUPABASE_URL=https://<project>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<service role key>
   AUTH_SECRET=<openssl rand -base64 32>
   ```
3. Load the demo catalogue: `npm run seed:supabase` (`-- --reset` wipes the
   catalogue tables first; customers and orders are never touched).
4. Restart `npm run dev`. The app switches to the database automatically once
   both Supabase variables are set.

The service-role key is only used on the server (`lib/data/supabase.ts` imports
`server-only`). RLS is enabled on every table with no public policies, so the
anon key cannot read anything.

**Money:** the database stores plain VND (`199000`). The app multiplies by 100
when it reads, because the theme's JavaScript expects Haravan subunits.

**Caching:** the catalogue is loaded as a snapshot and cached for `CATALOG_TTL`
seconds (default 60). After that the old snapshot keeps being served while
the next one loads in the background, so no visitor waits for the reload; an
edit in Supabase shows up within a request or two after the window. Placing
an order clears the cache at once, so stock is always current.

## YODY catalogue on Supabase (photos in Storage)

The YODY catalogue (1,182 products, `catalog_yody_enriched_en.csv`) runs on
the hosted Supabase project with its photos in Supabase Storage, so the site
holds no image files and a deploy changes nothing about the photos. The
photos are uploaded once, from the machine that has them:

1. **Unzip** `ảnh studio.zip` and `ảnh model.zip` into one folder, so it holds
   `ảnh studio/<SKU>/…jpg` and `ảnh model/<SKU>/…jpg`.
2. **Upload** (needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in
   `.env.local`):
   ```bash
   npm run images:upload:yody -- --src "<that folder>"
   # → bucket product-images: yody/w1000/… and yody/w480/… (WebP)
   # → data/seed/yody-images.json (git-ignored)
   ```
   Each photo is stored at two widths, 1000 px for the product page and 480 px
   for grids, cart and search (`imgUrl()` in `lib/liquid.ts` picks one). The
   1200×1600 JPEG originals are not uploaded: the WebP copies take about a
   quarter of the space, which keeps the 10,768 studio and model photos at
   about 0.55 GB, inside the free plan's 1 GB of storage and 5 GB of egress a
   month.
   An interrupted run continues where it stopped when you run it again.
3. **Build the homepage and blog images** from those photos (hero slides,
   category tiles, promos, showcase, Shop the look with its pins, Instagram
   grid, newsletter background, article images):
   ```bash
   npm run banners:build:yody   # → yody/site/*.webp + data/seed/yody-banners.json (git-ignored)
   ```
   The photos and copy for each slot are set in
   `scripts/build-yody-banners.mjs`; `-- --preview <dir>` writes the images to
   a folder instead of uploading them.
4. **Build and load the catalogue**, then restart `npm run dev`:
   ```bash
   npm run seed:build:yody      # → data/seed/tables.yody.json (git-ignored)
   npm run seed:supabase -- --seed yody --reset
   ```
   `seed:build:yody` reads the CSV from `../../../Yody- file jpg` by default;
   pass `-- --dataset <dir>` for another folder.

Variants are colour × size, from the CSV's `stock_by_color` column, with SKU
`<SKU>-<colour code>-<size>` (e.g. `QJN4022-XDM-26`). A product's photos start
with the CSV's main packshot, then the model photos in that colour (the second
photo shows on hover in a grid), then the rest; each colour's variants point at
that colour's first photo.

Without a database, `CATALOG_SEED=yody` runs the site on the same file, still
with the photos from Storage.

## Editing the demo data

The seed is generated from the theme's own Haravan import file:

```bash
npm run seed:build   # data/products_import.csv + scripts/content-seed.mjs → data/seed/tables.json
```

- Products, variants and images: `data/products_import.csv` (Haravan import
  format).
- Menus, pages, blog posts, collection copy and the Theme Customizer wiring
  (which collection feeds each homepage block): `scripts/content-seed.mjs`.
- Theme settings: `data/settings_schema.json` defaults, overridden by
  `data/settings_data.json`, then by `settingsOverrides` in
  `scripts/content-seed.mjs`. In Supabase they live in
  `store_settings` (key `theme`).

## How it fits together

```
middleware.ts            Haravan URL contract: /cart.js, /cart/add.js, /products/<h>.js,
                         form POSTs to page URLs → route handlers; sets the template name
app/layout.tsx           layout/theme.liquid (document shell, tokens, theme.js)
app/(store)/…            storefront pages (index, collections, products, cart, search,
                         blogs, pages, account) inside header/footer/drawers
app/(checkout)/…         checkout + order confirmation (new; Haravan hosts its own)
app/api/ajax/…           Ajax cart + product JSON, same shape as Haravan
app/api/assistant        chat bubble backend → lib/assistant.ts (AI backend or built-in)
app/api/assistant/tools  assistant tools (size, colours, orders, requests) → lib/assistant-tools.ts
app/api/form/…           form POST dispatcher → lib/handlers/*
components/              one component per Liquid snippet
lib/data/catalog.ts      catalogue snapshot (Supabase or seed) → lib/data/queries.ts
lib/data/store.ts        writes: customers, addresses, orders, newsletter, contact, comments
lib/cart.ts              cookie cart priced against the catalogue
lib/auth.ts              scrypt passwords + signed session cookie
supabase/schema.sql      database schema
theme-source/            the original Liquid theme, for reference and Tailwind scanning
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Development server on port 3000 |
| `npm run build` / `npm start` | Production build / serve |
| `npm run lint` | Type-check (`tsc --noEmit`) |
| `npm run seed:build` | Rebuild `data/seed/tables.json` from the CSV and content seed |
| `npm run seed:build:moda` | Build `data/seed/tables.moda.json` + photos from the Dataset MODA folder |
| `npm run images:upload:yody` | Upload the YODY photos to Supabase Storage (`-- --src <folder>`) |
| `npm run banners:build:yody` | Build the homepage and blog images from the YODY photos and upload them |
| `npm run seed:build:yody` | Build `data/seed/tables.yody.json` from the YODY CSV and the uploaded photos |
| `npm run seed:supabase` | Upsert the seed into Supabase (`-- --seed moda --reset` / `-- --seed yody --reset`) |

## Not implemented yet

- **Email.** Password-reset links are printed to the server log. No mail
  provider is connected.
- **Online payment.** Checkout supports cash on delivery and bank transfer.
  Orders are created with `financial_status = pending`.
- **Admin UI.** Manage data directly in Supabase for now; `apps/admin-ui` is
  the planned home for this.
- **Image resizing.** `imgUrl()` in `lib/liquid.ts` returns the original URL,
  except for photos uploaded at two widths (the YODY catalogue, see above).
  Point it at a resizing CDN (for example Supabase image transforms) to restore
  full responsive `srcset` ladders for every image.
