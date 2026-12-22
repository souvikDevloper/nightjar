import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { mkdirSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeFileAtomic } from '../src/atomic.ts';

describe('writeFileAtomic', () => {
  const testDir = join(import.meta.dirname, '.test-atomic');

  beforeEach(() => {
    rmSync(testDir, { recursive: true, force: true });
    mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('writes a file atomically', () => {
    const filePath = join(testDir, 'test.txt');
    writeFileAtomic(filePath, 'hello world');

    assert.strictEqual(existsSync(filePath), true);
    assert.strictEqual(readFileSync(filePath, 'utf8'), 'hello world');
  });

  it('creates parent directories if they do not exist', () => {
    const filePath = join(testDir, 'subdir', 'nested', 'test.txt');
    writeFileAtomic(filePath, 'nested content');

    assert.strictEqual(existsSync(filePath), true);
    assert.strictEqual(readFileSync(filePath, 'utf8'), 'nested content');
  });

  it('overwrites existing file', () => {
    const filePath = join(testDir, 'existing.txt');
    writeFileAtomic(filePath, 'original');
    writeFileAtomic(filePath, 'updated');

    assert.strictEqual(readFileSync(filePath, 'utf8'), 'updated');
  });

  it('throws on invalid path', () => {
    assert.throws(() => {
      writeFileAtomic('/nonexistent-root-directory/file.txt', 'content');
    });
  });
});
