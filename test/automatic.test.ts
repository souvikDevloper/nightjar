import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askAgainWhenSilent } from '../src/forge/automatic.ts';
import type { GateResult } from '../src/forge/sonar.ts';

const question = { pullRequest: 7, commit: 'c', file: 'a.test.ts', timeoutMs: 600_000 };

function setUp(answers: GateResult['status'][]) {
  const log: string[] = [];
  const ask = askAgainWhenSilent(
    async ({ timeoutMs }) => {
      log.push(`wait ${timeoutMs}`);
      return { status: answers.shift() ?? 'timed-out', conditions: [], issues: [], url: '' };
    },
    async (number) => {
      log.push(`reopen ${number}`);
    },
  );
  return { ask, log };
}

test('a quick verdict is taken as it is, also a refusal', async () => {
  const { ask, log } = setUp(['failed']);
  assert.equal((await ask(question)).status, 'failed');
  assert.deepEqual(log, ['wait 90000']);
});

test('silence is answered by reopening and looking again', async () => {
  const { ask, log } = setUp(['timed-out', 'passed']);
  assert.equal((await ask(question)).status, 'passed');
  assert.deepEqual(log, ['wait 90000', 'reopen 7', 'wait 200000']);
});

test('gives up after three reopenings, so that the night can go on', async () => {
  const { ask, log } = setUp([]);
  assert.equal((await ask(question)).status, 'timed-out');
  assert.equal(log.filter((line) => line === 'reopen 7').length, 3);
});
