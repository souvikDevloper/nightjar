import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRewrites } from '../src/proof/rewrites.ts';

const before = [
  "import { get } from '../get';",
  "test('a', () => {",
  '  const spy: jest.SpyInstance = jest.spyOn(console, "log");',
  '  expect(get(1)).toBe(1);',
  '  expect(get(1)).toBe(1);',
  '});',
].join('\n');

test('plain renames, imports and indentation are not rewrites', () => {
  const after = `import { expect, test, vi, type MockInstance } from 'vitest';\n${before
    .replace('jest.SpyInstance', 'MockInstance')
    .replace('jest.spyOn', 'vi.spyOn')
    .replace('  const', '    const')}`;
  assert.deepEqual(findRewrites(before, after), []);
});

test('finds lines that change what the test does', () => {
  const after = before.replace('  expect(get(1)).toBe(1);\n', '  await act(run);\n').replace(/$/, '\n  expect(get(1)).toBe(1);\n  expect(get(1)).toBe(1);');
  assert.deepEqual(findRewrites(before, after), [
    'await act(run);',
    'expect(get(1)).toBe(1);',
  ]);
});
