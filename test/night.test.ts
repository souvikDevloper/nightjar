import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NightBudget } from '../src/crew/budget.ts';
import { RetryableError } from '../src/crew/types.ts';
import type { FileOutcome } from '../src/crew/types.ts';
import { appendEntry, readEntries } from '../src/ledger.ts';
import type { BaseEntry } from '../src/ledger.ts';
import { runShift } from '../src/night.ts';
import type { RunShiftOptions } from '../src/night.ts';

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const merged = (file: string): FileOutcome => ({
  status: 'merged', file, prUrl: 'url', commit: 'c', tests: 1, bugsCaught: 0, rewrittenLines: 0, repairs: 0,
});
const started = (shiftId: string): BaseEntry => ({ type: 'shift.started', shiftId, queued: 2, maxUsd: 5 });

function setUp(overrides: Partial<RunShiftOptions> = {}, before: BaseEntry[] = []) {
  const dir = mkdtempSync(join(tmpdir(), 'nightjar-night-'));
  dirs.push(dir);
  const ledgerPath = join(dir, 'ledger.jsonl');
  for (const entry of before) appendEntry(ledgerPath, entry);
  const ran: string[] = [];
  const cleared: string[] = [];
  const slept: number[] = [];
  const log = () => readEntries(ledgerPath).slice(before.length);
  const run = () => runShift({
    files: ['a', 'b'],
    runFile: async (file) => {
      ran.push(file);
      return merged(file);
    },
    clearCheckpoint: (file) => {
      cleared.push(`${file} after ${log().at(-1)?.type}`);
    },
    hasCheckpoint: () => false,
    budget: new NightBudget(join(dir, 'budget.json'), 5, () => {}),
    maxUsd: 5,
    ledgerPath,
    reserveUsd: 1,
    sleep: async (ms) => {
      slept.push(ms / 1000);
    },
    baseCommit: async () => 'base',
    ...overrides,
  });
  return { run, log, ran, cleared, slept };
}

test('logs each file and clears its checkpoint only after its result is written', async () => {
  const { run, log, cleared } = setUp();
  assert.equal(await run(), 'queue-empty');
  assert.deepEqual(log().map((entry) => entry.type), [
    'shift.started', 'file.started', 'file.merged', 'file.started', 'file.merged', 'shift.finished',
  ]);
  assert.deepEqual(cleared, ['a after file.merged', 'b after file.merged']);
});

test('continues the same shift with the unfinished file, and repeats nothing that is finished', async () => {
  const { run, log, ran, cleared } = setUp(
    { files: ['a', 'b', 'c', 'd'], hasCheckpoint: (file) => file === 'a' || file === 'c' },
    [
      started('one'),
      { type: 'file.started', file: 'a', baseCommit: 'base' },
      { type: 'file.parked', file: 'a', cause: 'proof', reason: 'x' },
      { type: 'file.started', file: 'c', baseCommit: 'base' },
    ],
  );
  await run();
  assert.deepEqual(ran, ['c', 'b', 'd']);
  assert.equal(cleared[0], 'a after shift.resumed', 'a crash came before this checkpoint was cleared');
  assert.ok(log().some((entry) => entry.type === 'shift.resumed' && entry.shiftId === 'one'));
  assert.equal(log().filter((entry) => entry.type === 'file.started' && entry.file === 'c').length, 0);
});

test('starts a new shift after a finished one, with only the files still to do', async () => {
  const { run, log } = setUp({}, [
    started('one'),
    { type: 'file.started', file: 'a', baseCommit: 'base' },
    { type: 'file.merged', file: 'a', prUrl: 'u', commit: 'c', tests: 1, bugsCaught: 0, rewrittenLines: 0, repairs: 0 },
    { type: 'shift.finished', reason: 'budget' },
  ]);
  await run();
  const [first] = log();
  assert.ok(first.type === 'shift.started' && first.queued === 1 && first.shiftId !== 'one');
});

test('waits longer each time for the same file, but not for ever', async () => {
  let faults = 5;
  const { run, log, slept } = setUp({
    runFile: async (file) => {
      if (faults-- > 0) throw new RetryableError('SonarQube is slow');
      return merged(file);
    },
  });
  await run();
  assert.deepEqual(slept, [60, 120, 300, 600, 900]);
  assert.equal(log().filter((entry) => entry.type === 'file.parked').length, 0);

  const hopeless = setUp({
    files: ['a', 'b'],
    runFile: async (file) => {
      if (file === 'a') throw new RetryableError('the test itself timed out');
      return merged(file);
    },
  });
  assert.equal(await hopeless.run(), 'queue-empty');
  const parked = hopeless.log().flatMap((entry) => (entry.type === 'file.parked' ? [entry.reason] : []));
  assert.deepEqual(parked, ['the test itself timed out']);
});

test('parks a file on any other error, and pauses when three in a row fail the same way', async () => {
  const { run, log, slept } = setUp({
    files: ['a', 'b', 'c', 'd'],
    runFile: async (file) => {
      if (file === 'a') throw new Error('disk is full\ndetails');
      return { status: 'parked', file, cause: 'error', reason: 'disk is full', repairs: 0 };
    },
  });
  assert.equal(await run(), 'queue-empty');
  const parked = log().flatMap((entry) => (entry.type === 'file.parked' ? [entry.reason] : []));
  assert.deepEqual(parked, Array(4).fill('disk is full'));
  assert.deepEqual(slept, [900]);
});

test('stops when the money or the signal says so, also during a wait', async () => {
  const poor = setUp({ reserveUsd: 6 });
  assert.equal(await poor.run(), 'budget');
  assert.deepEqual(poor.ran, []);

  const controller = new AbortController();
  const stopped = setUp({
    signal: controller.signal,
    runFile: async () => {
      throw new RetryableError('slow');
    },
    sleep: async () => controller.abort(),
  });
  assert.equal(await stopped.run(), 'stopped');
  assert.equal(stopped.log().at(-1)?.type, 'shift.finished');
});

test('keeps its pace: waits only for the time that is left', async () => {
  let clock = 0;
  const { run, slept, ran } = setUp({
    files: ['a', 'b', 'c'],
    secondsPerFile: 240,
    now: () => clock,
    runFile: async (file) => {
      ran.push(file);
      clock += file === 'a' ? 100_000 : 300_000;
      return merged(file);
    },
  });
  await run();
  assert.deepEqual(ran, ['a', 'b', 'c']);
  assert.deepEqual(slept, [140]);
});
