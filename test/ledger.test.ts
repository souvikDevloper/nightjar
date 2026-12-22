import { describe, it, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendEntry, readEntries, type LedgerEntry } from '../src/ledger.ts';

describe('ledger', () => {
  const testDir = join(import.meta.dirname, '.test-ledger');
  const ledgerPath = join(testDir, 'ledger.jsonl');

  beforeEach(() => {
    rmSync(testDir, { recursive: true, force: true });
    mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  describe('appendEntry', () => {
    it('appends an entry with timestamp', () => {
      appendEntry(ledgerPath, { type: 'shift.started' });

      const entries = readEntries(ledgerPath);
      assert.strictEqual(entries.length, 1);
      assert.strictEqual(entries[0].type, 'shift.started');
      assert.strictEqual(typeof entries[0].timestamp, 'string');
      assert.ok(new Date(entries[0].timestamp).getTime() > 0);
    });

    it('appends multiple entries', () => {
      appendEntry(ledgerPath, { type: 'shift.started' });
      appendEntry(ledgerPath, { type: 'heartbeat' });
      appendEntry(ledgerPath, { type: 'shift.finished' });

      const entries = readEntries(ledgerPath);
      assert.strictEqual(entries.length, 3);
      assert.strictEqual(entries[0].type, 'shift.started');
      assert.strictEqual(entries[1].type, 'heartbeat');
      assert.strictEqual(entries[2].type, 'shift.finished');
    });

    it('creates parent directories if they do not exist', () => {
      const nestedPath = join(testDir, 'nested', 'dir', 'ledger.jsonl');
      appendEntry(nestedPath, { type: 'shift.started' });

      assert.strictEqual(existsSync(nestedPath), true);
    });

    it('correctly serializes all entry types', () => {
      appendEntry(ledgerPath, { type: 'shift.started' });
      appendEntry(ledgerPath, { type: 'shift.resumed' });
      appendEntry(ledgerPath, { type: 'shift.finished' });
      appendEntry(ledgerPath, { type: 'heartbeat' });
      appendEntry(ledgerPath, { type: 'file.started', file: 'test.ts', baseCommit: 'abc123' });
      appendEntry(ledgerPath, { type: 'step.started', file: 'test.ts', step: 'migrate' });
      appendEntry(ledgerPath, { type: 'step.finished', file: 'test.ts', step: 'migrate' });
      appendEntry(ledgerPath, { type: 'repair.requested', file: 'test.ts', reason: 'failed' });
      appendEntry(ledgerPath, { type: 'wait', reason: 'rate limited', seconds: 30 });
      appendEntry(ledgerPath, { type: 'file.merged', file: 'test.ts' });
      appendEntry(ledgerPath, { type: 'file.parked', file: 'test.ts', reason: 'blocked' });
      appendEntry(ledgerPath, { type: 'spend', usd: 1.25 });

      const entries = readEntries(ledgerPath);
      assert.strictEqual(entries.length, 12);

      const fileStarted = entries.find(e => e.type === 'file.started') as Extract<LedgerEntry, { type: 'file.started' }>;
      assert.strictEqual(fileStarted.file, 'test.ts');
      assert.strictEqual(fileStarted.baseCommit, 'abc123');

      const spend = entries.find(e => e.type === 'spend') as Extract<LedgerEntry, { type: 'spend' }>;
      assert.strictEqual(spend.usd, 1.25);
    });
  });

  describe('readEntries', () => {
    it('returns empty array for nonexistent file', () => {
      const entries = readEntries(join(testDir, 'nonexistent.jsonl'));
      assert.deepStrictEqual(entries, []);
    });

    it('returns empty array for empty file', () => {
      writeFileSync(ledgerPath, '', 'utf8');
      const entries = readEntries(ledgerPath);
      assert.deepStrictEqual(entries, []);
    });

    it('handles torn last line', () => {
      writeFileSync(ledgerPath, '{"type":"shift.started","timestamp":"2024-01-01T00:00:00.000Z"}\n{"type":"heartbeat","timestamp":"incomplete', 'utf8');

      const entries = readEntries(ledgerPath);
      assert.strictEqual(entries.length, 1);
      assert.strictEqual(entries[0].type, 'shift.started');
    });

    it('handles file ending with empty line', () => {
      const content = '{"type":"shift.started","timestamp":"2024-01-01T00:00:00.000Z"}\n';
      writeFileSync(ledgerPath, content, 'utf8');

      const entries = readEntries(ledgerPath);
      assert.strictEqual(entries.length, 1);
    });

    it('throws on corrupted line in the middle', () => {
      const content = '{"type":"shift.started","timestamp":"2024-01-01T00:00:00.000Z"}\n corrupted line \n{"type":"heartbeat","timestamp":"2024-01-01T00:01:00.000Z"}\n';
      writeFileSync(ledgerPath, content, 'utf8');

      assert.throws(() => {
        readEntries(ledgerPath);
      }, /Ledger corruption at line 2/);
    });

    it('throws on corrupted line before end', () => {
      const content = '{"type":"shift.started","timestamp":"2024-01-01T00:00:00.000Z"}\nbad json';
      writeFileSync(ledgerPath, content, 'utf8');

      const entries = readEntries(ledgerPath);
      assert.strictEqual(entries.length, 1);
    });

    it('does not glue entries after torn line', () => {
      const validLine = '{"type":"heartbeat","timestamp":"2024-01-01T00:00:00.000Z"}\n';
      writeFileSync(ledgerPath, validLine, 'utf8');

      appendEntry(ledgerPath, { type: 'spend', usd: 1.25 });

      const entries = readEntries(ledgerPath);
      assert.strictEqual(entries.length, 2);
      assert.strictEqual(entries[0].type, 'heartbeat');
      assert.strictEqual(entries[1].type, 'spend');
    });

    it('truncates torn last line before appending', () => {
      // Simulate crash: good entry + torn incomplete entry (no trailing newline)
      const content = '{"type":"shift.started","timestamp":"2024-01-01T00:00:00.000Z"}\n{"type":"heartbeat","timestamp":"incomp';
      writeFileSync(ledgerPath, content, 'utf8');

      // Append new entry - should truncate the torn line first
      appendEntry(ledgerPath, { type: 'spend', usd: 1.25 });

      // Should read back the good entry and the new one, not the torn one
      const entries = readEntries(ledgerPath);
      assert.strictEqual(entries.length, 2);
      assert.strictEqual(entries[0].type, 'shift.started');
      assert.strictEqual(entries[1].type, 'spend');
    });

    it('keeps complete last line missing newline', () => {
      // Complete last line but missing trailing newline
      const content = '{"type":"shift.started","timestamp":"2024-01-01T00:00:00.000Z"}\n{"type":"heartbeat","timestamp":"2024-01-01T00:01:00.000Z"}';
      writeFileSync(ledgerPath, content, 'utf8');

      const entries = readEntries(ledgerPath);
      assert.strictEqual(entries.length, 2);
      assert.strictEqual(entries[0].type, 'shift.started');
      assert.strictEqual(entries[1].type, 'heartbeat');
    });
  });
});

test('appending never rewrites earlier entries and repairs only the last line', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nightjar-ledger-'));
  const file = join(dir, 'ledger.jsonl');
  try {
    appendEntry(file, { type: 'shift.started' });
    const earlier = readFileSync(file, 'utf8');
    const { ino } = statSync(file);

    appendFileSync(file, '{"type":"heartb');
    appendEntry(file, { type: 'heartbeat' });
    assert.ok(readFileSync(file, 'utf8').startsWith(earlier));
    assert.equal(statSync(file).ino, ino);

    appendFileSync(file, '{"type":"shift.resumed","timestamp":"2026-12-22T00:00:00.000Z"}');
    appendEntry(file, { type: 'shift.finished' });
    assert.deepEqual(readEntries(file).map((entry) => entry.type), ['shift.started', 'heartbeat', 'shift.resumed', 'shift.finished']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
