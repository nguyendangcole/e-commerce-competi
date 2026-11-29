// Run: npm test   (node --test, Node >= 22.18 strips the TypeScript types)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLlm, isLlmError, llmConfigFromEnv, LlmError } from '../lib/llm/client.ts';

const KEY = 'test-key-123';

const ok = (content, extra = {}) =>
  new Response(
    JSON.stringify({
      choices: [{ index: 0, finish_reason: extra.finish ?? 'stop', message: { role: 'assistant', content } }],
      model: 'whatever',
      usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 },
    }),
    { status: 200 },
  );

// Gemini's OpenAI-compatible endpoint wraps errors in an array.
const fail = (status, message = 'boom') =>
  new Response(JSON.stringify([{ error: { code: status, message, status: 'X' } }]), { status });

/** Never answers; rejects when the request is aborted, like fetch does. */
const hang = (_url, init) =>
  new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true }));

/** A fake fetch that answers each call with the next handler and records the requests. */
function fakeFetch(...handlers) {
  const calls = [];
  const fn = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, init, body, model: body.model });
    const h = handlers[Math.min(calls.length - 1, handlers.length - 1)];
    // A body can be read once: hand out a copy so the last handler can repeat.
    return typeof h === 'function' ? h(url, init) : h.clone();
  };
  fn.calls = calls;
  return fn;
}

function client(fetch, overrides = {}) {
  const events = [];
  const sleeps = [];
  const llm = createLlm({
    baseUrl: 'https://llm.example/v1beta/openai/',
    apiKey: KEY,
    models: ['primary', 'backup'],
    fetch,
    sleep: async (ms) => void sleeps.push(ms),
    log: (e) => events.push(e),
    ...overrides,
  });
  return { llm, events, sleeps };
}

const ask = { messages: [{ role: 'user', content: 'Tin này có phải lừa đảo không?' }] };

async function rejection(promise) {
  try {
    await promise;
  } catch (err) {
    assert.ok(isLlmError(err), `expected an LlmError, got ${err}`);
    return err;
  }
  assert.fail('expected the call to fail');
}

test('without a base URL, key or model nothing is sent', async () => {
  const fetch = fakeFetch(ok('hi'));
  for (const cfg of [{ baseUrl: '' }, { apiKey: ' ' }, { models: ['', ' '] }]) {
    const { llm } = client(fetch, cfg);
    assert.equal(llm.configured, false);
    const err = await rejection(llm.chat(ask));
    assert.equal(err.kind, 'not_configured');
  }
  assert.equal(fetch.calls.length, 0);
});

test('sends an OpenAI-compatible request and returns the reply', async () => {
  const fetch = fakeFetch(ok('Có, đây là lừa đảo.'));
  const { llm, events } = client(fetch, { reasoningEffort: 'low' });
  const r = await llm.chat({ ...ask, maxTokens: 200 });

  const [call] = fetch.calls;
  assert.equal(call.url, 'https://llm.example/v1beta/openai/chat/completions');
  assert.equal(call.init.method, 'POST');
  assert.equal(call.init.headers.Authorization, `Bearer ${KEY}`);
  assert.deepEqual(call.body, { model: 'primary', messages: ask.messages, max_tokens: 200, reasoning_effort: 'low' });

  assert.equal(r.text, 'Có, đây là lừa đảo.');
  assert.equal(r.model, 'primary');
  assert.equal(r.attempts, 1);
  assert.equal(r.truncated, false);
  assert.deepEqual(r.usage, { input: 12, output: 5 });
  assert.deepEqual(events.map((e) => [e.model, e.outcome, e.status]), [['primary', 'ok', 200]]);
});

test('reasoning_effort and temperature are only sent when set', async () => {
  const fetch = fakeFetch(ok('a'));
  await client(fetch, { reasoningEffort: null }).llm.chat(ask);
  await client(fetch, { reasoningEffort: 'medium' }).llm.chat({ ...ask, temperature: 0.2 });
  assert.equal('reasoning_effort' in fetch.calls[0].body, false);
  assert.equal('temperature' in fetch.calls[0].body, false);
  assert.equal(fetch.calls[1].body.reasoning_effort, 'medium');
  assert.equal(fetch.calls[1].body.temperature, 0.2);
});

test('a busy primary model (503) hands over to the fallback', async () => {
  const fetch = fakeFetch(fail(503, 'This model is currently experiencing high demand.'), ok('từ model dự phòng'));
  const { llm, events } = client(fetch);
  const r = await llm.chat(ask);
  assert.deepEqual(fetch.calls.map((c) => c.model), ['primary', 'backup']);
  assert.equal(r.text, 'từ model dự phòng');
  assert.equal(r.model, 'backup');
  assert.equal(r.attempts, 2);
  assert.deepEqual(events.map((e) => e.outcome), ['unavailable', 'ok']);
});

test('a primary model that hangs times out and the fallback answers', async () => {
  const fetch = fakeFetch(hang, ok('kịp giờ'));
  const { llm, events } = client(fetch, { timeoutMs: 30 });
  const r = await llm.chat(ask);
  assert.equal(r.model, 'backup');
  assert.equal(events[0].outcome, 'timeout');
  assert.equal(events[0].status, null);
});

test('a bad key or a restricted project (401/403) stops at once', async () => {
  for (const status of [401, 403]) {
    const fetch = fakeFetch(fail(status, 'The Gemini API free tier is not available for this project.'), ok('never'));
    const err = await rejection(client(fetch).llm.chat(ask));
    assert.equal(err.kind, 'auth');
    assert.equal(err.status, status);
    assert.equal(err.attempts, 1);
    assert.match(err.message, /free tier is not available/);
    assert.equal(fetch.calls.length, 1);
  }
});

test('a bad key reported as 400 (Gemini) also stops at once', async () => {
  for (const message of ['Invalid Auth key.', 'API key not valid. Please pass a valid API key.']) {
    const fetch = fakeFetch(fail(400, message), ok('never'));
    const err = await rejection(client(fetch).llm.chat(ask));
    assert.equal(err.kind, 'auth', message);
    assert.equal(fetch.calls.length, 1);
  }
});

test('a model the provider no longer knows (404) is dropped, not retried', async () => {
  const fetch = fakeFetch(fail(404, 'models/primary is not found'), fail(503), fail(503));
  const err = await rejection(client(fetch).llm.chat(ask));
  assert.deepEqual(fetch.calls.map((c) => c.model), ['primary', 'backup', 'backup']);
  assert.equal(err.kind, 'unavailable');
  assert.equal(err.model, 'backup');
  assert.equal(err.attempts, 3);
});

test('when every model rejects the request, the error says so', async () => {
  const fetch = fakeFetch(fail(400, 'Invalid argument'));
  const err = await rejection(client(fetch).llm.chat(ask));
  assert.deepEqual(fetch.calls.map((c) => c.model), ['primary', 'backup']);
  assert.equal(err.kind, 'rejected');
  assert.equal(err.status, 400);
});

test('rate limits cycle through the models, then give up with rate_limited', async () => {
  const fetch = fakeFetch(fail(429, 'Resource has been exhausted'));
  const { llm, sleeps } = client(fetch);
  const err = await rejection(llm.chat(ask));
  assert.deepEqual(fetch.calls.map((c) => c.model), ['primary', 'backup', 'primary']);
  assert.equal(err.kind, 'rate_limited');
  assert.equal(err.status, 429);
  assert.match(err.message, /Resource has been exhausted/);
  assert.deepEqual(sleeps, [], 'switching model needs no pause');
});

test('with a single model it retries after a short pause', async () => {
  const fetch = fakeFetch(fail(503), fail(500), ok('lần ba'));
  const { llm, sleeps } = client(fetch, { models: ['only'] });
  const r = await llm.chat(ask);
  assert.equal(r.attempts, 3);
  assert.deepEqual(fetch.calls.map((c) => c.model), ['only', 'only', 'only']);
  assert.deepEqual(sleeps, [300, 600]);
});

test('the deadline caps the whole call, however many attempts are allowed', async () => {
  const fetch = fakeFetch(hang);
  const { llm } = client(fetch, { timeoutMs: 400, deadlineMs: 900, maxAttempts: 10 });
  const started = Date.now();
  const err = await rejection(llm.chat(ask));
  const took = Date.now() - started;
  assert.equal(err.kind, 'timeout');
  assert.ok(fetch.calls.length <= 2, `${fetch.calls.length} attempts`);
  assert.ok(took < 1500, `took ${took} ms`);
});

test('a call can set a tighter timeout and deadline than the defaults', async () => {
  const fetch = fakeFetch(hang);
  const { llm } = client(fetch, { timeoutMs: 10000, deadlineMs: 20000 });
  const started = Date.now();
  const err = await rejection(llm.chat({ ...ask, timeoutMs: 300, deadlineMs: 700 }));
  assert.equal(err.kind, 'timeout');
  assert.ok(Date.now() - started < 1200, `took ${Date.now() - started} ms`);
  assert.ok(fetch.calls.length <= 2);
});

test('the caller can abort; nothing is retried after that', async () => {
  const fetch = fakeFetch(hang);
  const { llm } = client(fetch, { timeoutMs: 5000 });
  const ctl = new AbortController();
  setTimeout(() => ctl.abort(), 20);
  const err = await rejection(llm.chat({ ...ask, signal: ctl.signal }));
  assert.equal(err.kind, 'aborted');
  assert.equal(fetch.calls.length, 1);

  const before = fetch.calls.length;
  const err2 = await rejection(llm.chat({ ...ask, signal: AbortSignal.abort() }));
  assert.equal(err2.kind, 'aborted');
  assert.equal(fetch.calls.length, before, 'an already aborted call sends nothing');
});

test('a network error counts as unavailable and moves on', async () => {
  const fetch = fakeFetch(() => Promise.reject(new TypeError('fetch failed')), ok('ok'));
  const { llm, events } = client(fetch);
  const r = await llm.chat(ask);
  assert.equal(r.model, 'backup');
  assert.equal(events[0].outcome, 'unavailable');
});

test('an empty reply is retried; a blocked one drops the model', async () => {
  const empty = fakeFetch(ok(''), ok('có nội dung'));
  assert.equal((await client(empty).llm.chat(ask)).text, 'có nội dung');

  const blocked = fakeFetch(ok('', { finish: 'content_filter' }), ok('model khác trả lời'));
  const { llm, events } = client(blocked);
  const r = await llm.chat(ask);
  assert.equal(r.model, 'backup');
  assert.equal(events[0].outcome, 'refused');

  const allBlocked = fakeFetch(ok(null, { finish: 'content_filter' }));
  const err = await rejection(client(allBlocked).llm.chat(ask));
  assert.equal(err.kind, 'refused');
  assert.equal(allBlocked.calls.length, 2, 'each model is asked once');
});

test('a reply cut at the token limit is marked truncated', async () => {
  const r = await client(fakeFetch(ok('Tin này có dấu hiệu', { finish: 'length' }))).llm.chat(ask);
  assert.equal(r.truncated, true);
});

test('a per-call model goes first, with the configured models as fallbacks', async () => {
  const fetch = fakeFetch(fail(503), fail(503), ok('ok'));
  await client(fetch).llm.chat({ ...ask, model: 'stronger' });
  assert.deepEqual(fetch.calls.map((c) => c.model), ['stronger', 'primary', 'backup']);
});

const claims = {
  name: 'claims',
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['order_numbers', 'asks_otp'],
    properties: { order_numbers: { type: 'array', items: { type: 'string' } }, asks_otp: { type: 'boolean' } },
  },
};

test('json() asks for the schema and returns the parsed value', async () => {
  const fetch = fakeFetch(ok('{"order_numbers":["#12345"],"asks_otp":true}'));
  const r = await client(fetch).llm.json({ ...ask, schema: claims });
  assert.deepEqual(fetch.calls[0].body.response_format, {
    type: 'json_schema',
    json_schema: { name: 'claims', strict: true, schema: claims.schema },
  });
  assert.deepEqual(r.value, { order_numbers: ['#12345'], asks_otp: true });
});

test('json() accepts a fenced reply and retries one that is not JSON', async () => {
  const fenced = await client(fakeFetch(ok('```json\n{"order_numbers":[],"asks_otp":false}\n```'))).llm.json({ ...ask, schema: claims });
  assert.deepEqual(fenced.value, { order_numbers: [], asks_otp: false });

  const fetch = fakeFetch(ok('Đây là kết quả: không có'), ok('{"order_numbers":[],"asks_otp":false}'));
  const { llm, events } = client(fetch);
  const r = await llm.json({ ...ask, schema: claims });
  assert.equal(r.attempts, 2);
  assert.deepEqual(events.map((e) => e.outcome), ['invalid_response', 'ok']);
});

test('json() runs the parse check; a value it rejects counts as an invalid reply', async () => {
  const parse = (v) => {
    if (typeof v?.asks_otp !== 'boolean') throw new Error('asks_otp missing');
    return v;
  };
  const fetch = fakeFetch(ok('{"order_numbers":[]}'));
  const err = await rejection(client(fetch).llm.json({ ...ask, schema: claims, parse }));
  assert.equal(err.kind, 'invalid_response');
  assert.match(err.message, /asks_otp missing/);
});

test('neither errors nor log events carry the key, the prompt or the reply', async () => {
  const fetch = fakeFetch(fail(503), ok('Câu trả lời bí mật'), fail(401));
  const { llm, events } = client(fetch);
  await llm.chat(ask);
  const err = await rejection(llm.chat(ask));
  const seen = JSON.stringify(events) + err.message + JSON.stringify(err);
  for (const secret of [KEY, 'lừa đảo', 'bí mật']) assert.equal(seen.includes(secret), false, secret);
});

test('the environment maps to a config', () => {
  const cfg = llmConfigFromEnv({
    LLM_BASE_URL: 'https://x/v1/',
    LLM_API_KEY: 'k',
    LLM_MODEL: 'a',
    LLM_FALLBACK_MODELS: ' b , ,c',
    LLM_TIMEOUT_MS: '8000',
    LLM_DEADLINE_MS: 'abc',
  });
  assert.deepEqual(cfg.models.map((m) => m.trim()).filter(Boolean), ['a', 'b', 'c']);
  assert.equal(cfg.timeoutMs, 8000);
  assert.equal(cfg.deadlineMs, undefined);
  assert.equal(cfg.reasoningEffort, 'low');
  assert.equal(llmConfigFromEnv({ LLM_REASONING_EFFORT: 'off' }).reasoningEffort, null);
  assert.equal(llmConfigFromEnv({ LLM_REASONING_EFFORT: 'minimal' }).reasoningEffort, 'minimal');
  assert.equal(createLlm(llmConfigFromEnv({})).configured, false);
});

test('LlmError is recognised across module copies', () => {
  assert.equal(isLlmError(new LlmError('timeout', 'x')), true);
  assert.equal(isLlmError({ name: 'LlmError', kind: 'timeout' }), true);
  assert.equal(isLlmError(new Error('x')), false);
  assert.equal(isLlmError(null), false);
});
