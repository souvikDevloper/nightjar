import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { existsSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { NightBudget } from '../src/crew/budget.ts';
import type { BaseEntry } from '../src/ledger.ts';

describe('NightBudget', () => {
  let tempDir: string;
  let budgetPath: string;
  let entries: BaseEntry[];

  beforeEach(() => {
    tempDir = join(tmpdir(), `budget-test-${Date.now()}-${process.pid}`);
    mkdirSync(tempDir, { recursive: true });
    budgetPath = join(tempDir, 'budget.json');
    entries = [];
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates budget file with zero spent on construction', () => {
    new NightBudget(budgetPath, 100, () => {});
    assert.ok(existsSync(budgetPath));
    const data = JSON.parse(readFileSync(budgetPath, 'utf8')) as { spent: number };
    assert.strictEqual(data.spent, 0);
  });

  it('returns maxUsd as remaining when nothing spent', () => {
    const budget = new NightBudget(budgetPath, 100, () => {});
    assert.strictEqual(budget.remaining(), 100);
  });

  it('adds spending and updates remaining', () => {
    const budget = new NightBudget(budgetPath, 100, (e) => entries.push(e));
    budget.add(10, 'tirion', 'test.ts');
    assert.strictEqual(budget.remaining(), 90);
    budget.add(5, 'omega');
    assert.strictEqual(budget.remaining(), 85);
  });

  it('persists spending across instances', () => {
    const budget1 = new NightBudget(budgetPath, 100, () => {});
    budget1.add(30, 'tirion');
    const budget2 = new NightBudget(budgetPath, 100, () => {});
    assert.strictEqual(budget2.remaining(), 70);
  });

  it('rejects negative amounts', () => {
    const budget = new NightBudget(budgetPath, 100, () => {});
    assert.throws(() => budget.add(-10, 'tirion'), /non-negative/);
  });

  it('rejects NaN amounts', () => {
    const budget = new NightBudget(budgetPath, 100, () => {});
    assert.throws(() => budget.add(NaN, 'tirion'), /finite/);
  });

  it('rejects infinite amounts', () => {
    const budget = new NightBudget(budgetPath, 100, () => {});
    assert.throws(() => budget.add(Infinity, 'tirion'), /finite/);
  });

  it('exhausted returns false when enough remaining', () => {
    const budget = new NightBudget(budgetPath, 100, () => {});
    assert.strictEqual(budget.exhausted(10), false);
  });

  it('exhausted returns true when reserve exceeds remaining', () => {
    const budget = new NightBudget(budgetPath, 100, () => {});
    budget.add(95, 'tirion');
    assert.strictEqual(budget.exhausted(10), true);
  });

  it('exhausted returns false when remaining equals reserve', () => {
    const budget = new NightBudget(budgetPath, 100, () => {});
    budget.add(90, 'tirion');
    assert.strictEqual(budget.exhausted(10), false);
  });

  it('calls record with spend entry on add', () => {
    const budget = new NightBudget(budgetPath, 100, (e) => entries.push(e));
    budget.add(25, 'omega', 'src/file.ts');
    assert.strictEqual(entries.length, 1);
    assert.strictEqual(entries[0].type, 'spend');
    assert.strictEqual(entries[0].usd, 25);
    assert.strictEqual(entries[0].who, 'omega');
    assert.strictEqual((entries[0] as { file?: string }).file, 'src/file.ts');
  });

  it('throws clear error for corrupted JSON file', async () => {
    const fs = await import('node:fs');
    fs.writeFileSync(budgetPath, 'not json', 'utf8');
    const budget = new NightBudget(budgetPath, 100, () => {});
    assert.throws(
      () => budget.spent(),
      /Budget file .* is corrupted: invalid JSON/,
    );
  });

  it('throws clear error for invalid schema', async () => {
    const fs = await import('node:fs');
    fs.writeFileSync(budgetPath, JSON.stringify({ foo: 'bar' }), 'utf8');
    const budget = new NightBudget(budgetPath, 100, () => {});
    assert.throws(
      () => budget.spent(),
      /Budget file .* is corrupted: expected \{ spent: number \}/,
    );
  });
});
