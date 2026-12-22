import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pickMutants } from '../src/proof/mutants.ts';


describe('pickMutants', () => {
  const tempDir = join(tmpdir(), `mutants-test-${Date.now()}`);

  beforeEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
    mkdirSync(tempDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('selects mutants on covered lines', () => {
    const files = [{
      file: 'test.ts',
      text: 'function add(a: number, b: number) {\n  return a + b;\n}\n',
      coveredLines: new Set([2])
    }];

    const mutants = pickMutants({ files, seed: 'test-seed', max: 10 });
    assert.ok(Array.isArray(mutants));
    assert.ok(mutants.length === 0 || mutants.every(m => files[0].coveredLines.has(m.line)));
  });

  it('never selects overlapping mutants', () => {
    const files = [{
      file: 'test.ts',
      text: 'function check(a: number, b: number) {\n  if (a === b && a > 0) {\n    return true;\n  }\n  return false;\n}\n',
      coveredLines: new Set([2, 3, 5])
    }];

    const mutants = pickMutants({ files, seed: 'overlap-test', max: 100 });

    for (let i = 0; i < mutants.length; i++) {
      for (let j = i + 1; j < mutants.length; j++) {
        const a = mutants[i];
        const b = mutants[j];
        if (a.file === b.file) {
          assert.ok(
            a.end <= b.start || b.end <= a.start,
            `Mutants ${a.id} and ${b.id} overlap`
          );
        }
      }
    }
  });

  it('respects max limit', () => {
    const files = [{
      file: 'test.ts',
      text: 'function f1() { if (a === b && c) return true; else return false; }\n' +
            'function f2() { if (x !== y || z) return true; else return false; }\n' +
            'function f3() { if (p < q) return true; return false; }\n',
      coveredLines: new Set([1, 2, 3])
    }];

    const mutants = pickMutants({ files, seed: 'max-test', max: 5 });
    assert.ok(mutants.length <= 5);
  });

  it('chooses the same bugs for the same seed and others for another seed', () => {
    const lines = Array.from({ length: 20 }, (_, i) => `const f${i} = (a: number) => a === ${i};`);
    const files = [{ file: 'test.ts', text: lines.join('\n'), coveredLines: new Set(lines.map((_, i) => i + 1)) }];
    const first = pickMutants({ files, seed: 'seed1', max: 5 });
    assert.strictEqual(first.length, 5);
    assert.deepStrictEqual(pickMutants({ files, seed: 'seed1', max: 5 }), first);
    assert.notDeepStrictEqual(pickMutants({ files, seed: 'seed2', max: 5 }), first);
  });
});
