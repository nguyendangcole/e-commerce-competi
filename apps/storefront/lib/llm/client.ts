/**
 * A small client for an OpenAI-compatible Chat Completions API: Gemini through
 * https://generativelanguage.googleapis.com/v1beta/openai/, or Groq, Ollama,
 * OpenAI … (the provider is only a base URL, a key and model names).
 *
 * The deployed site must keep answering until 11/12 without code changes (no
 * updates after the 03/12 deadline), on a free tier that sometimes answers
 * 503 "high demand" or hangs. So every call:
 *   - has a timeout per attempt and a deadline for the whole call, so nobody
 *     waits long for a reply;
 *   - moves on to the next model after a 429, 5xx, timeout, network error or
 *     unusable reply, cycling through `models` (primary first);
 *   - drops a model that answers 400/404/422 or refuses (a model the provider
 *     retired, renamed or that blocks the content) and tries the others;
 *   - stops at once on 401/403 (the key or the project is the problem) or when
 *     the caller aborts.
 * When it gives up it throws an LlmError whose `kind` tells the caller how to
 * degrade (fixed rules, a template reply, "try again later").
 *
 * Nothing here logs prompts, replies or the key: log events carry only the
 * model, status, timing and token counts.
 *
 * No imports, so `node --test` can load this file directly (tests/llm-client.test.mjs).
 */

export type LlmRole = 'system' | 'user' | 'assistant';

export interface LlmMessage {
  role: LlmRole;
  content: string;
}

export type LlmErrorKind =
  /** No base URL, key or model is set. */
  | 'not_configured'
  /** 401/403: the key is wrong, or the project may not use this API or tier. */
  | 'auth'
  /** 429 on the last attempt: quota or rate limit. */
  | 'rate_limited'
  /** 5xx or a network error on the last attempt. */
  | 'unavailable'
  /** The last attempt ran out of time. */
  | 'timeout'
  /** 400/404/422 from every model: a bad request or unknown model names. */
  | 'rejected'
  /** Every remaining model blocked the content (finish_reason content_filter). */
  | 'refused'
  /** The reply was empty, not JSON when JSON was asked for, or failed `parse`. */
  | 'invalid_response'
  /** The caller's signal aborted the call. */
  | 'aborted';

export class LlmError extends Error {
  kind: LlmErrorKind;
  /** HTTP status of the last attempt, when there was a response. */
  status: number | null;
  /** The model of the last attempt. */
  model: string | null;
  attempts: number;
  constructor(kind: LlmErrorKind, message: string, details: { status?: number | null; model?: string | null; attempts?: number } = {}) {
    super(message);
    this.name = 'LlmError';
    this.kind = kind;
    this.status = details.status ?? null;
    this.model = details.model ?? null;
    this.attempts = details.attempts ?? 0;
  }
}

/** True for an LlmError from any copy of this module (next dev can load more than one). */
export function isLlmError(err: unknown): err is LlmError {
  return !!err && typeof err === 'object' && (err as { name?: unknown }).name === 'LlmError' && typeof (err as { kind?: unknown }).kind === 'string';
}

export interface LlmLogEvent {
  model: string;
  /** 1-based attempt number within the call. */
  attempt: number;
  /** HTTP status, or null when there was no response (timeout, network error). */
  status: number | null;
  outcome: 'ok' | Exclude<LlmErrorKind, 'not_configured' | 'aborted'> | 'aborted';
  ms: number;
  inputTokens?: number;
  outputTokens?: number;
}

export interface LlmConfig {
  /** With or without a trailing slash, e.g. https://generativelanguage.googleapis.com/v1beta/openai/ */
  baseUrl: string;
  apiKey: string;
  /** Primary model first, then fallbacks. */
  models: string[];
  /** Per attempt. Default 12000. */
  timeoutMs?: number;
  /** For the whole call, retries included. Default 20000. */
  deadlineMs?: number;
  /** Default 3. */
  maxAttempts?: number;
  /** Sent as `reasoning_effort` (Gemini, OpenAI). null or '' → not sent. */
  reasoningEffort?: string | null;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (event: LlmLogEvent) => void;
}

export interface LlmRequest {
  messages: LlmMessage[];
  /** Tried first for this call; the configured models follow it as fallbacks. */
  model?: string;
  /** Default 1024. On thinking models this may also cover the reasoning tokens. */
  maxTokens?: number;
  /** Left to the provider's default when unset (Gemini 3 advises keeping it). */
  temperature?: number;
  /** Override the configured per-attempt timeout / whole-call deadline for this call. */
  timeoutMs?: number;
  deadlineMs?: number;
  signal?: AbortSignal;
}

export interface LlmJsonRequest<T> extends LlmRequest {
  /** A JSON Schema the reply must follow (sent as response_format json_schema, strict). */
  schema: { name: string; schema: Record<string, unknown> };
  /** Checks or converts the parsed JSON; throwing makes the attempt count as an invalid reply. */
  parse?: (value: unknown) => T;
}

export interface LlmResult {
  text: string;
  /** The model that answered. */
  model: string;
  attempts: number;
  ms: number;
  /** The reply hit the token limit (finish_reason "length"). */
  truncated: boolean;
  usage: { input: number; output: number } | null;
}

export interface LlmJsonResult<T> extends LlmResult {
  value: T;
}

export interface Llm {
  readonly configured: boolean;
  chat(req: LlmRequest): Promise<LlmResult>;
  json<T = unknown>(req: LlmJsonRequest<T>): Promise<LlmJsonResult<T>>;
}

function positive(value: string | undefined): number | undefined {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** The LLM_* variables (documented in lib/llm/index.ts) as a config, without a logger. */
export function llmConfigFromEnv(env: Record<string, string | undefined>): LlmConfig {
  const effort = env.LLM_REASONING_EFFORT?.trim();
  return {
    baseUrl: env.LLM_BASE_URL ?? '',
    apiKey: env.LLM_API_KEY ?? '',
    models: [env.LLM_MODEL ?? '', ...(env.LLM_FALLBACK_MODELS ?? '').split(',')],
    timeoutMs: positive(env.LLM_TIMEOUT_MS),
    deadlineMs: positive(env.LLM_DEADLINE_MS),
    maxAttempts: positive(env.LLM_MAX_ATTEMPTS),
    reasoningEffort: !effort ? 'low' : effort.toLowerCase() === 'off' ? null : effort,
  };
}

/** Below this much time left, another attempt is not worth starting. */
const MIN_ATTEMPT_MS = 500;

type Failure = { kind: Exclude<LlmErrorKind, 'not_configured'>; status: number | null; message: string; skipModel: boolean; fatal: boolean };

function failureFor(status: number, providerMessage: string): Failure {
  const message = `HTTP ${status}${providerMessage ? `: ${providerMessage}` : ''}`;
  // Gemini answers a bad key with 400 ("Invalid Auth key.", "API key not valid …"), not 401.
  const badKey = status === 400 && /\b(api|auth)[ _-]?key\b/i.test(providerMessage);
  if (status === 401 || status === 403 || badKey) return { kind: 'auth', status, message, skipModel: false, fatal: true };
  if (status === 429) return { kind: 'rate_limited', status, message, skipModel: false, fatal: false };
  if (status === 408 || status >= 500) return { kind: 'unavailable', status, message, skipModel: false, fatal: false };
  return { kind: 'rejected', status, message, skipModel: true, fatal: false };
}

/** The provider's error message: Gemini wraps the error object in an array. */
function providerMessage(body: unknown): string {
  const err = Array.isArray(body) ? (body[0] as { error?: unknown } | undefined)?.error : (body as { error?: unknown } | null)?.error;
  const msg = err && typeof err === 'object' ? (err as { message?: unknown }).message : typeof err === 'string' ? err : null;
  return typeof msg === 'string' ? msg.slice(0, 300) : '';
}

/** Removes a ```json … ``` fence, for providers that ignore response_format. */
function unfence(text: string): string {
  const m = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(text);
  return m ? m[1] : text;
}

function nextModel(order: string[], dropped: Set<string>, prev: string | null): string | null {
  if (prev === null) return order.find((m) => !dropped.has(m)) ?? null;
  const at = order.indexOf(prev);
  for (let k = 1; k <= order.length; k++) {
    const m = order[(at + k) % order.length];
    if (!dropped.has(m)) return m;
  }
  return null;
}

export function createLlm(config: LlmConfig): Llm {
  const base = config.baseUrl.trim().replace(/\/+$/, '');
  const apiKey = config.apiKey.trim();
  const models = [...new Set(config.models.map((m) => m.trim()).filter(Boolean))];
  const configured = !!base && !!apiKey && models.length > 0;
  const timeoutMs = config.timeoutMs ?? 12000;
  const deadlineMs = config.deadlineMs ?? 20000;
  const maxAttempts = Math.max(1, config.maxAttempts ?? 3);
  const effort = config.reasoningEffort?.trim() || null;
  const doFetch = config.fetch ?? ((url: string, init: RequestInit) => globalThis.fetch(url, init));
  const sleep = config.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = config.now ?? (() => Date.now());
  const log = config.log ?? (() => {});

  async function run<T>(req: LlmRequest, extra: Record<string, unknown>, accept: (text: string) => T): Promise<LlmJsonResult<T>> {
    if (!configured) throw new LlmError('not_configured', 'LLM is not configured (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL)');
    const order = [...new Set([req.model?.trim(), ...models].filter((m): m is string => !!m))];
    const perAttemptMs = req.timeoutMs ?? timeoutMs;
    const callMs = req.deadlineMs ?? deadlineMs;
    const dropped = new Set<string>();
    const started = now();
    let prev: string | null = null;
    let last: Failure | null = null;
    let attempts = 0;

    const giveUp = (f: Failure, model: string | null) =>
      new LlmError(f.kind, `LLM call failed after ${attempts} attempt(s): ${f.message}`, { status: f.status, model, attempts });

    while (attempts < maxAttempts) {
      if (req.signal?.aborted) throw new LlmError('aborted', 'LLM call aborted', { model: prev, attempts });
      const left = callMs - (now() - started);
      if (left < MIN_ATTEMPT_MS) break;
      const model = nextModel(order, dropped, prev);
      if (!model) break;
      if (model === prev) {
        // Same model again (no other one left): a short pause, within the deadline.
        const pause = Math.min(300 * attempts, left - MIN_ATTEMPT_MS);
        if (pause > 0) await sleep(pause);
        if (req.signal?.aborted) throw new LlmError('aborted', 'LLM call aborted', { model: prev, attempts });
      }
      attempts += 1;
      prev = model;

      const t0 = now();
      const timer = AbortSignal.timeout(Math.max(1, Math.min(perAttemptMs, callMs - (t0 - started))));
      const signal = req.signal ? AbortSignal.any([timer, req.signal]) : timer;
      const body: Record<string, unknown> = { model, messages: req.messages, max_tokens: req.maxTokens ?? 1024, ...extra };
      if (req.temperature !== undefined) body.temperature = req.temperature;
      if (effort) body.reasoning_effort = effort;

      let failure: Failure;
      try {
        const res = await doFetch(`${base}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify(body),
          signal,
        });
        const raw = await res.text();
        let json: unknown = null;
        try {
          json = raw ? JSON.parse(raw) : null;
        } catch {
          json = null;
        }
        if (!res.ok) {
          failure = failureFor(res.status, providerMessage(json));
        } else {
          const r = json as {
            choices?: { message?: { content?: unknown }; finish_reason?: unknown }[];
            usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
          } | null;
          const choice = r?.choices?.[0];
          const content = choice?.message?.content;
          const finish = choice?.finish_reason;
          const u = r?.usage;
          const usage =
            u && typeof u.prompt_tokens === 'number' && typeof u.completion_tokens === 'number'
              ? { input: u.prompt_tokens, output: u.completion_tokens }
              : null;
          const ms = now() - t0;
          if (typeof content !== 'string' || !content.trim()) {
            failure =
              finish === 'content_filter'
                ? { kind: 'refused', status: res.status, message: 'the model blocked the content', skipModel: true, fatal: false }
                : { kind: 'invalid_response', status: res.status, message: 'empty reply', skipModel: false, fatal: false };
          } else {
            try {
              const value = accept(content);
              log({ model, attempt: attempts, status: res.status, outcome: 'ok', ms, inputTokens: usage?.input, outputTokens: usage?.output });
              return { text: content, value, model, attempts, ms: now() - started, truncated: finish === 'length', usage };
            } catch (err) {
              const why = err instanceof Error ? err.message : String(err);
              failure = { kind: 'invalid_response', status: res.status, message: `unusable reply: ${why.slice(0, 200)}`, skipModel: false, fatal: false };
            }
          }
        }
      } catch (err) {
        if (req.signal?.aborted) {
          log({ model, attempt: attempts, status: null, outcome: 'aborted', ms: now() - t0 });
          throw new LlmError('aborted', 'LLM call aborted', { model, attempts });
        }
        failure = timer.aborted
          ? { kind: 'timeout', status: null, message: `no reply within ${now() - t0} ms`, skipModel: false, fatal: false }
          : { kind: 'unavailable', status: null, message: `network error: ${err instanceof Error ? err.message : String(err)}`, skipModel: false, fatal: false };
      }

      log({ model, attempt: attempts, status: failure.status, outcome: failure.kind, ms: now() - t0 });
      last = failure;
      if (failure.fatal) throw giveUp(failure, model);
      if (failure.skipModel) dropped.add(model);
    }

    throw last
      ? giveUp(last, prev)
      : new LlmError('timeout', `LLM call ran out of time before an attempt could start`, { model: prev, attempts });
  }

  return {
    configured,
    async chat(req) {
      const { value: _value, ...result } = await run(req, {}, (text) => text);
      return result;
    },
    json<T>(req: LlmJsonRequest<T>) {
      const extra = { response_format: { type: 'json_schema', json_schema: { name: req.schema.name, strict: true, schema: req.schema.schema } } };
      return run<T>(req, extra, (text) => {
        const parsed: unknown = JSON.parse(unfence(text));
        return req.parse ? req.parse(parsed) : (parsed as T);
      });
    },
  };
}
