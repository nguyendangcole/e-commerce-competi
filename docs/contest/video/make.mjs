#!/usr/bin/env node
/**
 * The whole video in one command: voice-over → take → video → checks.
 *   node make.mjs                 (BASE_URL, LIVE_URL, TTS_* as in README.md)
 * A take with problems (an LLM fallback, a missing step) is recorded again,
 * up to 3 times; the best one is built. Each step can also be run alone.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { WORK } from './lib/env.mjs';

const node = (script, ...args) => spawnSync(process.execPath, [script, ...args], { stdio: 'inherit', cwd: path.dirname(new URL(import.meta.url).pathname) }).status;

if (node('tts.mjs') !== 0) process.exit(1);
const tries = Number(process.env.TAKES || 3);
let best = null;
for (let i = 1; i <= tries; i++) {
  console.log(`\n=== take ${i}/${tries}`);
  // A clean staff console for every take: the local recording instance is reset (README §1).
  // Against a deployed site (BASE_URL set) nothing is reset unless RESET_CMD says how.
  const reset = process.env.RESET_CMD ?? (process.env.BASE_URL ? '' : './reset.sh');
  if (reset && spawnSync(reset, { shell: true, stdio: 'inherit', cwd: path.dirname(new URL(import.meta.url).pathname) }).status !== 0) process.exit(1);
  node('record.mjs');
  const take = fs.realpathSync(path.join(WORK, 'take-latest'));
  const q = JSON.parse(fs.readFileSync(path.join(take, 'quality.json'), 'utf8'));
  if (!best || q.problems.length < best.problems) best = { take, problems: q.problems.length };
  if (!q.problems.length) break;
  console.log(`take ${i}: ${q.problems.length} problem(s), ${i < tries ? 'recording again' : 'keeping the best take'}`);
}
if (node('build.mjs', `--take=${best.take}`) !== 0) process.exit(1);
process.exit(node('check.mjs'));
