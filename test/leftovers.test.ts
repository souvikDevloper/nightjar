import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stopLeftovers } from '../src/crew/leftovers.ts';

test('stops what a killed shift left running, with its children, and nothing else', async () => {
  const start = (dir: string) => spawn('/bin/bash', ['-c', 'echo up; sleep 60 & wait', 'tirion', `@${dir}/prompt.txt`]);
  const ours = start('/runs/one/prompts');
  const other = start('/runs/one/prompts-of-another');
  try {
    await Promise.all([once(ours.stdout, 'data'), once(other.stdout, 'data')]);
    const ended = once(ours, 'exit');
    assert.ok(stopLeftovers('/runs/one/prompts') >= 1);
    const [, signal] = await ended;
    assert.equal(signal, 'SIGKILL');
    assert.equal(other.exitCode, null);
    assert.equal(stopLeftovers('/runs/one/prompts'), 0);
  } finally {
    stopLeftovers('/runs/one/prompts-of-another');
  }
});
