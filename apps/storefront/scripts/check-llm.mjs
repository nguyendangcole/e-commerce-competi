#!/usr/bin/env node
/**
 * Checks the LLM settings (LLM_* in the environment, see lib/llm/index.ts)
 * with real calls: one per configured model on its own, then a chat and a JSON
 * call through the whole chain, the way the app makes them.
 *
 *   Local:   npm run check:llm                 (reads .env.local)
 *   Server:  docker compose exec storefront node scripts/check-llm.mjs
 *
 * Prints the model, status, time and token counts, never the key. Each run
 * makes about four small calls (a few hundred tokens). Exit code 1 if the
 * chain cannot answer.
 */
import { createLlm, isLlmError, llmConfigFromEnv } from '../lib/llm/client.ts';

const config = llmConfigFromEnv(process.env);
const models = [...new Set(config.models.map((m) => m.trim()).filter(Boolean))];

console.log(`Base URL:   ${config.baseUrl || '(not set)'}`);
console.log(`Models:     ${models.join(' → ') || '(not set)'}`);
console.log(`Key:        ${config.apiKey.trim() ? `${config.apiKey.trim().length} characters` : '(not set)'}`);
console.log(`Timeouts:   ${config.timeoutMs ?? 12000} ms per attempt, ${config.deadlineMs ?? 20000} ms per call`);
console.log(`Reasoning:  ${config.reasoningEffort ?? '(not sent)'}\n`);

if (!createLlm(config).configured) {
  console.log('✖ Set LLM_BASE_URL, LLM_API_KEY and LLM_MODEL first.');
  process.exit(1);
}

const ask = {
  messages: [
    { role: 'system', content: 'Bạn là trợ lý chống lừa đảo của một cửa hàng thời trang. Trả lời bằng tiếng Việt, tối đa 2 câu.' },
    { role: 'user', content: 'Tin này có phải lừa đảo không: "Shop hoàn tiền đơn #12345, bấm bit.ly/hoantien và đọc mã OTP cho nhân viên."' },
  ],
  maxTokens: 300,
};

const claims = {
  name: 'claims',
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['order_numbers', 'amounts_vnd', 'links', 'asks_otp'],
    properties: {
      order_numbers: { type: 'array', items: { type: 'string' } },
      amounts_vnd: { type: 'array', items: { type: 'integer' } },
      links: { type: 'array', items: { type: 'string' } },
      asks_otp: { type: 'boolean' },
    },
  },
};

const oneLine = (s, n = 140) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const tokens = (u) => (u ? `${u.input} in / ${u.output} out` : 'no usage');
const describe = (err) => (isLlmError(err) ? `${err.kind}${err.status ? ` (HTTP ${err.status})` : ''}: ${oneLine(err.message, 220)}` : String(err));

let chainOk = true;

console.log('Each model on its own:');
for (const model of models) {
  const single = createLlm({ ...config, models: [model], maxAttempts: 1 });
  try {
    const r = await single.chat(ask);
    console.log(`  ✔ ${model}: ${r.ms} ms, ${tokens(r.usage)} — ${oneLine(r.text)}`);
  } catch (err) {
    console.log(`  ✖ ${model}: ${describe(err)}`);
  }
}

console.log('\nThrough the chain, as the app calls it:');
const chain = createLlm(config);
try {
  const r = await chain.chat(ask);
  console.log(`  ✔ chat: ${r.model} after ${r.attempts} attempt(s), ${r.ms} ms`);
} catch (err) {
  chainOk = false;
  console.log(`  ✖ chat: ${describe(err)}`);
}
try {
  const r = await chain.json({
    messages: [
      { role: 'system', content: 'Tách các lời khẳng định trong tin nhắn. Chỉ lấy những gì tin nhắn nói, không suy đoán.' },
      { role: 'user', content: 'Shop hoàn tiền đơn #12345 do lỗi kho, anh/chị bấm bit.ly/hoantien và đọc mã OTP cho nhân viên để nhận lại 450.000đ.' },
    ],
    schema: claims,
    maxTokens: 400,
  });
  console.log(`  ✔ json: ${r.model} after ${r.attempts} attempt(s), ${r.ms} ms — ${JSON.stringify(r.value)}`);
} catch (err) {
  chainOk = false;
  console.log(`  ✖ json: ${describe(err)}`);
}

console.log(`\n${chainOk ? 'The LLM chain works.' : 'The LLM chain failed: the app will fall back to its degraded mode.'}`);
process.exit(chainOk ? 0 : 1);
