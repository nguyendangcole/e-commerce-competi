/**
 * Paths and secrets for the video pipeline. Secrets are read from the team's
 * existing env files at run time and never printed or written anywhere:
 *   - Gemini key: GEMINI_API_KEY, else LLM_API_KEY from the environment,
 *     else apps/storefront/.env.local, else infra/deploy/.env
 *   - staff sign-in: STAFF_USERS ("name:password,…") from the environment,
 *     else infra/deploy/.env; STAFF_NAME picks the account (default: lan)
 *   - shopper password: DEMO_PASSWORD (default "moda-demo", as scripts/seed-demo.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = path.resolve(HERE, '../../..');
export const WORK = path.join(HERE, 'work');
export const OUT = path.join(HERE, 'out');

export const FFMPEG = process.env.FFMPEG_PATH || require('ffmpeg-static');
export const FFPROBE = process.env.FFPROBE_PATH || require('@ffprobe-installer/ffprobe').path;
export const CHROME =
  process.env.CHROME_PATH ||
  (process.platform === 'win32'
    ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');

/** KEY=VALUE lines, as Docker Compose reads them (no shell expansion). */
export function readEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const at = line.indexOf('=');
    if (at < 1) continue;
    let value = line.slice(at + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    out[line.slice(0, at).trim()] = value;
  }
  return out;
}

const storefrontEnv = () => readEnvFile(path.join(REPO, 'apps/storefront/.env.local'));
const deployEnv = () => readEnvFile(path.join(REPO, 'infra/deploy/.env'));

export function geminiKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY;
  if (process.env.LLM_API_KEY && /generativelanguage/.test(process.env.LLM_BASE_URL || 'generativelanguage')) return process.env.LLM_API_KEY;
  for (const env of [storefrontEnv(), deployEnv()]) {
    if (env.LLM_API_KEY && /generativelanguage/.test(env.LLM_BASE_URL || '')) return env.LLM_API_KEY;
  }
  return null;
}

/** { name, password } of the staff account used on camera. */
export function staffLogin() {
  const raw = process.env.STAFF_USERS || deployEnv().STAFF_USERS || '';
  const want = (process.env.STAFF_NAME || 'lan').toLowerCase();
  const users = raw
    .split(',')
    .map((e) => ({ name: e.slice(0, e.indexOf(':')).trim().toLowerCase(), password: e.slice(e.indexOf(':') + 1) }))
    .filter((u) => u.name && u.password && u.password !== u.name);
  const user = users.find((u) => u.name === want) || users[0];
  if (user) return user;
  // next dev without STAFF_USERS has the demo account lan / demo (lib/staff-auth.ts).
  return { name: 'lan', password: 'demo' };
}

export const demoPassword = () => process.env.DEMO_PASSWORD || 'moda-demo';

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
