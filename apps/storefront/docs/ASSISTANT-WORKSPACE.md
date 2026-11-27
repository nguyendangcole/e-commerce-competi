# MODA Assistant — workspace and style tools (v3)

Specification for the third version of the assistant: a full-page workspace
at `/assistant`, customer-service tools that act on real data (order
tracking, return and cancellation requests, handing over to a person), and
style tools that use the camera or a photo (personal colour analysis, size
finder). Virtual try-on and AR accessories are scoped for later.

It builds on [ASSISTANT-UX.md](ASSISTANT-UX.md) (v2: panel, docked view,
photo search, follow-ups). Everything there still applies; this document
covers what changes and what is new. Vietnamese version:
[ASSISTANT-WORKSPACE.vi.md](ASSISTANT-WORKSPACE.vi.md).

---

## 1. Why

The project is about **customer service**, so the assistant is the
product's centre, not an add-on. In v2 it is a 52 px bubble in the corner:

| Problem | Effect |
| --- | --- |
| The assistant has no address | It cannot be linked from the menu, an email or a QR code in the shop, and it is easy to miss. |
| It only talks | "Where is my order?" gets a link to *My account*; "which size am I?" gets a link to the size guide. The shopper still does the work. |
| No memory of the shopper | Every conversation starts from zero: size, colours that suit them, budget. |
| Nothing a shopper can *try* | Shoppers enjoy interactive experiences like Shopee's skin analysis or the hair-colour try-ons from dye brands. None of these exist here. |

### 1.1 AR, not VR

Skin analysis, hair-colour try-on and virtual try-on are **AR (augmented
reality)**. They add to or change the camera image of the real person.
**VR (virtual reality)** replaces the world with a 3D scene and needs a
headset. This document, the UI and the report use "AR" or "virtual try-on".

### 1.2 Adapting the cosmetics examples to fashion

MODA sells clothes, shoes and bags, not cosmetics. The ideas are taken over,
but fitted to what the shop sells:

| Cosmetics example | Fashion equivalent | Status |
| --- | --- | --- |
| Skin analysis → skincare advice | **Personal colour analysis** → clothes in colours that suit the skin tone | v3 |
| "Which shade am I?" quiz | **Size finder** → the right size for each product | v3 |
| Hair-colour try-on | **Virtual try-on** of a garment on the shopper's photo | later (§ 8) |
| Lipstick / eyeshadow AR | **AR accessories** (glasses, hats, earrings) on the live camera | later, only if the range includes them (§ 8) |

---

## 2. Decisions

| Question | Decision | Why |
| --- | --- | --- |
| Separate page or bubble? | **Both, one conversation.** The bubble stays on every page; `/assistant` is the full workspace. The conversation is shared (same `sessionStorage`), so moving between them loses nothing. | Quick questions belong next to the product; long sessions, tools and order help need room. |
| Where do tools run? | **Inside the conversation**, as tool cards in the message log, in both the bubble and the page. The page's sidebar launches the same cards. | The assistant can offer a tool at the right moment ("Which size am I?" → *Find my size*). A tool result becomes part of the conversation that later answers can use. |
| What is remembered? | A **style profile** (colour season, sizes, fit preference) in `localStorage`, on this device only, with a *Clear* button. Photos and camera frames are **never** stored or uploaded. | Useful across visits, without an account and without biometric data on a server. |
| Face analysis where? | **In the browser** (MediaPipe Face Landmarker, WASM). Only the result ("Summer, cool undertone") leaves the device. | Privacy (face images are sensitive personal data), cost (no GPU server), speed (no upload). |
| Customer-service actions | **Real actions on real data**: order lookup, return / exchange / cancellation requests, and a message to the team carrying the conversation. Each one is checked on the server. | This is the part of the project that is about customer service. |
| Build approach | Same as v2: server-rendered markup and plain JavaScript (`public/assistant.js` + `public/assistant-tools.js`), no client React. | The page body is never hydrated (see `PORTING.md`). |

---

## 3. The `/assistant` page

### 3.1 Entry points

| Where | What |
| --- | --- |
| Header | A sparkle icon next to search, "MODA Assistant" (`aria-label`), linking to `/assistant`. |
| Chat panel header | An *Open full page* icon button. It is hidden on the page itself. |
| Product page | A *Find my size* button next to *Size guide*. It opens the bubble with the size tool for that product. |
| Chat replies | Tool chips in the reply, e.g. *Track my order* or *Find my size* (§ 4.2). |
| Direct link | `/assistant?tool=colour \| size \| order \| contact` opens the page with that tool started, once per tab, so a reload doesn't start it again. Use it in emails, QR codes in the shop and social posts. |

### 3.2 Layout

```
≥ 1280 px
┌────────────────┬──────────────────────────────────────┬──────────────────┐
│ STYLE TOOLS    │  MODA Assistant · Online      [New]  │ YOUR STYLE       │
│ 🎨 Colour match│ ──────────────────────────────────── │ PROFILE          │
│ 📏 Find my size│                                      │ Season  Summer ● │
│ 📷 Photo search│  bot / user messages                 │ ●●●●●● palette   │
│                │  product cards: 3-column grid        │ Tops    M        │
│ HELP           │  tool cards (forms, results)         │ Bottoms M        │
│ 📦 Track order │                                      │ Fit     Regular  │
│ ↩ Returns      │                                      │ [Clear profile]  │
│ 🚚 Shipping    │                                      │                  │
│ 💬 Talk to a   │  [📎] [Ask about styles, sizes…] [➤] │ TALK TO US       │
│    person      │  Automated assistant — …             │ Zalo · Call      │
└────────────────┴──────────────────────────────────────┴──────────────────┘
   260 px                     flexible (≤ 840 px)                 300 px

1024–1279 px: two columns. The profile and "talk to us" sections move under
the tools in the left column.
< 1024 px: one column. The tools become a horizontally scrolling chip row
above the conversation; the profile and "talk to us" sections follow it.
```

- The conversation column fills the viewport under the sticky header
  (`height: calc(100dvh - header)`, `min-height: 560px`). The log scrolls
  inside it, so the composer is always visible.
- In page mode the panel is a plain region (`role="region"`, labelled by its
  title), not a dialog. Close, Expand and Dock are hidden; the floating
  bubble is not rendered on this page.
- The sidebar buttons carry `data-assistant-tool="…"`; one click handler
  starts the tool in the conversation and scrolls it into view.

### 3.3 Page mode in `assistant.js`

The page renders the same panel markup as the bubble (one component,
`ContactBubble`, with `embedded`), plus `data-embedded` on the root.
`mode()` returns `'page'`, which the script treats as follows:

- always open;
- `close()` is a no-op;
- no modal behaviour, no `inert` and no scroll lock;
- `Ctrl/⌘ + K` focuses the composer;
- the layout preference (`docked`, `expanded`) is left untouched.

The store layout skips the floating bubble on `/assistant`, so the page
never has two chat roots.

---

## 4. Tools inside the conversation

### 4.1 Tool cards

A tool is a message with `role: 'tool'`:

```js
{ id, role: 'tool', tool: 'size', context: { product: 'linen-blazer' }, done: false, summary: null }
```

- **Open:** the card renders its form. It is built fresh each time it is
  rendered, so a page load restores an unfinished tool as an empty form.
  Values are not kept in storage.
- **Done:** the card collapses to a one-line system note (`summary`, e.g.
  "Size finder · M for tops"). The result itself is appended as a normal bot
  message with text, cards and chips, so Copy, Retry and follow-ups work as
  before.
- **Cancelled:** the *×* on the card removes it from the history.
- **Limits:** only one open tool card at a time. Starting another one
  replaces the open card.
- **Focus:** the card's first field gets focus when it opens. *Esc* inside a
  card cancels it, and does not close the panel.
- **Layout:** cards follow the panel width. Forms are one column in the
  panel and two columns from 560 px (expanded, docked, page).

### 4.2 The assistant offers tools

`AssistantReply` gains `tools: ToolName[]`. The built-in intents map to
tools:

| Shopper says | Reply | Tool chip |
| --- | --- | --- |
| "which size", "size guide", "too small" | short sizing advice | **Find my size** |
| "my order", "track", "where is my" | "I can look it up for you" | **Track my order** |
| "return", "exchange", "refund" | the policy in one paragraph | **Start a return** |
| "colours that suit me", "my colours" (no season saved) | what colour analysis is | **Find my colours** |
| "my colours", "in my colours" (season saved) | products in the season's palette | — |
| "human", "agent", "talk to someone" | channels + offer | **Message our team** |

A tool chip is a button with `data-assistant-tool`. It starts the tool in
place and does not send a message.

### 4.3 The style profile

The profile is stored in `localStorage` under `moda:profile`:

```json
{
  "season": "summer",
  "undertone": "cool",
  "swatches": ["#A9C6E8", "#B9A7D6", "…"],
  "sizes": { "tops": "M", "bottoms": "M", "shoes": "39" },
  "fit": "regular",
  "measurements": { "height": 168, "weight": 57 },
  "updated": "2026-10-10"
}
```

- Every field is optional. A tool writes only the fields it measured.
  Measurements are saved only while *Remember on this device* is ticked
  (ticked by default, and labelled).
- The profile is sent with every chat message as `profile` (without the
  measurements). The server uses it to **rank, never to filter**: products
  in the season's palette, and products available in the shopper's size,
  move up. "In my colours" turns the palette into a colour filter.
- It is shown in the page's profile column, and as a one-line note in the
  bubble once something is saved. *Clear profile* deletes the key and
  announces "Style profile cleared".

---

## 5. Style tools

### 5.1 Colour match (personal colour analysis)

**What the shopper sees**

1. **Intro:** "Find the colours that flatter your skin tone. Your photo
   stays on this device." Then three ways in: *Use camera* · *Upload a
   selfie* · *Answer 4 questions instead*.
2. **Camera / photo:** a live preview (mirrored) with an oval face guide,
   plus tips: "Daylight, no make-up filter, face the window". *Capture*
   takes a frame. For an uploaded photo, the analysis starts right away.
3. **Check:** if no face is found, or the light is too dark, too bright or
   strongly coloured, the card says so and offers *Try again* or *Answer
   questions instead*.
4. **Quiz:** four questions, always shown after a photo too, to confirm the
   result. Each question has a *Not sure* answer.
5. **Result:** the season name and a one-line description, then
   8 swatches labelled *Wear*, 4 swatches labelled *Go easy on*, and the
   confidence (*High / Medium / Low*, with why). After that comes a bot
   message with products from the shop in those colours, and the chips
   *Dresses in my colours* and *Tops in my colours*.

**How it works (in the browser)**

| Step | Method |
| --- | --- |
| Face | MediaPipe Face Landmarker (`@mediapipe/tasks-vision`, pinned version, from jsDelivr; the `float16` model, ~3.6 MB, loaded only when the tool opens). 478 landmarks, including the irises. |
| Skin sample | Pixels inside small polygons on both cheeks and the forehead (fixed landmark indices). Pixels outside 5–95 % luminance are dropped, then the median of each region. |
| Eye / hair sample | The iris landmarks (468–477) for the eyes. For hair, a band above the forehead, used only when it differs clearly from the skin and the background. |
| Colour space | sRGB → linear → XYZ (D65) → CIELAB. |
| Light check | Mean skin L\* < 25 or > 92 counts as bad light. A strong colour cast also counts: the median a\*/b\* of the whole frame is far from neutral. |
| Undertone | The hue angle `h = atan2(b*, a*)` of the skin. Higher (more yellow) means warmer. `u = clamp((h − 57°) / 8°, −1, 1)`. |
| Depth | Skin lightness and its contrast with the eyes and hair: `d = clamp(((60 − L*skin) / 15 + (contrast − 40) / 20) / 2, −1, 1)`. |
| Quiz | The answers add to `u` and `d` (table below). Photo and quiz are averaged; with the quiz only, the quiz decides. |
| Season | Warm + light → **Spring**; warm + deep → **Autumn**; cool + light → **Summer**; cool + deep → **Winter**. |
| Confidence | `min(|u|, |d|)`: above 0.5 is high, above 0.2 is medium, otherwise low. When photo and quiz disagree on a sign, it is low and the card says so. |

Face Landmarker needs WebGL. Without it, or when the model can't be
downloaded, the card says so and offers the quiz. Closing the chat or
hiding the tab turns the camera off.

The thresholds (57°, 8°, 60, 40) are **starting values**. They are to be
calibrated on a labelled set of 30–50 photos taken in daylight, as part of
the evaluation (§ 9). They live in one constant block at the top of the
tool code.

**The quiz**

| Question | Answers → (u, d) |
| --- | --- |
| The veins on your inner wrist look… | green / olive (+1, 0) · blue / purple (−1, 0) · can't tell (0, 0) |
| Which jewellery looks better on you? | gold (+1, 0) · silver (−1, 0) · both (0, 0) |
| In the sun your skin… | tans easily (+0.5, +0.5) · burns, then tans (0, 0) · burns, rarely tans (−0.5, −0.5) |
| Your natural hair and eyes are… | light or soft (0, −1) · medium (0, 0) · dark, strong contrast with your skin (0, +1) |

**Matching products (server)**

The palettes live in `lib/colour-season.ts`, the only copy; the client gets
them from the API. Each season has 8 *wear* and 4 *avoid* swatches (name +
hex). A product colour name ("Dark Turquoise", "Off White", "Light Beige")
is turned into a hex value from a name table with *light / dark / off*
modifiers, then compared with the palette in CIELAB (ΔE\*76). A colour
**fits** when its nearest *wear* swatch is within ΔE 22 and it is not
within ΔE 12 of an *avoid* swatch. A product fits when any of its in-stock
colours fits, and the card says which one ("In Navy").

### 5.2 Size finder

**What the shopper sees**

- Opened from a product page, the card is bound to that product: "Find
  your size for *Linen Blazer*". From the sidebar it asks *What for?*
  (Tops · Bottoms · Shoes).
- Fields: height (cm), weight (kg), fit (Fitted · Regular · Relaxed). An
  optional *More precise* group adds chest, waist and hips (cm). For shoes:
  foot length (cm), or the usual EU size.
- The result: **"We recommend M"**, the reasons ("height 168 cm and chest
  90 cm are within M"), and, when between sizes, the alternative ("Between
  M and L — L for a relaxed fit"). If the size is sold out for this product
  the card says so. On the product page, a *Select M* button chooses that
  size on the page.

**How it works (server)**

- The size tables are the shop's own size guides (`pdp_size_guide_html`,
  `_bottoms`, `_shoes` in the theme settings), parsed from their HTML into
  `{ size, measure: [min, max] }`. Change the size guide and the finder
  follows. The product's table is picked by the same rules as the size
  guide modal (tag, then product type), moved into one shared function.
- Each size scores the sum, over the measurements given, of the distance
  outside its range divided by the range width (0 inside). The lowest score
  wins. If two sizes are within 0.25 of each other, the fit preference
  picks: *Relaxed* the larger, *Fitted* the smaller, *Regular* the lower
  score. The other size is reported as the alternative.
- Confidence is high when every measurement is inside the chosen range,
  medium when only height and weight were given, and low when a
  measurement falls outside every row. In that case the card says
  "Outside our size chart — please message our team".

### 5.3 Photo search

This is unchanged from v2 (§ 5 of ASSISTANT-UX.md). In the sidebar it is
one more entry: it opens the file picker.

---

## 6. Customer-service tools

### 6.1 Track my order

- **Signed in:** the card lists the 3 most recent orders. Picking one shows
  its status. *Another order* switches to the form.
- **Guest:** order number (`#1003` or `1003`) and the email used at
  checkout.
- **Result:** the order name and date, then a status timeline: *Placed →
  Payment (Paid / Pay on delivery) → Shipped → Delivered*. A cancelled
  order shows *Cancelled* instead. Below that come the items (title,
  variant, quantity), the total, and the actions that apply: *Start a
  return*, *Request cancellation* (only while unfulfilled), *Message our
  team*.
- **Security:** the number and the email must both match (the email is
  case-insensitive). A wrong number and a wrong email give the **same**
  answer ("We couldn't find an order with that number and email"), so the
  form cannot be used to find out which order numbers exist. It is rate
  limited for guests (10 lookups an hour per IP) on top of the assistant's
limit. No
  address or payment details are returned.

### 6.2 Return, exchange and cancellation requests

- Started from an order result, so the order is already verified. The
  shopper picks the type (Return · Exchange · Cancel), a reason (Too small ·
  Too large · Not as pictured · Faulty · Changed my mind · Other), and can
  add a note of up to 500 characters.
- Eligibility shown before sending: returns and exchanges for shipped
  orders, cancellation only while unfulfilled. The 7-day window is stated,
  and the team makes the final decision.
- On sending, the server re-checks the order (number + email), then records
  a contact message tagged `[Return request]`, `[Exchange request]` or
  `[Cancellation request]`, with the order, the items and the reason. The
  reply: "Request sent for #1003. We'll email you at a…@gmail.com within
  one business day."

### 6.3 Message our team (handover)

- Name, email, an optional phone number, and a message. The message is
  prefilled with "Hi, I was chatting with the assistant about…" and the last
  user question.
- *Include this conversation* (ticked) attaches a plain-text transcript of
  the last 10 messages: text only, product titles, no photos.
- The message is recorded through the same `createContactMessage` as the
  contact page. The reply says when to expect an answer, and lists the
  instant channels (Zalo, Messenger, hotline) for anything urgent.

---

## 7. API (storefront)

All tools post JSON to `POST /api/assistant/tools/<tool>`. Errors use the
same `{ error: { code, message } }` shape and codes as `/api/assistant`,
plus `400 invalid` (a field failed validation; `field` names it) and
`404 not_found` (order lookup).

| Tool | Request | Response (200) |
| --- | --- | --- |
| `size` | `{ product?, kind?, height, weight, chest?, waist?, hips?, foot?, shoe?, fit }` | `{ kind, size, alternative, confidence, reasons[], product?: { title, url, sizes[], available } , reply }` |
| `colours` | `{ season, gender? }` | `AssistantReply` + `palette: { season, name, description, wear[], avoid[] }` |
| `orders` | `{}` | `{ signed_in, orders: [{ name, number, created_at, total, status }] }`. A guest gets `signed_in: false` and an empty list. |
| `order` | `{ number, email }`, or `{ number }` when signed in and it is the customer's order | `{ order: { name, number, created_at, status, steps[], items[], total, payment, can_return, can_cancel }, reply }` |
| `request` | `{ number, email, type, reason, note? }` | `{ ok: true, reply }` |
| `contact` | `{ name, email, phone?, message, transcript? }` | `{ ok: true, reply }` |

`POST /api/assistant` gains `profile: { season?, sizes?, fit? }`, checked
field by field like `history`. `AssistantReply` gains
`tools: ('colour' | 'size' | 'order' | 'request' | 'contact')[]`, and
`AssistantCard` gains `note: string | null` ("In Navy").

The store interface gains `findOrderByNumber(number)` (local JSON store and
Supabase).

---

## 8. Later: virtual try-on and AR accessories

| | Virtual try-on (photo) | AR accessories (live camera) |
| --- | --- | --- |
| Experience | Upload a full-body photo, pick a product, get a picture of yourself wearing it in 10–30 s | Glasses, hats or earrings follow the face in real time |
| Technique | Diffusion try-on models (IDM-VTON, CatVTON, OOTDiffusion) on a GPU server, or a hosted API (Replicate, fal.ai) | MediaPipe Face Landmarker + three.js, with a 3D model (glTF) of each product |
| Cost | GPU time, about US$0.01–0.05 per image on hosted APIs. Product photos must be flat-lay or on-model with a clean background | One 3D model per product, which is the real cost |
| Privacy | The photo **does** leave the device: explicit consent, deleted after generation, never used for training | Stays on the device |
| Where | A *Try it on* button on product pages with a suitable flat-lay photo, and as a tool card | A *Try on* button on accessory pages |
| Condition | A GPU or an API budget, and only as "Beta" with a clear label | Only if the range includes accessories |

**Rejected:** a 2D garment pasted over a pose skeleton on the live camera.
It looks fake, and it would hurt trust more than it adds.

---

## 9. Privacy, accessibility, evaluation

**Privacy.** Face images are sensitive personal data under Vietnam's Personal
Data Protection Law (in force from 1 January 2026).

- Analysis happens on the device, and frames are never uploaded or stored.
- Camera access is requested only after the shopper taps *Use camera*, with
  an explanation shown before the browser prompt. The camera stops as soon
  as the frame is captured or the card closes.
- Only the derived result is kept (season, sizes), in `localStorage`, with
  *Clear profile*.
- The quiz is always available, so no one has to use the camera.
- Order lookups return no address or payment data.

**Accessibility.**

- Tool cards are `role="group"` with a heading. Every input has a label.
  Errors are linked with `aria-describedby` and announced once.
- Swatches carry their colour name as text, not only as colour.
- The camera preview has a text alternative and the *Capture* button is
  keyboard reachable. The quiz path needs no camera and no pointer.
- 44 px targets and `prefers-reduced-motion` apply, as in v2.

**Evaluation (for the report).**

| Metric | How |
| --- | --- |
| Tool use | Opens and completions per tool (local event log in development, analytics later) |
| Self-service rate | Order / return questions solved without *Message our team* |
| Colour analysis agreement | Season from photo + quiz against an expert's label, on 30–50 daylight photos; also photo-only against quiz-only |
| Size accuracy | Recommended size against the size shoppers keep (no exchange) |
| Satisfaction | A 1–5 rating after a tool result, in user testing |

---

## 10. Delivery plan

**Status (October 2026):** phases 3a–3d are built:

- `app/(store)/assistant/page.tsx` and `components/ContactBubble.tsx` (`embedded`);
- `public/assistant.js` (page mode, tool cards, blocks) and `public/assistant-tools.js`;
- `app/api/assistant/tools/[tool]/route.ts` with `lib/assistant-tools.ts`, `lib/size-guide.ts`, `lib/colour-season.ts` and `lib/rate-limit.ts`;
- `lib/assistant.ts` (profile, tools, "my colours").

Still open: calibrating the colour thresholds (§ 5.1), and a *Select* button
for the nearest size when the recommended one isn't made in a product.

| Phase | Scope | Status |
| --- | --- | --- |
| 3a | `/assistant` page and page mode; header, panel and product-page entry points; tool-card framework; style profile; `tools` in replies | built |
| 3b | Size finder (size-guide parsing, product binding, *Select size*) | built |
| 3c | Track order, return / exchange / cancellation requests, message our team; `findOrderByNumber` | built |
| 3d | Colour match: quiz, MediaPipe camera / photo analysis, palettes, product matching, ranking by profile | built |
| 4 | Saved conversations for signed-in customers; server-side profile | later |
| 5 | Virtual try-on (beta) | needs a GPU / API budget |
| 6 | AR accessories | needs accessories and 3D models |
