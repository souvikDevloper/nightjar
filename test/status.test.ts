import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BaseEntry, LedgerEntry } from '../src/ledger.ts';
import { describeLog, describeStatus, formatDuration } from '../src/status.ts';

const START = Date.parse('2026-01-01T20:00:00Z');
const at = (minutes: number, entry: BaseEntry): LedgerEntry => ({
  ...entry, timestamp: new Date(START + minutes * 60_000).toISOString(),
});
const night: LedgerEntry[] = [
  at(0, { type: 'shift.started', shiftId: 's', queued: 3, maxUsd: 5 }),
  at(1, { type: 'file.started', file: 'a.test.ts', baseCommit: '0123456789ab' }),
  at(2, { type: 'repair.requested', file: 'a.test.ts', source: 'sonarqube', reason: 'line 4: bad' }),
  at(3, { type: 'spend', usd: 0.25, who: 'tirion', file: 'a.test.ts' }),
  at(4, { type: 'file.merged', file: 'a.test.ts', prUrl: 'https://x/1', commit: 'c', tests: 5, bugsCaught: 3, rewrittenLines: 0, repairs: 1 }),
  at(5, { type: 'file.parked', file: 'b.test.ts', cause: 'proof', reason: 'a test is missing' }),
  at(6, { type: 'wait', reason: 'SonarQube is slow', seconds: 60 }),
  at(7, { type: 'shift.resumed', shiftId: 's' }),
  at(8, { type: 'heartbeat' }),
  at(9, { type: 'file.started', file: 'c.test.ts', baseCommit: '0123456789ab' }),
  at(10, { type: 'step.started', file: 'c.test.ts', step: 'migrate' }),
];

test('sums up a shift that is still running', () => {
  assert.equal(describeStatus(night, START + 12 * 60_000), [
    'Working on c.test.ts (migrate)',
    'Merged 1, parked 1',
    '  b.test.ts: a test is missing',
    'Spent $0.25, repairs 1, restarts 1',
    'Last sign of life 2 min ago',
  ].join('\n'));
});

test('says when a shift is over, and when there was none', () => {
  const over = [...night, at(200, { type: 'shift.finished', reason: 'budget' })];
  assert.match(describeStatus(over, START + 392 * 60_000), /^Finished \(budget\)[^]*Last sign of life 3 h 12 min ago$/);
  assert.equal(describeStatus([], START), 'No shift has run here yet.');
  assert.equal(formatDuration(59_999), '0 min');
});

test('tells the whole log in plain words', () => {
  const over = [...night, at(11, { type: 'step.finished', file: 'c.test.ts', step: 'migrate' }), at(12, { type: 'shift.finished', reason: 'budget' })];
  const lines = describeLog(over).split('\n');
  assert.equal(lines.length, over.length);
  assert.equal(lines[2], '2026-01-01T20:02:00Z  a.test.ts: SonarQube said no: line 4: bad');
  assert.equal(lines[4], '2026-01-01T20:04:00Z  a.test.ts: MERGED https://x/1 (5 tests, 3 planted bugs caught, 1 repairs)');
});
