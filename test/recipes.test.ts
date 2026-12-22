import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recipesFor, vitestImport } from '../src/crew/recipes.ts';

const FILE = 'a.test.ts';

test('works out the import from what the file uses', () => {
  assert.equal(vitestImport("describe('a', () => { it.each([1])('b', () => { expect(1).toBe(1); }); });"), "import { describe, expect, it } from 'vitest';");
  assert.equal(vitestImport("let m: jest.Mock;\nlet s: jest.SpyInstance;\nbeforeEach(() => jest.useFakeTimers());\ntest('a', () => {});"),
    "import { beforeEach, test, type Mock, type MockInstance, vi } from 'vitest';");
});

test('is not fooled by field names, texts and other objects', () => {
  const source = "test('a', () => { register('it.0.value'); watch(`describe.${i}`); form.expect(1); const it2 = { test: 1 }; });";
  assert.equal(vitestImport(source), "import { test } from 'vitest';");
});

test('gives each file only the recipes it needs', () => {
  assert.equal(recipesFor("test('a', () => {});", FILE).split('\n').length, 1);
  const mock = recipesFor("jest.mock('../../logic/generateId', () => () => String(i++));", FILE);
  assert.match(mock, /must return an object/);
  assert.doesNotMatch(mock, /importActual|hoisted|snapshot|Fake timers/);
  assert.match(recipesFor("const original = jest.requireActual('./a');", FILE), /await vi\.importActual/);
  assert.match(recipesFor('expect(a).toMatchSnapshot();', FILE), /-u after the vitest command/);
  assert.match(recipesFor('jest.useFakeTimers();', FILE), /do not rewrite the waiting/);
});

test('the rename command does what it says', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nightjar-recipes-'));
  try {
    const path = join(dir, FILE);
    const source = `const a = jest.fn() as jest.Mock;
let b: jest.SpyInstance;
let c: jest.MockedFunction<typeof d>;
jest.mock('../../logic/generateId', () => () => String(i++));
jest.mock('./b', () => ({ e: () => 1 }));
const f = jest
  .fn();
`;
    writeFileSync(path, source);
    const command = /step 3: (sed .*) &&/.exec(recipesFor(source, path))?.[1];
    assert.ok(command);
    execFileSync('/bin/bash', ['-c', command]);
    assert.equal(readFileSync(path, 'utf8'), `const a = vi.fn() as Mock;
let b: MockInstance;
let c: MockedFunction<typeof d>;
vi.mock('../../logic/generateId', () => ({ default: () => String(i++) }));
vi.mock('./b', () => ({ e: () => 1 }));
const f = vi
  .fn();
`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
