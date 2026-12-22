import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recipesFor } from '../src/crew/recipes.ts';

test('a plain test needs no recipe', () => {
  assert.equal(recipesFor("test('a', () => { expect(1).toBe(1); });"), '');
});

test('gives each file only the recipes it needs', () => {
  const mock = recipesFor("jest.mock('../../logic/generateId', () => () => String(i++));");
  assert.match(mock, /must return an object/);
  assert.doesNotMatch(mock, /importActual|snapshot|Fake timers/);
  assert.match(recipesFor("const original = jest.requireActual('./a');"), /await vi\.importActual/);
  assert.match(recipesFor('let spy: jest.SpyInstance;'), /MockInstance/);
  assert.match(recipesFor('expect(a).toMatchSnapshot();'), /-u after the vitest command/);
  assert.match(recipesFor('jest.useFakeTimers();'), /do not rewrite the waiting/);
});
