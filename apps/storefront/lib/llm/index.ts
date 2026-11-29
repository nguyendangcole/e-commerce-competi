import 'server-only';
import { createLlm, llmConfigFromEnv, type Llm } from './client';

export * from './client';

/**
 * The app's LLM client (lib/llm/client.ts), configured from the environment:
 *
 *   LLM_BASE_URL          OpenAI-compatible base URL, e.g. https://generativelanguage.googleapis.com/v1beta/openai/
 *   LLM_API_KEY           the provider's key. Server-side only: never send it to the browser.
 *   LLM_MODEL             primary model, e.g. gemini-3.5-flash-lite
 *   LLM_FALLBACK_MODELS   comma-separated, tried after the primary, e.g. gemini-3.1-flash-lite
 *   LLM_TIMEOUT_MS        per attempt (default 12000)
 *   LLM_DEADLINE_MS       whole call, retries included (default 20000)
 *   LLM_MAX_ATTEMPTS      default 3
 *   LLM_REASONING_EFFORT  sent as reasoning_effort (default low; "off" leaves it out)
 *
 * Callers catch LlmError and degrade by `kind` instead of showing an error page:
 *
 *   try {
 *     const { value } = await llm().json({ messages, schema });
 *   } catch (err) {
 *     if (!isLlmError(err)) throw err;
 *     // fall back to fixed rules / a template reply
 *   }
 *
 * One line per attempt goes to the server log ("[llm] {...}": model, status,
 * outcome, ms, tokens), never the prompt, the reply or the key.
 * Check the settings with one real call: npm run check:llm (scripts/check-llm.mjs).
 */

let instance: Llm | null = null;

export function llm(): Llm {
  if (!instance) {
    instance = createLlm({
      ...llmConfigFromEnv(process.env),
      log: (event) => (event.outcome === 'ok' ? console.info : console.warn)('[llm]', JSON.stringify(event)),
    });
  }
  return instance;
}
