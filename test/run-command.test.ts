import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { mkdir, writeFile, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runCommand } from '../src/proof/run-command.ts';

describe('runCommand', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = join(tmpdir(), `runcommand-test-${Date.now()}`);
    await mkdir(tempDir, { recursive: true });
  });

  afterEach(async () => {
    await rmdir(tempDir, { recursive: true });
  });

  it('runs a successful command', async () => {
    const result = await runCommand('node', ['-e', 'console.log("hello")'], {});
    assert.strictEqual(result.exitCode, 0);
    assert.strictEqual(result.stdout.trim(), 'hello');
    assert.strictEqual(result.stderr, '');
    assert.strictEqual(result.timedOut, false);
  });

  it('captures stdout and stderr', async () => {
    const result = await runCommand('node', ['-e', 'console.log("out"); console.error("err")'], {});
    assert.strictEqual(result.stdout.trim(), 'out');
    assert.strictEqual(result.stderr.trim(), 'err');
  });

  it('returns non-zero exit code on failure', async () => {
    const result = await runCommand('node', ['-e', 'process.exit(42)'], {});
    assert.strictEqual(result.exitCode, 42);
  });

  it('respects cwd option', async () => {
    await writeFile(join(tempDir, 'test.js'), 'console.log("cwd")');
    const result = await runCommand('node', ['test.js'], { cwd: tempDir });
    assert.strictEqual(result.stdout.trim(), 'cwd');
  });

  it('respects env option', async () => {
    const result = await runCommand('node', ['-e', 'console.log(process.env.MY_VAR)'], {
      env: { ...process.env, MY_VAR: 'custom' }
    });
    assert.strictEqual(result.stdout.trim(), 'custom');
  });

  it('respects timeout option', async () => {
    const result = await runCommand('node', ['-e', 'setTimeout(() => {}, 10000)'], { timeoutMs: 100 });
    assert.strictEqual(result.timedOut, true);
    assert.strictEqual(result.exitCode, 137);
    assert.ok(result.durationMs < 1000);
  });

  it('rejects with clear error on missing command', async () => {
    await assert.rejects(
      runCommand('nonexistent-command-xyz', [], {}),
      /Command not found/,
      'rejects with clear error'
    );
  });

  it('clears timer when command cannot start', async () => {
    const start = Date.now();
    await assert.rejects(
      runCommand('nonexistent-command', [], { timeoutMs: 60000 }),
      /Command not found/
    );
    const elapsed = Date.now() - start;
    assert.ok(elapsed < 5000, 'Timer should be cleared immediately on error');
  });

  it('resolves on close event to capture all output', async () => {
    const result = await runCommand('node', ['-e', 'process.stdout.write("chunk1"); process.stdout.write("chunk2")'], {});
    assert.strictEqual(result.stdout, 'chunk1chunk2');
  });
});
