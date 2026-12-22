import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  buildPrompt,
  TirionWorker,
  TirionError,
  TirionRetryableError,
} from '../src/crew/tirion.ts';

describe('buildPrompt', () => {
  const file = 'src/__tests__/utils.test.ts';

  it('gives the file, the rules, the brief and one command with every check', () => {
    const prompt = buildPrompt({ file, brief: 'uses fake timers', repairNote: null });
    assert.ok(prompt.startsWith(`Move the test file ${file} from Jest to Vitest.`));
    assert.match(prompt, /Never skip, loosen or delete a test/);
    assert.match(prompt, /uses fake timers/);
    assert.match(prompt, /add\.mjs \S+ && npx eslint --fix \S+ && npx prettier --write \S+ \S+ && npx vitest run /);
    assert.doesNotMatch(prompt, /a check refused it/);
  });

  it('asks for nothing but the repair when a check refused the last attempt', () => {
    const prompt = buildPrompt({ file, brief: 'b', repairNote: 'line 4 lost an assertion' });
    assert.match(prompt, /Change only what this note calls for:\nline 4 lost an assertion/);
  });
});

describe('TirionWorker', () => {
  it('constructor sets fields correctly', () => {
    const worker = new TirionWorker({
      command: '/usr/bin/node',
      provider: 'bedrock',
      model: 'anthropic.claude-3-5-sonnet-20241022-v2:0',
      price: { input: 3, output: 15 },
      timeoutSeconds: 60,
      workDir: '/tmp',
    });
    assert.ok(worker);
  });

  it('accepts optional run function', () => {
    const worker = new TirionWorker({
      command: '/usr/bin/node',
      provider: 'bedrock',
      model: 'anthropic.claude-3-5-sonnet-20241022-v2:0',
      price: { input: 3, output: 15 },
      timeoutSeconds: 60,
      workDir: '/tmp',
      run: async () => ({
        status: 'succeeded',
        exitCode: 0,
        stdout: JSON.stringify({ session_id: 'abc' }),
        stderr: '',
        timedOut: false,
      }),
    });
    assert.ok(worker);
  });
});

describe('TirionError', () => {
  it('carries usd as a property', () => {
    const err = new TirionError('test', 1.23);
    assert.strictEqual(err.usd, 1.23);
    assert.strictEqual(err.name, 'TirionError');
  });
});

describe('TirionRetryableError', () => {
  it('carries usd as a property', () => {
    const err = new TirionRetryableError('test', 2.34);
    assert.strictEqual(err.usd, 2.34);
    assert.strictEqual(err.name, 'TirionRetryableError');
  });

  it('is instance of base RetryableError', async () => {
    const { RetryableError } = await import('../src/crew/types.ts');
    const err = new TirionRetryableError('test', 2.34);
    assert.ok(err instanceof RetryableError);
  });
});

describe('TirionWorker.migrate error handling', () => {
  it('throws TirionRetryableError for exitCode 75', async () => {
    const worker = new TirionWorker({
      command: '/usr/bin/node',
      provider: 'bedrock',
      model: 'test',
      price: { input: 3, output: 15 },
      timeoutSeconds: 60,
      workDir: '/tmp',
      run: async () => ({
        status: 'failed',
        exitCode: 75,
        stdout: JSON.stringify({ session_id: 'abc' }),
        stderr: 'error',
        timedOut: false,
      }),
    });
    await assert.rejects(
      worker.migrate({ targetDir: '/tmp', file: 'test.ts', brief: 'b', repairNote: null }),
      (err) => err instanceof TirionRetryableError,
    );
  });

  it('throws TirionRetryableError for exitCode 143', async () => {
    const worker = new TirionWorker({
      command: '/usr/bin/node',
      provider: 'bedrock',
      model: 'test',
      price: { input: 3, output: 15 },
      timeoutSeconds: 60,
      workDir: '/tmp',
      run: async () => ({
        status: 'failed',
        exitCode: 143,
        stdout: JSON.stringify({ session_id: 'abc' }),
        stderr: 'error',
        timedOut: false,
      }),
    });
    await assert.rejects(
      worker.migrate({ targetDir: '/tmp', file: 'test.ts', brief: 'b', repairNote: null }),
      (err) => err instanceof TirionRetryableError,
    );
  });

  it('throws TirionRetryableError for status timed_out', async () => {
    const worker = new TirionWorker({
      command: '/usr/bin/node',
      provider: 'bedrock',
      model: 'test',
      price: { input: 3, output: 15 },
      timeoutSeconds: 60,
      workDir: '/tmp',
      run: async () => ({
        status: 'timed_out',
        exitCode: 1,
        stdout: JSON.stringify({ session_id: 'abc' }),
        stderr: 'error',
        timedOut: true,
      }),
    });
    await assert.rejects(
      worker.migrate({ targetDir: '/tmp', file: 'test.ts', brief: 'b', repairNote: null }),
      (err) => err instanceof TirionRetryableError,
    );
  });

  it('throws TirionRetryableError for throttling error text', async () => {
    const worker = new TirionWorker({
      command: '/usr/bin/node',
      provider: 'bedrock',
      model: 'test',
      price: { input: 3, output: 15 },
      timeoutSeconds: 60,
      workDir: '/tmp',
      run: async () => ({
        status: 'failed',
        exitCode: 1,
        stdout: JSON.stringify({ session_id: 'abc', final_text: 'throttling error' }),
        stderr: '',
        timedOut: false,
      }),
    });
    await assert.rejects(
      worker.migrate({ targetDir: '/tmp', file: 'test.ts', brief: 'b', repairNote: null }),
      (err) => err instanceof TirionRetryableError,
    );
  });

  it('throws TirionError for other failures', async () => {
    const worker = new TirionWorker({
      command: '/usr/bin/node',
      provider: 'bedrock',
      model: 'test',
      price: { input: 3, output: 15 },
      timeoutSeconds: 60,
      workDir: '/tmp',
      run: async () => ({
        status: 'failed',
        exitCode: 1,
        stdout: JSON.stringify({ session_id: 'abc', final_text: 'some error' }),
        stderr: '',
        timedOut: false,
      }),
    });
    await assert.rejects(
      worker.migrate({ targetDir: '/tmp', file: 'test.ts', brief: 'b', repairNote: null }),
      (err) => err instanceof TirionError,
    );
  });

  it('throws TirionError for non-JSON stdout without hiding real error', async () => {
    const worker = new TirionWorker({
      command: '/usr/bin/node',
      provider: 'bedrock',
      model: 'test',
      price: { input: 3, output: 15 },
      timeoutSeconds: 60,
      workDir: '/tmp',
      run: async () => ({
        status: 'failed',
        exitCode: 1,
        stdout: 'Non-JSON stdout',
        stderr: 'real error text',
        timedOut: false,
      }),
    });
    await assert.rejects(
      worker.migrate({ targetDir: '/tmp', file: 'test.ts', brief: 'b', repairNote: null }),
      (err) => {
        assert.ok(err instanceof TirionError);
        assert.ok((err as Error).message.includes('real error text'));
        return true;
      },
    );
  });
});
