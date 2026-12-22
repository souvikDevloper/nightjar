import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runMutants, recoverFromJournal } from '../src/proof/same-bugs.ts';
import type { Mutant, TestRun } from '../src/proof/types.ts';

describe('runMutants', () => {
  const tempDir = join(tmpdir(), `mutants-test-${Date.now()}`);
  const sourceFile = join(tempDir, 'test.ts');
  const journalPath = join(tempDir, 'journal.json');

  beforeEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
    mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('applies and restores mutants', async () => {
    const original = 'function add(a: number, b: number) {\n  return a + b;\n}\n';
    writeFileSync(sourceFile, original, 'utf8');

    const mutants: Mutant[] = [{
      id: 'test.ts:2:48:plus-to-minus',
      file: 'test.ts',
      line: 2,
      start: 48,
      end: 49,
      before: '+',
      after: '-'
    }];

    const seen: string[] = [];

    const runTest = async (): Promise<{ run: TestRun; timedOut: boolean }> => {
      seen.push(readFileSync(sourceFile, 'utf8'));
      return {
        run: { tests: [{ name: 'test', status: 'passed' }], loadError: undefined },
        timedOut: false
      };
    };

    const results = await runMutants({
      targetDir: tempDir,
      mutants,
      journalPath,
      runTest
    });

    assert.strictEqual(results.length, 1);
    assert.strictEqual(results[0].caught, false);
    assert.deepStrictEqual(seen, [original.replace('+', '-')]);

    const restored = readFileSync(sourceFile, 'utf8');
    assert.strictEqual(restored, original);
    assert.ok(!existsSync(journalPath));
  });

  it('refuses mutant with wrong before text', async () => {
    writeFileSync(sourceFile, 'const x = 1;\n', 'utf8');

    const mutants: Mutant[] = [{
      id: 'test.ts:1:8:wrong',
      file: 'test.ts',
      line: 1,
      start: 8,
      end: 9,
      before: 'wrong',
      after: 'right'
    }];

    try {
      await runMutants({
        targetDir: tempDir,
        mutants,
        journalPath,
        runTest: async () => ({ run: { tests: [] }, timedOut: false })
      });
      assert.fail('Should have thrown');
    } catch (error) {
      assert.ok(error instanceof Error);
      assert.ok(error.message.includes('expected'));
    }
  });

  it('detects timeout', async () => {
    writeFileSync(sourceFile, 'const x = true;\n', 'utf8');

    const mutants: Mutant[] = [{
      id: 'test.ts:1:10:bool-flip',
      file: 'test.ts',
      line: 1,
      start: 10,
      end: 14,
      before: 'true',
      after: 'false'
    }];

    const results = await runMutants({
      targetDir: tempDir,
      mutants,
      journalPath,
      runTest: async () => ({
        run: { tests: [] },
        timedOut: true
      })
    });

    assert.strictEqual(results[0].reason, 'timed-out');
    assert.strictEqual(results[0].caught, true);
  });

  it('detects load failure', async () => {
    writeFileSync(sourceFile, 'const x = 1;\n', 'utf8');

    const mutants: Mutant[] = [{
      id: 'test.ts:1:10:load-fail',
      file: 'test.ts',
      line: 1,
      start: 10,
      end: 11,
      before: '1',
      after: '2'
    }];

    const results = await runMutants({
      targetDir: tempDir,
      mutants,
      journalPath,
      runTest: async () => ({
        run: { tests: [], loadError: 'Failed to load' },
        timedOut: false
      })
    });

    assert.strictEqual(results[0].reason, 'load-failed');
    assert.strictEqual(results[0].caught, true);
  });

  it('detects test failure', async () => {
    writeFileSync(sourceFile, 'const x = 1;\n', 'utf8');

    const mutants: Mutant[] = [{
      id: 'test.ts:1:10:test-fail',
      file: 'test.ts',
      line: 1,
      start: 10,
      end: 11,
      before: '1',
      after: '2'
    }];

    const results = await runMutants({
      targetDir: tempDir,
      mutants,
      journalPath,
      runTest: async () => ({
        run: { tests: [{ name: 'test', status: 'failed' }], loadError: undefined },
        timedOut: false
      })
    });

    assert.strictEqual(results[0].reason, 'test-failed');
    assert.strictEqual(results[0].caught, true);
  });
});

describe('recoverFromJournal', () => {
  const tempDir = join(tmpdir(), `mutants-test-${Date.now()}`);
  const sourceFile = join(tempDir, 'test.ts');
  const journalPath = join(tempDir, 'journal.json');

  beforeEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
    mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('restores file', () => {
    const original = 'original content\n';
    const modified = 'modified content\n';
    writeFileSync(sourceFile, modified, 'utf8');
    writeFileSync(journalPath, JSON.stringify({ file: 'test.ts', original }), 'utf8');

    recoverFromJournal(tempDir, journalPath);

    const restored = readFileSync(sourceFile, 'utf8');
    assert.strictEqual(restored, original);
    assert.ok(!existsSync(journalPath));
  });

  it('does nothing when no journal', () => {
    recoverFromJournal(tempDir, journalPath);
    assert.ok(!existsSync(journalPath));
  });

  it('rejects invalid journal format', () => {
    writeFileSync(journalPath, JSON.stringify({ wrong: 'format' }), 'utf8');
    assert.throws(() => recoverFromJournal(tempDir, journalPath), /Invalid journal format/);
  });
});
