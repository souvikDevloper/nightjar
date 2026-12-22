import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { mkdir, rmdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { RunResult } from '../src/proof/run-command.ts';
import { runJest, runVitest } from '../src/proof/test-runners.ts';

describe('test-runners', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = join(tmpdir(), `test-runner-${Date.now()}`);
    await mkdir(tempDir, { recursive: true });
  });

  afterEach(async () => {
    await rmdir(tempDir, { recursive: true });
  });

  it('runJest calls jest binary directly', async () => {
    let capturedCommand = '';
    const mockRunner = async (cmd: string, args: string[], options: unknown): Promise<RunResult> => {
      capturedCommand = cmd;
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 100 };
    };

    await runJest(tempDir, 'test/example.test.ts', {}, mockRunner);
    assert.ok(capturedCommand.endsWith('node_modules/.bin/jest'));
  });

  it('runJest uses default timeout 120000', async () => {
    let capturedTimeout: number | undefined;
    const mockRunner = async (cmd: string, args: string[], options: { timeoutMs?: number }): Promise<RunResult> => {
      capturedTimeout = options.timeoutMs;
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 100 };
    };

    await runJest(tempDir, 'test/example.test.ts', {}, mockRunner);
    assert.strictEqual(capturedTimeout, 120000);
  });

  it('runJest respects custom timeout', async () => {
    let capturedTimeout: number | undefined;
    const mockRunner = async (cmd: string, args: string[], options: { timeoutMs?: number }): Promise<RunResult> => {
      capturedTimeout = options.timeoutMs;
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 100 };
    };

    await runJest(tempDir, 'test/example.test.ts', { timeoutMs: 30000 }, async (cmd: string, args: string[], options: unknown) => mockRunner(cmd, args, options as { timeoutMs: number }));
    assert.strictEqual(capturedTimeout, 30000);
  });

  it('runJest adds CI=1 to environment', async () => {
    let capturedEnv: NodeJS.ProcessEnv | undefined;
    const mockRunner = async (cmd: string, args: string[], options: { env: NodeJS.ProcessEnv }): Promise<RunResult> => {
      capturedEnv = options.env;
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 100 };
    };

    await runJest(tempDir, 'test/example.test.ts', {}, mockRunner as typeof import('../src/proof/run-command.ts').runCommand);
    assert.strictEqual(capturedEnv?.CI, '1');
  });

  it('runJest returns timed out loadError on timeout', async () => {
    const mockRunner = async (): Promise<RunResult> => ({
      exitCode: 137,
      stdout: '',
      stderr: '',
      timedOut: true,
      durationMs: 100
    });

    const result = await runJest(tempDir, 'test/example.test.ts', { timeoutMs: 60000 }, mockRunner);
    assert.strictEqual(result.run.loadError, 'timed out after 60 seconds');
  });

  it('runVitest calls vitest binary directly', async () => {
    let capturedCommand = '';
    const mockRunner = async (cmd: string, args: string[], options: unknown): Promise<RunResult> => {
      capturedCommand = cmd;
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 100 };
    };

    await runVitest(tempDir, 'test/example.test.ts', {}, mockRunner);
    assert.ok(capturedCommand.endsWith('node_modules/.bin/vitest'));
  });

  it('runVitest uses default timeout 120000', async () => {
    let capturedTimeout: number | undefined;
    const mockRunner = async (cmd: string, args: string[], options: { timeoutMs?: number }): Promise<RunResult> => {
      capturedTimeout = options.timeoutMs;
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 100 };
    };

    await runVitest(tempDir, 'test/example.test.ts', {}, mockRunner);
    assert.strictEqual(capturedTimeout, 120000);
  });

  it('runVitest respects custom timeout', async () => {
    let capturedTimeout: number | undefined;
    const mockRunner = async (cmd: string, args: string[], options: { timeoutMs?: number }): Promise<RunResult> => {
      capturedTimeout = options.timeoutMs;
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 100 };
    };

    await runVitest(tempDir, 'test/example.test.ts', { timeoutMs: 30000 }, mockRunner as typeof import('../src/proof/run-command.ts').runCommand);
    assert.strictEqual(capturedTimeout, 30000);
  });

  it('runVitest adds CI=1 to environment', async () => {
    let capturedEnv: NodeJS.ProcessEnv | undefined;
    const mockRunner = async (cmd: string, args: string[], options: { env: NodeJS.ProcessEnv }): Promise<RunResult> => {
      capturedEnv = options.env;
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 100 };
    };

    await runVitest(tempDir, 'test/example.test.ts', {}, mockRunner as typeof import('../src/proof/run-command.ts').runCommand);
    assert.strictEqual(capturedEnv?.CI, '1');
  });

  it('runVitest returns timed out loadError on timeout', async () => {
    const mockRunner = async (): Promise<RunResult> => ({
      exitCode: 137,
      stdout: '',
      stderr: '',
      timedOut: true,
      durationMs: 100
    });

    const result = await runVitest(tempDir, 'test/example.test.ts', { timeoutMs: 60000 }, mockRunner);
    assert.strictEqual(result.run.loadError, 'timed out after 60 seconds');
  });

  it('runJest returns loadError when report missing', async () => {
    const mockRunner = async (): Promise<RunResult> => ({
      exitCode: 1,
      stdout: '',
      stderr: 'Error: test file not found',
      timedOut: false,
      durationMs: 100
    });

    const result = await runJest(tempDir, 'test/missing.test.ts', {}, mockRunner);
    assert.strictEqual(result.run.tests.length, 0);
    assert.ok(result.run.loadError?.includes('Error: test file not found'));
    assert.strictEqual(result.timedOut, false);
  });

  it('runJest includes coverage when requested', async () => {
    let hasCoverageArg = false;
    const mockRunner = async (cmd: string, args: string[]): Promise<RunResult> => {
      hasCoverageArg = args.includes('--coverage');
      return { exitCode: 0, stdout: '', stderr: '', timedOut: false, durationMs: 100 };
    };

    await runJest(tempDir, 'test/example.test.ts', { coverage: true }, mockRunner);
    assert.ok(hasCoverageArg);
  });

  it('runVitest returns loadError when report missing', async () => {
    const mockRunner = async (): Promise<RunResult> => ({
      exitCode: 1,
      stdout: '',
      stderr: 'Error: test file failed',
      timedOut: false,
      durationMs: 100
    });

    const result = await runVitest(tempDir, 'test/missing.test.ts', {}, mockRunner);
    assert.strictEqual(result.run.tests.length, 0);
    assert.ok(result.run.loadError?.includes('Error: test file failed'));
  });

  it('runJest respects timeout from command runner', async () => {
    const mockRunner = async (): Promise<RunResult> => ({
      exitCode: 137,
      stdout: '',
      stderr: '',
      timedOut: true,
      durationMs: 100
    });

    const result = await runJest(tempDir, 'test/example.test.ts', {}, mockRunner);
    assert.strictEqual(result.timedOut, true);
  });

  for (const [name, run, expected] of [
    ['runVitest', runVitest, "all tests passed, but the run failed: TypeError: Cannot read properties of undefined (reading 'add')"],
    ['runJest', runJest, undefined],
  ] as const) {
    it(`${name} handles a bad exit code although every test passed`, async () => {
      const mockRunner = async (_: string, args: string[]): Promise<RunResult> => {
        const outputFile = args.find((arg) => arg.startsWith('--outputFile='))?.slice('--outputFile='.length) ?? '';
        const assertionResults = [{ fullName: 'a b', ancestorTitles: ['a'], title: 'b', status: 'passed', failureMessages: [] }];
        await writeFile(outputFile, JSON.stringify({ testResults: [{ name: 'a.test.ts', status: 'passed', message: '', assertionResults }] }));
        const stderr = "Unhandled Errors\n\u001b[31mTypeError: Cannot read properties of undefined (reading 'add')\u001b[39m\n    at x";
        return { exitCode: 1, stdout: '', stderr, timedOut: false, durationMs: 100 };
      };
      const result = await run(tempDir, 'a.test.ts', {}, mockRunner);
      assert.strictEqual(result.run.tests.length, 1);
      assert.strictEqual(result.run.loadError, expected);
    });
  }
});
