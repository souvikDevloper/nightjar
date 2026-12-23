import test, { describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createScanner, type ScannerOptions } from '../src/forge/scanner.ts';
import { RetryableError } from '../src/crew/types.ts';

describe('scanner', () => {
  let lastRunArgs: { command: string; args: string[]; options: unknown } | null = null;
  let runResult: { exitCode: number; stdout: string; stderr: string; timedOut: boolean; durationMs: number } | null = null;

  function fakeRun() {
    return async (command: string, args: string[], options: unknown) => {
      lastRunArgs = { command, args, options: options as Record<string, unknown> };
      return runResult ?? { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 1 };
    };
  }

  function makeOptions(): ScannerOptions {
    return {
      organization: 'org',
      projectKey: 'key',
      token: 'SECRET-TOKEN-123',
      scannerPath: '/path/to/scanner',
      timeoutMs: 60000,
      run: fakeRun()
    };
  }

  beforeEach(() => {
    lastRunArgs = null;
    runResult = null;
  });

  test('arguments hold no token', async () => {
    const scanner = createScanner(makeOptions());
    await scanner({ targetDir: '/tmp', pull: { number: 1, branch: 'b', base: 'main' } });

    assert.ok(!lastRunArgs?.args.some(a => a.includes('SECRET-TOKEN-123')));
    const opts = lastRunArgs?.options as { env?: Record<string, string> };
    assert.equal(opts.env?.SONAR_TOKEN, 'SECRET-TOKEN-123');
  });

  test('errors do not show token', async () => {
    runResult = { exitCode: 1, stdout: 'Error: SECRET-TOKEN-123 failed', stderr: '', timedOut: false, durationMs: 1 };
    const scanner = createScanner(makeOptions());

    await assert.rejects(
      scanner({ targetDir: '/tmp', pull: { number: 1, branch: 'b', base: 'main' } }),
      (err: Error) => {
        assert.ok(!err.message.includes('SECRET-TOKEN-123'));
        assert.ok(err.message.includes('<SONAR_TOKEN>'));
        return true;
      }
    );
  });

  test('timed out throws RetryableError', async () => {
    runResult = { exitCode: 1, stdout: '', stderr: '', timedOut: true, durationMs: 1 };
    const scanner = createScanner(makeOptions());

    await assert.rejects(
      scanner({ targetDir: '/tmp', pull: { number: 1, branch: 'b', base: 'main' } }),
      (err: Error) => {
        assert.ok(err instanceof RetryableError);
        assert.equal(err.message, 'Scanner timed out');
        return true;
      }
    );
  });

  test('connection error (500,503,502,504,ECONN) throws RetryableError', async () => {
    const errorCases = ['500 error', '503 unavailable', 'ECONNREFUSED', 'ETIMEDOUT', 'socket hang up'];

    for (const msg of errorCases) {
      runResult = { exitCode: 1, stdout: msg, stderr: '', timedOut: false, durationMs: 1 };
      const scanner = createScanner(makeOptions());

      await assert.rejects(
        scanner({ targetDir: '/tmp', pull: { number: 1, branch: 'b', base: 'main' } }),
        (err: Error) => {
          assert.ok(err instanceof RetryableError, `Expected RetryableError for: ${msg}`);
          return true;
        }
      );
    }
  });

  test('"1500 files" does NOT match connection error pattern', async () => {
    runResult = { exitCode: 1, stdout: '1500 files scanned', stderr: '', timedOut: false, durationMs: 1 };
    const scanner = createScanner(makeOptions());

    await assert.rejects(
      scanner({ targetDir: '/tmp', pull: { number: 1, branch: 'b', base: 'main' } }),
      (err: Error) => {
        assert.ok(!(err instanceof RetryableError), '1500 should not match connection pattern');
        assert.ok(err instanceof Error);
        return true;
      }
    );
  });

  test('token sanitized before anything else', async () => {
    runResult = { exitCode: 1, stdout: 'Bad SECRET-TOKEN-123 in 500 error', stderr: '', timedOut: false, durationMs: 1 };
    const scanner = createScanner(makeOptions());

    await assert.rejects(
      scanner({ targetDir: '/tmp', pull: { number: 1, branch: 'b', base: 'main' } }),
      (err: Error) => {
        assert.ok(!err.message.includes('SECRET-TOKEN-123'));
        assert.ok(err instanceof RetryableError, 'a 500 answer is a temporary fault');
        return true;
      }
    );
  });

  test('a refusal because SonarQube scans by itself is no error', async () => {
    const stdout = 'ERROR You are running CI analysis while Automatic Analysis is enabled.';
    runResult = { exitCode: 3, stdout, stderr: '', timedOut: false, durationMs: 1 };
    await assert.doesNotReject(async () => {
      await createScanner(makeOptions())({ targetDir: '/tmp', pull: { number: 1, branch: 'b', base: 'main' } });
    });
  });
});
