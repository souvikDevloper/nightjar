import { describe, it } from 'node:test';
import assert from 'node:assert';
import { checkScope } from '../src/proof/scope.ts';

describe('checkScope', () => {
  it('allows test file modification', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'before',
      afterText: 'after',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.name, 'only-this-file');
  });

  it('allows snapshot modification', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: [
        'test/example.test.ts',
        'test/__snapshots__/example.test.ts.snap'
      ],
      beforeText: 'before',
      afterText: 'after',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, true);
  });

  it('allows migrated.json modification', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts', 'scripts/vitest/migrated.json'],
      beforeText: 'before',
      afterText: 'after',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, true);
  });

  it('disallows other files', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts', 'src/other.ts'],
      beforeText: 'before',
      afterText: 'after',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('Disallowed files changed'));
  });

  it('fails when .skip increases', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'test("a", () => {});',
      afterText: 'test.skip("a", () => {});',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('.skip'));
  });

  it('fails when .only increases', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'test("a", () => {});',
      afterText: 'test.only("a", () => {});',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('.only'));
  });

  it('fails when xit increases', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'test("a", () => {});',
      afterText: 'xit("a", () => {});',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('xit'));
  });

  it('fails when eslint-disable increases', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'const a = 1;',
      afterText: '/* eslint-disable */ const a = 1;',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('eslint-disable'));
  });

  it('fails when @ts-ignore increases', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'const a = 1;',
      afterText: '// @ts-ignore\nconst a = 1;',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('@ts-ignore'));
  });

  it('passes when suppressions do not increase', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'test.skip("a", {});',
      afterText: 'test.skip("a", {});',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, true);
  });

  it('fails on invalid migratedBefore JSON', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'before',
      afterText: 'after',
      migratedBefore: 'not json',
      migratedAfter: '[]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('Invalid migratedBefore JSON'));
  });

  it('fails when migratedAfter is not an array of strings', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'before',
      afterText: 'after',
      migratedBefore: '[]',
      migratedAfter: '[1, 2, 3]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('Expected array of strings'));
  });

  it('fails when migrated.json has duplicates', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'before',
      afterText: 'after',
      migratedBefore: '["a", "a"]',
      migratedAfter: '["a", "test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('duplicates'));
  });

  it('fails when migrated.json removes a file', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'before',
      afterText: 'after',
      migratedBefore: '["a"]',
      migratedAfter: '[]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('must not remove files'));
  });

  it('fails when .each increases skip', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'test.each([])("a", {});',
      afterText: 'test.skip.each([])("a", {});',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('.skip'));
  });

  it('fails when options skip increases', () => {
    const result = checkScope({
      testFile: 'test/example.test.ts',
      changedFiles: ['test/example.test.ts'],
      beforeText: 'test("a", {});',
      afterText: 'test("a", {skip: true}, {});',
      migratedBefore: '[]',
      migratedAfter: '["test/example.test.ts"]'
    });
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('.skip'));
  });
});
