# MODA Assistant — chat UX specification (v2)

Specification for the next version of the AI chat in the storefront: a larger
and dockable layout, multi-turn conversations, and photo search ("find
something like this"). It covers layout, component mechanics, states, the
upload pipeline, accessibility and the API contract, in enough detail to
build from.

Today's widget is `components/ContactBubble.tsx` (markup + inline script),
`app/assistant.css` and `lib/assistant.ts` behind `POST /api/assistant`.

---

## 1. What is wrong with v1

| Area | v1 today | Problem |
| --- | --- | --- |
| Space | Floating panel 380 × ≤600 px | Product cards are a single narrow column; long answers scroll in a box a third of the screen wide. |
| Conversation | Every message is sent alone | "Cheaper?" or "in black" after a result means nothing to the backend: `/api/v1/chat` takes only `query`. |
| Shopping while chatting | Panel covers the bottom-left of the page; cards link away | Clicking a card loads a new page; the panel reopens closed. Comparing a product with the chat side by side is impossible on desktop. |
| Images | None | The backend already has image search (`/api/v1/search/image`), and "I want something like this photo" is the most natural fashion query. |
| Ergonomics | Enter to send, Esc to close | No shortcut to open, no way to edit the last message, no copy or retry on success. |
| Accessibility | Whole log is `aria-live` | Every card, link and chip is announced; icon buttons are 36 px (theme minimum is 44 px); the mobile sheet does not trap focus. |

---

## 2. Layout — options and recommendation

The storefront is server-rendered HTML; React never runs in the browser
(see `PORTING.md`, "The page body is never hydrated"). Every navigation is a
full page load. Any layout has to survive that: its open/closed/docked state
and the conversation are restored from storage on each page.

| Option | How it works | Good for | Costs |
| --- | --- | --- | --- |
| **A. Floating panel** (v1, enlarged) | Card anchored to the bubble, over the page | Quick questions; zero layout impact | Covers content; narrow for rich results |
| **B. Side drawer overlay** | Full-height panel slides over the page with a scrim | Focused task, like the cart drawer | The cart drawer already owns the right edge; a scrim blocks browsing, which defeats "shop while chatting" |
| **C. Docked split view** | Page content shrinks; panel takes a column on the right; no scrim | Browsing products next to the chat on wide screens | Layout shift when it opens; every page must tolerate a narrower content area (the theme's `page-container` already caps at 1440 px, so ≥ 1280 px screens have the room) |
| **D. Dedicated workspace** `/assistant` | A full page: conversation, results grid, past chats | Long sessions, photo search, comparing many results | Leaving it to view a product is a page change; another route to maintain |

**Recommendation: one component, three modes (A + C + mobile sheet), and D
later.**

- **A: Panel**, the default from 640 px up. It opens from the bubble.
- **C: Docked**, a choice offered from 1280 px up through a *Dock* button in the
  panel header. Once docked it stays docked on every page until undocked
  (stored in `localStorage`). This is the "shop while chatting" mode.
- **Sheet**, below 640 px. A full-screen modal; the only sensible option on a
  phone.
- **D: Workspace**, phase 3, once there are saved conversations worth
  browsing. It reuses the same message and card components.

B is rejected: it duplicates A's purpose, collides with the cart drawer, and
its scrim prevents browsing.

### 2.1 Dimensions and breakpoints

Breakpoints follow the theme (Tailwind defaults: `sm` 640, `lg` 1024, `xl` 1280).

| Mode | Viewport | Size | Position | Layer |
| --- | --- | --- | --- | --- |
| Sheet | < 640 px | 100vw × 100dvh | `fixed; inset: 0` | z 60, modal |
| Panel | ≥ 640 px | 420 px × `min(720px, 100dvh − 96px)` | `fixed; left: 16px; bottom: 80px` (above the bubble) | z 60 |
| Panel, expanded | ≥ 1024 px | 720 px × `min(820px, 100dvh − 96px)` | same anchor | z 60 |
| Docked | ≥ 1280 px | 400 px column, full height under the announcement bar | `fixed; top: 0; right: 0; bottom: 0`; the page gets `padding-right: 400px` | z 45 (above the sticky header at 40, below drawers at 55–75) |

If the window shrinks below 1280 px while docked, the panel falls back to
Panel mode. The docked preference is kept and restored when the window is
wide again.

Docking on the right is deliberate: the bubble lives bottom-left, but the
docked column must not sit under the cart drawer's opening edge. The cart
drawer (z 75) opens over the docked column; closing it reveals the chat
again.

### 2.2 Zoning

```
┌──────────────────────────────────────────────┐
│ HEADER  56px                                  │  avatar · "MODA Assistant" · status
│                       [New] [Expand|Dock] [×] │  44×44 icon buttons
├──────────────────────────────────────────────┤
│ BODY (scrolls)                                │
│  ┌ bot ─────────────────────┐                 │  max-width 85% (panel) / 640px (docked, expanded)
│  │ Here are 4 pieces …      │                 │
│  └──────────────────────────┘                 │
│  [card][card]   ← 1 col panel, 2 col expanded/docked
│  [card][card]                                 │
│                    ┌ you ──────────────────┐  │
│                    │ [thumb] like this but │  │
│                    │ in black              │  │
│                    └───────────────────────┘  │
│                       ↓ "New messages" pill when scrolled up
├──────────────────────────────────────────────┤
│ COMPOSER                                      │
│  [chip: photo.jpg ×]   ← attachment tray (only when attached)
│  ┌──────────────────────────────────────────┐ │
│  │ [📎]  Ask about styles, sizes…    [ ➤ ]  │ │  textarea grows 1→6 lines (24→144px)
│  └──────────────────────────────────────────┘ │
├──────────────────────────────────────────────┤
│ FOOTER  Prefer a person? Zalo · Messenger · Call   │  12px, 60% opacity
└──────────────────────────────────────────────┘
```

When files are dragged over the panel, the drop zone covers BODY and COMPOSER
(not HEADER), so the close and dock controls stay reachable.

---

## 3. Visual tokens

Everything is built from the theme's variables, so colour settings in the
Theme Customizer keep working. The assistant adds its own layer on top:

```css
:root {
  --as-radius: 16px;           /* panel, sheet corners (sheet: 0) */
  --as-radius-bubble: 16px;
  --as-gap: 12px;
  --as-tap: 44px;              /* minimum hit target, theme rule */
  --as-panel-w: 420px;
  --as-panel-w-wide: 720px;
  --as-dock-w: 400px;
  --as-shadow: 0 18px 48px rgb(17 17 17 / .16), 0 2px 8px rgb(17 17 17 / .06);
  --as-bot-bg: var(--color-surface);   /* #F6F5F2 */
  --as-user-bg: var(--color-text);     /* #111   */
  --as-user-fg: var(--color-bg);
  --as-focus: 0 0 0 2px var(--color-bg), 0 0 0 4px var(--color-text);
  --as-danger: #B42318;                /* ≈ 6.5:1 on white */
  --as-danger-bg: #FEF3F2;
}
```

Type scale: header title 15/20 semibold (`--font-heading`); message 14/21;
meta and footer 12/16; chips 13/16 medium. All of these are already used in
the theme.

The same as Tailwind classes, for anyone building in Tailwind (the config
maps `paper`, `ink`, `line` and `accent` to the variables):

| Element | Classes |
| --- | --- |
| Panel | `fixed left-4 bottom-20 z-[60] flex w-[420px] max-h-[min(720px,calc(100dvh-96px))] flex-col overflow-hidden rounded-2xl border border-line bg-paper text-ink shadow-[var(--as-shadow)]` |
| Header | `flex h-14 items-center gap-3 border-b border-line bg-[var(--color-surface)] pl-4 pr-2` |
| Icon button | `inline-flex size-11 items-center justify-center rounded-full hover:bg-ink/5 focus-visible:shadow-[var(--as-focus)] disabled:opacity-40` |
| Bot bubble | `max-w-[85%] whitespace-pre-line rounded-2xl rounded-bl-sm bg-[var(--color-surface)] px-3.5 py-2.5 text-sm leading-[1.5]` |
| User bubble | `ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-ink px-3.5 py-2.5 text-sm text-paper` |
| Composer | `mx-3 flex items-end gap-2 rounded-[22px] border border-line bg-paper p-1.5 pl-2 focus-within:border-ink` |
| Textarea | `max-h-36 min-h-9 flex-1 resize-none bg-transparent py-2 text-base leading-6 outline-none placeholder:text-ink/60` (16px stops iOS zoom) |
| Send | `inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-paper disabled:bg-ink/20` |

---

## 4. Components and their states

### 4.1 Launcher (the bubble)

| State | Look | Notes |
| --- | --- | --- |
| idle | 52 px accent circle, chat icon, pulse ring | pulse stops after the first open in a session |
| hover / focus | scale 1.04, focus ring | |
| open (panel) | icon becomes ×; `aria-expanded="true"` | |
| open (sheet, docked) | hidden | the panel has its own close button |
| unread | 10 px dot top-right, `aria-label` gains ", 1 new reply" | a reply arrived while the panel was closed (the request was still running when it was closed) |

### 4.2 Header

The header holds the title, a status line, and these controls, left to right:

- **New chat** confirms only if the chat has more than 2 messages ("Start a new chat? This conversation will be cleared.").
- **Expand ↔ Collapse** (≥ 1024 px, Panel mode only).
- **Dock ↔ Undock** (≥ 1280 px).
- **Close**.

The status line reads one of:

- "Online · replies instantly"
- "Thinking…" while a request runs
- "Offline — check your connection" when `navigator.onLine` is false

The status text is a polite live region of its own.

### 4.3 Message

| State | Look | Behaviour |
| --- | --- | --- |
| user · sent | ink bubble, right-aligned; image thumbnails above the text (max 2 per row, 120 px, rounded 10 px) | Hover or focus shows **Edit** (only on the last user message) |
| bot · pending | 3-dot typing indicator in a bot bubble; the log gets `aria-busy="true"` | Appears after 150 ms, so instant replies never flash it |
| bot · streaming (phase 2) | text grows; cursor block at the end | The screen-reader announcement waits for the final text |
| bot · done | text, then product cards, then link chips | Hover or focus shows **Copy** and **Retry** |
| bot · error | danger border and background, icon, text "Sorry — I couldn't reach the assistant." + **Try again** | Error text is never colour-only |
| system | centred 12 px muted line, e.g. "Photo search · 6 similar pieces" or "New chat started" | |

### 4.4 Product card

- **Panel:** horizontal, 64 × 85 image, vendor, title (2 lines), price,
  action.
- **Expanded and docked:** 2-column grid of vertical cards, 3:4 image,
  same fields.
- **Action:** *Add to cart* (single variant, uses theme.js
  `[data-quick-add]`, which opens the cart drawer) or *Choose options*
  (link). In docked mode, links open in the same tab; the docked chat
  survives the page load.
- **States:** default · hover (border `ink`) · adding (button
  `is-loading`, theme spinner) · added (button text "Added ✓" for 2 s) ·
  sold out (action disabled, "Sold out").

### 4.5 Composer

| State | Trigger | Look |
| --- | --- | --- |
| idle | empty | placeholder; send disabled (`bg-ink/20`) |
| focused | focus | border `ink` |
| ready | text or a ready attachment | send enabled |
| sending | request in flight | textarea stays editable (draft the next question); send shows a spinner and is disabled; **Stop** replaces it once streaming exists |
| blocked | offline, or the attachment still processing | send disabled, with a hint line under the composer |
| over limit | > 500 characters | counter "512 / 500" in danger colour; send disabled |

Keyboard:

| Keys | Action |
| --- | --- |
| Enter | Send (skipped while an IME is composing: `isComposing` or `keyCode 229`, which Vietnamese Telex input needs) |
| Shift+Enter | New line |
| ↑ in an empty composer | Edit the last user message (puts it back in the composer with its attachments; sending replaces that turn and its reply) |
| Esc | Remove the drag overlay, otherwise close the image preview, otherwise close the panel (sheet / panel; docked ignores Esc) |
| Ctrl/⌘ + V | Paste an image from the clipboard (see § 5) |
| Ctrl/⌘ + K | Open the assistant and focus the composer, from anywhere on the page (ignored when focus is in another text field) |

Ctrl+J, Ctrl+U and Ctrl+O are avoided on purpose: they are Downloads, View
source and Open file in browsers. The attach action is the 📎 button only.

### 4.6 Suggestion chips

The chips show after the welcome message, and again after *New chat*. Each one sends its text. When the
conversation has products in it, the chips under the latest reply become
follow-ups: *Cheaper*, *Other colours*, *Show more*, *Similar to this*
(card-level, phase 2).

---

## 5. Photo search — the upload pipeline

### 5.1 Scope (v2)

- **Accepted:** JPEG, PNG and WebP (the backend's rule). HEIC from iPhones
  is converted by Safari when the input's `accept` lists only those types.
  On other browsers HEIC is rejected with a clear message.
- **One image per message.** `/api/v1/search/image` takes a single file.
  The tray shows one chip; attaching another replaces it, after a
  confirmation tooltip "Replace photo?".
- **Size:** up to 10 MB is accepted from the user. The browser then
  downscales to a 1280 px long edge as JPEG at quality 0.85, typically
  150–400 KB. That keeps the upload under the backend's 5 MB limit and
  drops EXIF metadata, including GPS location, before anything leaves the
  device.
- **Not in v2:** PDFs and other documents. The backend has no use for them;
  the 📎 button's `accept` and the validation say so.

### 5.2 Entry points

| Entry | Mechanics |
| --- | --- |
| 📎 button | Hidden `<input type="file" accept="image/jpeg,image/png,image/webp" capture>`. `capture` is omitted on desktop; on phones the OS offers camera or library. |
| Drag and drop | `dragenter` / `dragleave` on the panel use a counter, so moving over child elements does not flicker. Only `dataTransfer.types` containing `Files` activates the overlay. `dragover` calls `preventDefault()` only when activated. |
| Paste | `paste` on the textarea: if `clipboardData.files` holds an image, take it and `preventDefault()`; otherwise let the text paste normally. A pasted image *and* text (e.g. from Word) keeps the text and attaches the image. |

### 5.3 Drop zone states

| State | Look | Text |
| --- | --- | --- |
| hidden | — | — |
| drag over · valid | overlay `bg-paper/92`, 2 px dashed `ink` border inset 12 px, upload icon | "Drop a photo to find similar styles" |
| drag over · invalid (type known) | dashed `--as-danger` border | "Only JPEG, PNG or WebP photos" |
| dropped | overlay fades out in 120 ms; the chip appears in the tray | — |

### 5.4 Attachment chip

```
┌────────────────────────────────────┐
│ [56×56 thumb]  photo-2026.jpg  [×] │   height 64, radius 12, border line
│                184 KB · Ready      │
└────────────────────────────────────┘
```

| State | Thumb | Meta line | Remove |
| --- | --- | --- | --- |
| processing | blurred preview + spinner | "Preparing…" | enabled |
| ready | preview | "184 KB · Ready" | enabled |
| uploading (after send) | preview + progress ring (XHR upload progress) | "Uploading 62 %" | becomes **Cancel** |
| error | preview at 40 % + danger icon | the reason, e.g. "Too large (12 MB, max 10 MB)" | enabled; *Retry* if it was network |

- `×` has `aria-label="Remove photo-2026.jpg"`; after removal, focus moves
  to the textarea.
- Thumbnails use `URL.createObjectURL`, revoked on remove and send.
- In history, a 96 px JPEG data-URL thumbnail is saved (~5 KB), because
  `sessionStorage` cannot hold blobs and a reloaded chat should still
  show what was asked.

### 5.5 Validation messages

| Check | Where | Message |
| --- | --- | --- |
| type not jpeg/png/webp | client, then server | "Only JPEG, PNG or WebP photos" |
| > 10 MB | client | "Too large ({size}, max 10 MB)" |
| cannot decode (corrupt, HEIC on Chrome) | client (`createImageBitmap` fails) | "This photo couldn't be opened — try a JPEG or PNG" |
| backend 400 invalid image | server | "The photo couldn't be read. Try another one." |
| backend down | server → fallback | text-only reply, plus a system line "Photo search is unavailable right now" |

---

## 6. Conversation memory (multi-turn)

The backend's `/api/v1/chat` is single-turn, so context has to be carried on
the storefront side for now.

1. **Client:** the last 6 turns (text only, ≤ 500 characters each) are sent
   with every request as `history`.
2. **Storefront API:** before calling the backend, it resolves a follow-up
   into a self-contained query from the previous turn's slots (category,
   colour, gender, size, budget, last image).
   - "cheaper" → same slots, budget = 80 % of the cheapest price shown.
   - "in black" → same category, colour = black.
   - "show more" → same query, the next 4 results.
   - "like the second one" → the second card's product id becomes the
     anchor for an image-similarity search.
3. **Backend (proposed change, owned by the backend team):** accept
   `history: [{role, content}]` and a `session_id`, so the LLM can resolve
   references itself. Once it does, step 2 becomes a fallback.

Storage:

- The conversation lives in `sessionStorage` (max 40 messages).
  It is per-tab and cleared when the browser closes, which is the safer
  default on shared devices.
- The docked/open state is kept in `localStorage`.
- Nothing is stored on the server in v2.

---

## 7. API contract (storefront)

`POST /api/assistant`: `multipart/form-data` when there is an image,
`application/json` otherwise.

| Field | Type | Notes |
| --- | --- | --- |
| `message` | string ≤ 500 | may be empty when `image` is present |
| `image` | file | jpeg/png/webp ≤ 5 MB after client downscale (the server re-validates) |
| `history` | JSON `[{role:'user'\|'bot', text}]` ≤ 6 | |

Response `200`:

```json
{
  "reply": "Here are 4 pieces similar to your photo:",
  "products": [{ "title": "…", "url": "/products/…", "image": "…", "price": "459,000₫",
                 "compare_at_price": null, "available": true, "variant_id": 100001 }],
  "links": [{ "label": "See all 9", "url": "/search?…" }],
  "followups": ["Cheaper", "Other colours", "Show more"],
  "source": "ai | store | image",
  "turn": { "category": "dress", "color": "black", "ceiling": 800000, "image_id": null }
}
```

`turn` is echoed back in the next request's history, so slot carry-over (§ 6)
needs no server-side session.

Errors use one shape, `{ "error": { "code", "message" } }`:

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `empty` | neither a message nor an image was sent |
| 400 | `invalid_image` | the image is the wrong type, can't be decoded, or is too large |
| 413 | `too_large` | the request body is over 6 MB |
| 429 | `rate_limited` | 20 requests per minute per IP; the composer shows "Too many messages — try again in a moment" |
| 503 | `unavailable` | used only if the built-in fallback also fails |

**Phase 2: streaming.** Server-sent events: `event: delta` (text),
`event: products`, `event: done`. Worth it only when the backend streams
tokens; Qwen answers take 2–8 s, which streaming makes feel instant. Until
then, the typing indicator is honest enough.

---

## 8. Accessibility

| Topic | Rule |
| --- | --- |
| Roles | Panel and expanded: `role="dialog"`, `aria-modal="false"`, labelled by the title. Docked: `<aside aria-label="MODA Assistant">` (a landmark, not a dialog). Sheet: `aria-modal="true"`, focus trapped, and the rest of the page `inert`. |
| Announcements | The log is `role="log"` **without** `aria-live` on the whole subtree. A separate visually-hidden `aria-live="polite"` node announces each finished reply once, e.g. "Assistant: Here are 4 pieces under 800,000 ₫. 4 products listed." Typing, errors and upload progress are announced at most once each. |
| Focus | Opening focuses the textarea. Closing returns focus to the opener. Sending keeps focus in the textarea. Removing an attachment focuses the textarea. New messages never steal focus. |
| Targets | All controls ≥ 44 × 44 px (v1's 36 px icon buttons get bigger). The send button is 36 px visually inside a 44 px hit area. |
| Contrast | Text ≥ 4.5:1, including placeholder text (`ink/60` on white ≈ 4.9:1; v1's 45 % is ≈ 3.0:1 and must change). Disabled controls are exempt, but are also marked with `aria-disabled` and keep their label. |
| Images | User photos: `alt="Your photo: {filename}"`. Product thumbnails in cards are decorative (`alt=""`); the title link carries the name. |
| Drop zone | It is never the only way in: the 📎 button and paste do the same. The overlay text is in a live region while visible. |
| Motion | `prefers-reduced-motion`: no panel slide, no typing bounce (static dots), no smooth scroll. |
| Language | `lang="en"` on the panel; messages in another language a shopper types are left untouched. |

---

## 9. Build approach and trade-offs

| Choice | Option | Verdict |
| --- | --- | --- |
| Rendering | (a) keep plain JS, as v1 does; (b) a React island mounted with `createRoot` from its own bundle | **(a)**, moved from the inline string into `public/assistant.js` (cached, linted, testable). (b) adds a second client toolchain and bundle size to one widget on a site that otherwise ships no client React; revisit if the workspace (§ 2, D) is built. |
| Docked layout | (a) `html.assistant-docked body { padding-right: var(--as-dock-w) }`; (b) a wrapper grid around the page | **(a)**: one class, no change to any page template. Sticky header and fixed elements need right offsets (`to-top`, cart drawer unaffected). |
| Image downscale | (a) client canvas; (b) server (sharp) | **(a)** for privacy (EXIF stripped before upload) and upload time on mobile data. The server still validates. |
| Context | (a) storefront slot carry-over; (b) backend history | **(a) now, (b) later**: (a) works today and stays as the fallback. |
| History storage | sessionStorage vs localStorage vs server | **sessionStorage**: no account required, nothing stored about the shopper, safe on shared devices. Server-side history arrives with the workspace (D), for signed-in customers only. |

## 10. Delivery plan

**Status (October 2026):** phases 1–3 are built: `public/assistant.js`,
`app/assistant.css`, `components/ContactBubble.tsx`, `lib/assistant.ts` and
`app/api/assistant/route.ts`. Not yet: streaming (waits for the backend), the
"Replace photo?" confirmation (a new photo replaces the old one and this is
announced instead), and the phase 4 workspace. When no image search is
configured, or it is down, a photo is matched by its main colour (picked in
the browser) and the reply says that photo search is unavailable.

| Phase | Scope | Size |
| --- | --- | --- |
| 1 | Layout modes A, Expanded and Sheet with focus trap; 44 px targets; live-region fix; ↑ edit, copy, retry; Ctrl/⌘+K; script moved to `public/assistant.js` | ~1 day |
| 2 | Photo search: 📎, drag and drop, paste, downscale, chip states, `/api/assistant` multipart → `/api/v1/search/image`; multi-turn slot carry-over and follow-up chips | ~2 days |
| 3 | Docked split view (≥ 1280 px) with state kept across pages; streaming once the backend supports it | ~1 day + backend |
| 4 | `/assistant` workspace and saved conversations for signed-in customers | specified in [ASSISTANT-WORKSPACE.md](ASSISTANT-WORKSPACE.md) (v3) |

Backend asks, for the backend team:

- `history` and `session_id` on `/api/v1/chat`.
- Optional SSE streaming.
- A combined text + image query (today, image search ignores text; the
  storefront re-ranks image results by the text's colour, category and
  budget as a stopgap).
