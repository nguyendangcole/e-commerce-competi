import { NextResponse, type NextRequest } from 'next/server';
import { answer, answerStream, AssistantInputError, parseProfile, type HistoryItem, type Profile } from '@/lib/assistant';
import { clientIp, rateLimited } from '@/lib/rate-limit';
import { kioskAuthorized, kioskEnabled, parseKioskChat, type KioskChat } from '@/lib/kiosk';

export const dynamic = 'force-dynamic';

/**
 * POST /api/assistant → AssistantReply (lib/assistant.ts; contract in
 * docs/ASSISTANT-UX.md § 7).
 *
 *   application/json     { message, history?, similar?, profile?, kiosk? }
 *   multipart/form-data  message, image (jpeg/png/webp ≤ 5 MB), image_color?, history? (JSON), profile? (JSON)
 *
 * `profile` is the shopper's style profile (docs/ASSISTANT-WORKSPACE.md § 4.3).
 * `kiosk` comes from the in-store kiosk only: { scanned, viewing, lang }
 * (docs/architecture/rfid_self_scan_kiosk.md § 6.2).
 *
 * Errors: { error: { code, message } } with 400 empty | invalid_image,
 * 413 too_large, 429 rate_limited, 503 unavailable.
 */

const MAX_BODY = 6 * 1024 * 1024;
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;

function fail(status: number, code: string, message: string, headers?: Record<string, string>) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function parseHistory(value: unknown): HistoryItem[] {
  let list = value;
  if (typeof value === 'string') {
    try {
      list = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list
    .slice(-6)
    .filter((h) => h && typeof h === 'object' && (h.role === 'user' || h.role === 'bot'))
    .map((h) => ({ role: h.role, text: typeof h.text === 'string' ? h.text.slice(0, 500) : '', turn: h.turn ?? null }));
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export async function POST(req: NextRequest) {
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return fail(413, 'too_large', 'That photo is too large.');

  const wait = rateLimited('assistant', clientIp(req), RATE_LIMIT, RATE_WINDOW_MS);
  if (wait) return fail(429, 'rate_limited', 'Too many messages — try again in a moment.', { 'Retry-After': String(wait) });

  let message = '';
  let history: HistoryItem[] = [];
  let image: Blob | null = null;
  let imageName = '';
  let imageColor: string | null = null;
  let similar: string | null = null;
  let profile: Profile | null = null;
  let kiosk: KioskChat | null = null;
  let sessionId: string | null = null;

  if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    if (!form) return fail(400, 'empty', 'Please type a message.');
    message = str(form.get('message'));
    history = parseHistory(form.get('history'));
    const file = form.get('image');
    if (file && typeof file !== 'string' && file.size > 0) {
      image = file;
      imageName = (file as File).name || 'photo.jpg';
    }
    imageColor = str(form.get('image_color')).toLowerCase().slice(0, 20) || null;
    profile = parseProfile(form.get('profile'));
    sessionId = str(form.get('session_id')).trim().slice(0, 128) || null;
  } else {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    message = str(body?.message);
    history = parseHistory(body?.history);
    similar = str(body?.similar).slice(0, 300) || null;
    profile = parseProfile(body?.profile);
    sessionId = str(body?.session_id).trim().slice(0, 128) || null;
    if (body?.kiosk && kioskEnabled() && kioskAuthorized(req)) kiosk = parseKioskChat(body.kiosk);
  }

  message = message.trim().slice(0, 500);
  if (!message && !image && !similar) return fail(400, 'empty', 'Please type a message.');

  const wantsStream =
    req.nextUrl.searchParams.get('stream') === '1' ||
    (req.headers.get('accept') || '').includes('text/event-stream');

  try {
    const input = { message, history, image, imageName, imageColor, similar, profile, kiosk, session_id: sessionId };
    if (wantsStream) {
      const stream = await answerStream(input);
      if (stream) {
        return new NextResponse(stream, {
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store, no-transform',
            'X-Accel-Buffering': 'no',
          },
        });
      }
    }
    const reply = await answer(input);
    return NextResponse.json(reply, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    if (err instanceof AssistantInputError) return fail(err.status, err.code, err.message);
    console.error('[assistant]', err);
    return fail(503, 'unavailable', 'The assistant is unavailable right now.');
  }
}
