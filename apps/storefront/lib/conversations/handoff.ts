/**
 * Glue between the shop assistant (/api/assistant) and the conversation store:
 * spotting "let me talk to a person", turning a reply into the text that is
 * stored, and guarding a streamed reply so no token reaches the shopper once a
 * person has taken over.
 *
 * No 'server-only' and no path aliases, so `node --test` can import it.
 */

/** Vietnamese and English ways of asking for a person. */
const HUMAN_PATTERNS: RegExp[] = [
  /(gặp|gap|nói chuyện|noi chuyen|trò chuyện|tro chuyen|chat|kết nối|ket noi|chuyển|chuyen|cần|can|muốn|muon|gọi|goi|cho (tôi|toi|em|mình|minh))[^.?!\n]{0,24}(nhân viên|nhan vien|người thật|nguoi that|tư vấn viên|tu van vien|cskh|chăm sóc khách hàng|người hỗ trợ|nguoi ho tro|admin)/u,
  /\b(talk|speak|chat|connect|transfer)\b[^.?!\n]{0,24}\b(human|person|agent|someone|staff|representative)\b/,
  /\b(real|live)\s+(person|human|agent)\b/,
];

export function wantsHuman(text: string): boolean {
  const t = String(text ?? '').toLowerCase().normalize('NFC');
  return HUMAN_PATTERNS.some((re) => re.test(t));
}

/** The assistant's answer when the shopper asks for a person. */
export const HUMAN_REQUESTED_REPLY =
  'Mình đã báo nhân viên rồi, bạn chờ một chút nhé. Khi nhân viên vào, mình sẽ dừng lại để nhân viên hỗ trợ bạn trực tiếp. Trong lúc chờ, bạn cứ hỏi tiếp, mình vẫn trả lời được.';

const MAX_STORED = 4000;

/** What is stored for an assistant reply: its text, or a short stand-in when it only shows cards. */
export function storedReplyText(reply: { reply?: string; products?: unknown[] }): string {
  const text = String(reply.reply ?? '').trim();
  if (text) return text.slice(0, MAX_STORED);
  const n = Array.isArray(reply.products) ? reply.products.length : 0;
  return n ? `[${n} sản phẩm gợi ý]` : '[Trả lời]';
}

/** What is stored for the shopper's message: the text, or a note for a photo / "similar to" request. */
export function storedInboundText(input: { message: string; hasImage?: boolean; similar?: string | null }): string {
  const text = input.message.trim();
  const tags = [input.hasImage ? '[Ảnh]' : '', input.similar ? `[Tương tự: ${input.similar}]` : ''].filter(Boolean).join(' ');
  return [tags, text].filter(Boolean).join(' ').slice(0, MAX_STORED) || '[Tin nhắn trống]';
}

export interface GuardHooks {
  /** Still allowed to talk to the shopper? Asked before every streamed piece. */
  stillOwner(): boolean;
  /**
   * The reply is complete: store it. Returns extra fields for the final
   * `done` event, or null when the store refused it (a person took over).
   */
  commit(reply: Record<string, unknown>): Record<string, unknown> | null;
  /** Extra fields for the `dropped` event (e.g. the conversation's new owner). */
  dropped(): Record<string, unknown>;
}

/**
 * Passes an SSE reply (`delta` … `done`) through, but stops the moment the
 * assistant no longer owns the conversation: the shopper then gets a single
 * `dropped` event and the client removes the half-written reply.
 */
export function guardStream(inner: ReadableStream<Uint8Array>, hooks: GuardHooks): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = inner.getReader();
  let buffer = '';
  let streamed = '';
  let finished = false;

  const block = (event: string, payload: unknown) => encoder.encode(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const end = (event?: string, payload?: unknown) => {
        if (finished) return;
        finished = true;
        if (event) controller.enqueue(block(event, payload));
        controller.close();
        reader.cancel().catch(() => {});
      };
      const drop = () => end('dropped', { dropped: true, ...hooks.dropped() });

      const handle = (raw: string) => {
        let event = 'message';
        const data: string[] = [];
        for (const line of raw.split('\n')) {
          const l = line.replace(/\r$/, '');
          if (l.startsWith('event:')) event = l.slice(6).trim();
          else if (l.startsWith('data:')) data.push(l.slice(5).trim());
        }
        if (event === 'done') {
          let payload: Record<string, unknown> = {};
          try {
            payload = JSON.parse(data.join('\n'));
          } catch {}
          const extra = hooks.commit(payload);
          if (extra) end('done', { ...payload, ...extra });
          else drop();
          return;
        }
        if (!hooks.stillOwner()) return drop();
        if (event === 'delta') {
          try {
            const piece = JSON.parse(data.join('\n')) as { text?: unknown };
            if (typeof piece.text === 'string') streamed += piece.text;
          } catch {}
        }
        controller.enqueue(encoder.encode(`${raw}\n\n`));
      };

      try {
        while (!finished) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() ?? '';
          for (const part of parts) {
            if (finished) break;
            if (part.trim()) handle(part);
          }
        }
        if (!finished && buffer.trim()) handle(buffer);
        if (!finished) {
          // The stream ended without `done`: store what was streamed, as the client shows it.
          if (!streamed.trim()) return end();
          const extra = hooks.commit({ reply: streamed });
          if (extra) end();
          else drop();
        }
      } catch {
        end();
      }
    },
    cancel() {
      finished = true;
      reader.cancel().catch(() => {});
    },
  });
}
