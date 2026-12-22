import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.ts';
import { createLint, listQueue, parseTree, requireSettings, startShift } from '../src/crew/connect.ts';

const env = { NIGHTJAR_TARGET_DIR: '/nowhere', NIGHTJAR_TARGET_REPO: 'me/fork', NIGHTJAR_MAX_USD: '5' };

test('queues the test files still on Jest, smallest first', () => {
  const sizes = parseTree([
    '100644 blob aaaa     300\tsrc/__tests__/b.test.tsx',
    '100644 blob bbbb     300\tsrc/__tests__/a.test.ts',
    '100644 blob cccc      20\tsrc/__tests__/with space.test.ts',
    '100644 blob dddd      10\tsrc/__tests__/done.test.ts',
    '100644 blob eeee       5\tsrc/a.ts',
    '160000 commit ffff       -\tsrc/module',
    '',
  ].join('\0'));
  assert.deepEqual(listQueue({ sizes, migrated: ['src/__tests__/done.test.ts'] }), [
    'src/__tests__/with space.test.ts', 'src/__tests__/a.test.ts', 'src/__tests__/b.test.tsx',
  ]);
});

test('lint runs eslint, then prettier, and reports the first that complains', async () => {
  const ran: string[] = [];
  const lintWith = (failing: string) => createLint('/repo', async (command, args) => {
    const failed = command.endsWith(failing);
    ran.push([command.split('/').at(-1), ...args].join(' '));
    return { exitCode: failed ? 1 : 0, stdout: failed ? 'x'.repeat(3000) : '', stderr: '', timedOut: false, durationMs: 1 };
  })('a.test.ts');
  assert.equal((await lintWith('nothing')).ok, true);
  assert.deepEqual(ran, ['eslint a.test.ts', 'prettier --check a.test.ts']);
  const refused = await lintWith('prettier');
  assert.equal(refused.ok, false);
  assert.ok(refused.detail.startsWith('prettier: x') && refused.detail.length < 1600);
});

test('names every missing setting at once', () => {
  assert.throws(() => requireSettings(loadConfig({ ...env, SONAR_ORG: 'o' })), {
    message: 'Please set NIGHTJAR_TIRION_MODEL, NIGHTJAR_AGENT_MODEL, SONAR_TOKEN, SONAR_PROJECT_KEY',
  });
});

test('gives the lock back when a shift cannot start', async () => {
  const runsDir = mkdtempSync(join(tmpdir(), 'nightjar-connect-'));
  try {
    const config = loadConfig({
      ...env, NIGHTJAR_RUNS_DIR: runsDir, NIGHTJAR_TARGET_DIR: runsDir, NIGHTJAR_TIRION_MODEL: 'm', NIGHTJAR_AGENT_MODEL: 'm',
      SONAR_TOKEN: 't', SONAR_ORG: 'o', SONAR_PROJECT_KEY: 'k',
    });
    await assert.rejects(startShift(config, { signal: new AbortController().signal }));
    assert.ok(!readdirSync(runsDir).includes('shift.lock'));
  } finally {
    rmSync(runsDir, { recursive: true, force: true });
  }
});
