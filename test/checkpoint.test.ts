import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { mkdirSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CheckpointStore } from '../src/checkpoint.ts';

describe('CheckpointStore', () => {
  const testDir = join(import.meta.dirname, '.test-checkpoint');
  let store: CheckpointStore;

  beforeEach(() => {
    rmSync(testDir, { recursive: true, force: true });
    mkdirSync(testDir, { recursive: true });
    store = new CheckpointStore(testDir);
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  describe('save', () => {
    it('saves a value to a file', () => {
      store.save('test-key', { value: 42 });

      const files = readdirSync(testDir);
      assert.ok(files.some(f => f.endsWith('.json')));
    });

    it('creates base directory if it does not exist', () => {
      rmSync(testDir, { recursive: true, force: true });
      const newStore = new CheckpointStore(testDir);

      newStore.save('key', { data: 'value' });

      assert.strictEqual(existsSync(testDir), true);
    });

    it('overwrites existing value', () => {
      store.save('key', { value: 'first' });
      store.save('key', { value: 'second' });

      const result = store.load<{ value: string }>('key');
      assert.deepStrictEqual(result, { value: 'second' });
    });
  });

  describe('load', () => {
    it('loads a saved value', () => {
      const data = { name: 'test', count: 5, nested: { deep: true } };
      store.save('complex', data);

      const result = store.load<typeof data>('complex');
      assert.deepStrictEqual(result, data);
    });

    it('returns null for nonexistent key', () => {
      const result = store.load('nonexistent');
      assert.strictEqual(result, null);
    });
  });

  describe('remove', () => {
    it('removes a saved value', () => {
      store.save('to-remove', { value: 1 });
      assert.notStrictEqual(store.load('to-remove'), null);

      store.remove('to-remove');

      assert.strictEqual(store.load('to-remove'), null);
    });

    it('silently ignores nonexistent key', () => {
      assert.doesNotThrow(() => {
        store.remove('nonexistent');
      });
    });
  });

  describe('key sanitization', () => {
    it('handles special characters in keys', () => {
      store.save('key-with-special.chars_123', { value: 1 });
      const result = store.load('key-with-special.chars_123');
      assert.deepStrictEqual(result, { value: 1 });
    });
  });

  describe('collision prevention', () => {
    it('different keys produce different files', () => {
      store.save('a b', { value: 1 });
      store.save('a_b', { value: 2 });

      const files = readdirSync(testDir);
      assert.strictEqual(files.length, 2);

      const result1 = store.load('a b');
      const result2 = store.load('a_b');
      assert.deepStrictEqual(result1, { value: 1 });
      assert.deepStrictEqual(result2, { value: 2 });
    });

    it('rejects empty key', () => {
      assert.throws(() => {
        store.save('', { value: 0 });
      }, /Checkpoint key must not be empty/);
    });

    it('accepts slashes in keys', () => {
      store.save('a/b/c', { path: 'test' });

      const result = store.load('a/b/c');
      assert.deepStrictEqual(result, { path: 'test' });
    });

    it('accepts dots and special chars in keys', () => {
      store.save('../../etc/passwd', { hack: true });
      store.save('key with spaces', { spaces: true });
      store.save('key\nwith\nnewlines', { newlines: true });

      const result1 = store.load('../../etc/passwd');
      const result2 = store.load('key with spaces');
      const result3 = store.load('key\nwith\nnewlines');

      assert.deepStrictEqual(result1, { hack: true });
      assert.deepStrictEqual(result2, { spaces: true });
      assert.deepStrictEqual(result3, { newlines: true });
    });

    it('uses hash-based filenames', () => {
      store.save('test key', { value: 1 });

      const files = readdirSync(testDir);
      // Should have a readable slug plus hash
      assert.ok(files.some(f => f.endsWith('.json') && f.includes('-')));
    });
  });
});
