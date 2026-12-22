import { describe, it } from 'node:test';
import assert from 'node:assert';
import { compareCaught } from '../src/proof/same-bugs.ts';
import type { Mutant, MutantResult } from '../src/proof/types.ts';

describe('compareCaught', () => {
  it('passes when Vitest catches all Jest caught', () => {
    const mutant: Mutant = {
      id: 'test.ts:1:10:eq-to-neq',
      file: 'test.ts',
      line: 1,
      start: 10,
      end: 13,
      before: '===',
      after: '!=='
    };

    const jest: MutantResult[] = [{ mutant, caught: true, reason: 'test-failed' }];
    const vitest: MutantResult[] = [{ mutant, caught: true, reason: 'test-failed' }];

    const result = compareCaught(jest, vitest);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.name, 'same-bugs');
  });

  it('fails when Vitest misses Jest caught', () => {
    const mutant: Mutant = {
      id: 'test.ts:1:10:eq-to-neq',
      file: 'test.ts',
      line: 1,
      start: 10,
      end: 13,
      before: '===',
      after: '!=='
    };

    const jest: MutantResult[] = [{ mutant, caught: true, reason: 'test-failed' }];
    const vitest: MutantResult[] = [{ mutant, caught: false, reason: 'missed' }];

    const result = compareCaught(jest, vitest);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('test.ts:1'));
    assert.ok(result.detail.includes("'===' -> '!=='"));
  });

  it('reports when no mutants caught', () => {
    const mutant: Mutant = {
      id: 'test.ts:1:10:eq-to-neq',
      file: 'test.ts',
      line: 1,
      start: 10,
      end: 13,
      before: '===',
      after: '!=='
    };

    const jest: MutantResult[] = [{ mutant, caught: false, reason: 'missed' }];
    const vitest: MutantResult[] = [{ mutant, caught: false, reason: 'missed' }];

    const result = compareCaught(jest, vitest);
    assert.strictEqual(result.ok, true);
    assert.ok(result.detail.includes('caught 0'));
  });

  it('reports counts', () => {
    const mutant1: Mutant = {
      id: 'test.ts:1:10:eq-to-neq',
      file: 'test.ts',
      line: 1,
      start: 10,
      end: 13,
      before: '===',
      after: '!=='
    };

    const mutant2: Mutant = {
      id: 'test.ts:2:10:lt-to-gte',
      file: 'test.ts',
      line: 2,
      start: 10,
      end: 11,
      before: '<',
      after: '>='
    };

    const jest: MutantResult[] = [
      { mutant: mutant1, caught: true, reason: 'test-failed' },
      { mutant: mutant2, caught: true, reason: 'test-failed' }
    ];

    const vitest: MutantResult[] = [
      { mutant: mutant1, caught: true, reason: 'test-failed' },
      { mutant: mutant2, caught: false, reason: 'missed' }
    ];

    const result = compareCaught(jest, vitest);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('Jest caught 2 of 2'));
  });

  it('fails when Vitest has no result for a bug Jest caught', () => {
    const mutant: Mutant = { id: 'a.ts:1:1:x', file: 'a.ts', line: 1, start: 1, end: 2, before: '<', after: '>=' };
    const result = compareCaught([{ mutant, caught: true, reason: 'test-failed' }], []);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes("a.ts:1 '<' -> '>='"));
  });
});
