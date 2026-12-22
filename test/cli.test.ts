import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main } from '../src/cli.ts';
import { appendEntry } from '../src/ledger.ts';

const runsDir = mkdtempSync(join(tmpdir(), 'nightjar-cli-'));
after(() => rmSync(runsDir, { recursive: true, force: true }));

async function run(argv: string[], env: Record<string, string> = {}): Promise<{ code: number; text: string }> {
  const printed: string[] = [];
  const code = await main(argv, { env: { NIGHTJAR_RUNS_DIR: runsDir, ...env }, print: (text) => printed.push(text) });
  return { code, text: printed.join('\n') };
}

test('explains itself, and refuses commands it does not know', async () => {
  assert.equal((await run([])).code, 0);
  const unknown = await run(['nights']);
  assert.equal(unknown.code, 2);
  assert.match(unknown.text, /Unknown command: nights\nUsage:/);
});

test('reads the log without keys: status, log and report', async () => {
  assert.equal((await run(['status'])).text, 'No shift has run here yet.');
  const early = await run(['report']);
  assert.equal(early.code, 1);
  appendEntry(join(runsDir, 'ledger.jsonl'), { type: 'shift.started', shiftId: 's', queued: 2, maxUsd: 5 });
  assert.match((await run(['status'])).text, /Working on the queue/);
  assert.match((await run(['log'])).text, /Shift started: 2 files, at most \$5/);
  assert.equal((await run(['report'])).code, 0);
  assert.match(readFileSync(join(runsDir, 'report.html'), 'utf8'), /<!doctype html>/i);
});

test('a night without settings ends with one line that never shows the token', async () => {
  const { code, text } = await run(['night'], { SONAR_TOKEN: 'secret-token' });
  assert.equal(code, 1);
  assert.match(text, /NIGHTJAR_TARGET_DIR is required/);
  assert.doesNotMatch(text, /secret-token|\n/);
});
