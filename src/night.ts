import type { NightBudget } from './crew/budget.ts';
import { RetryableError } from './crew/types.ts';
import type { FileOutcome } from './crew/types.ts';
import { appendEntry, readEntries } from './ledger.ts';
import type { BaseEntry } from './ledger.ts';

const RETRY_DELAYS = [60, 120, 300, 600, 900];
/** Half an hour in all. After that the file waits for a person and the next one gets its turn. */
const MAX_RETRIES = RETRY_DELAYS.length;
const HEARTBEAT_MS = 5 * 60 * 1000;
const SAME_ERRORS_BEFORE_WAIT = 3;
const SAME_ERRORS_WAIT_SECONDS = 900;

function generateShiftId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function collectFinishedFiles(entries: BaseEntry[]): Set<string> {
  const finished = new Set<string>();
  for (const entry of entries) {
    if ((entry.type === 'file.merged' || entry.type === 'file.parked') && typeof entry.file === 'string') {
      finished.add(entry.file);
    }
  }
  return finished;
}

function getLastShiftId(entries: BaseEntry[]): string | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.type === 'shift.started' || entry.type === 'shift.resumed') {
      return entry.shiftId;
    }
  }
  return null;
}

function hasFinishedShift(entries: BaseEntry[]): boolean {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.type === 'shift.finished') return true;
    if (e.type === 'shift.started' || e.type === 'shift.resumed') return false;
  }
  return false;
}

function getLastUnfinishedFile(entries: BaseEntry[]): string | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.type === 'file.merged' || entry.type === 'file.parked') return null;
    if (entry.type === 'file.started') return entry.file;
  }
  return null;
}

export interface RunShiftOptions {
  files: string[];
  runFile: (file: string) => Promise<FileOutcome>;
  clearCheckpoint: (file: string) => void | Promise<void>;
  hasCheckpoint: (file: string) => boolean;
  budget: NightBudget;
  maxUsd: number;
  ledgerPath: string;
  reserveUsd: number;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  signal?: AbortSignal;
  baseCommit: () => Promise<string>;
  /** At least this long between two file starts, so reviewers and SonarQube get a steady stream. */
  secondsPerFile?: number;
  now?: () => number;
}

type ShiftEnd = 'queue-empty' | 'budget' | 'stopped';

/** Continues the last shift when it never ended, else starts a new one. */
function openShift(options: RunShiftOptions, entries: BaseEntry[], queued: number): void {
  const { ledgerPath, maxUsd } = options;
  const lastShiftId = getLastShiftId(entries);
  if (lastShiftId && !hasFinishedShift(entries)) {
    appendEntry(ledgerPath, { type: 'shift.resumed', shiftId: lastShiftId });
  } else {
    appendEntry(ledgerPath, { type: 'shift.started', shiftId: generateShiftId(), queued, maxUsd });
  }
}

function startHeartbeat(ledgerPath: string): () => void {
  const timer = setInterval(() => appendEntry(ledgerPath, { type: 'heartbeat' }), HEARTBEAT_MS);
  timer.unref();
  return () => clearInterval(timer);
}

function reasonToStop(options: RunShiftOptions): 'stopped' | 'budget' | null {
  if (options.signal?.aborted) return 'stopped';
  return options.budget.exhausted(options.reserveUsd) ? 'budget' : null;
}

async function wait(options: RunShiftOptions, reason: string, seconds: number): Promise<void> {
  appendEntry(options.ledgerPath, { type: 'wait', reason, seconds });
  await options.sleep(seconds * 1000, options.signal);
}

function errorOutcome(file: string, error: unknown): FileOutcome {
  const text = error instanceof Error ? error.message : String(error);
  return { status: 'parked', file, cause: 'error', reason: text.split('\n')[0], repairs: 0 };
}

/** Runs one file until it has a result. Temporary faults are waited out, but not for ever. */
async function finishFile(options: RunShiftOptions, file: string): Promise<FileOutcome | ShiftEnd> {
  for (let attempt = 0; ; attempt++) {
    const stop = reasonToStop(options);
    if (stop) return stop;
    try {
      return await options.runFile(file);
    } catch (error) {
      if (!(error instanceof RetryableError) || attempt >= MAX_RETRIES) return errorOutcome(file, error);
      await wait(options, error.message.split('\n')[0], RETRY_DELAYS[attempt]);
    }
  }
}

function recordOutcome(ledgerPath: string, outcome: FileOutcome): void {
  if (outcome.status === 'merged') {
    const { status: _, ...merged } = outcome;
    appendEntry(ledgerPath, { type: 'file.merged', ...merged });
  } else {
    const { file, cause, reason } = outcome;
    appendEntry(ledgerPath, { type: 'file.parked', file, cause, reason });
  }
}

/** Waits until the next file is due. A night without a pace never waits here. */
async function keepPace(options: RunShiftOptions, lastStart: number | null): Promise<void> {
  const { secondsPerFile = 0, now = Date.now } = options;
  if (lastStart === null || secondsPerFile === 0) return;
  const seconds = Math.ceil(secondsPerFile - (now() - lastStart) / 1000);
  if (seconds > 0) await wait(options, `keeping the pace of one file every ${secondsPerFile} s`, seconds);
}

async function workThrough(options: RunShiftOptions, files: string[], started: Set<string>): Promise<ShiftEnd> {
  const { ledgerPath, clearCheckpoint, baseCommit } = options;
  const { now = Date.now } = options;
  let sameErrors = { reason: '', count: 0 };
  let lastStart: number | null = null;
  for (const file of files) {
    await keepPace(options, lastStart);
    lastStart = now();
    const stop = reasonToStop(options);
    if (stop) return stop;
    if (!started.has(file)) {
      appendEntry(ledgerPath, { type: 'file.started', file, baseCommit: await baseCommit() });
    }
    const outcome = await finishFile(options, file);
    if (typeof outcome === 'string') return outcome;
    recordOutcome(ledgerPath, outcome);
    await clearCheckpoint(file);

    const reason = outcome.status === 'parked' && outcome.cause === 'error' ? outcome.reason : '';
    sameErrors = { reason, count: reason !== '' && reason === sameErrors.reason ? sameErrors.count + 1 : 1 };
    if (reason !== '' && sameErrors.count >= SAME_ERRORS_BEFORE_WAIT) {
      await wait(options, `Three files in a row failed the same way: ${reason}`, SAME_ERRORS_WAIT_SECONDS);
      sameErrors.count = 0;
    }
  }
  return 'queue-empty';
}

/**
 * Works through the queue. The ledger says what is finished and the checkpoints hold what is half
 * done, so starting it again after a crash carries on where it stopped.
 */
export async function runShift(options: RunShiftOptions): Promise<ShiftEnd> {
  const { files, ledgerPath, clearCheckpoint, hasCheckpoint } = options;
  const entries = readEntries(ledgerPath);
  const finished = collectFinishedFiles(entries);
  const unfinished = getLastUnfinishedFile(entries);
  const pending = files.filter((file) => !finished.has(file) && file !== unfinished);
  const queue = unfinished && files.includes(unfinished) ? [unfinished, ...pending] : pending;
  const started = new Set(entries.flatMap((entry) => (entry.type === 'file.started' ? [entry.file] : [])));

  openShift(options, entries, queue.length);
  const stopHeartbeat = startHeartbeat(ledgerPath);
  try {
    for (const file of finished) {
      if (hasCheckpoint(file)) await clearCheckpoint(file);
    }
    const reason = await workThrough(options, queue, started);
    appendEntry(ledgerPath, { type: 'shift.finished', reason });
    return reason;
  } finally {
    stopHeartbeat();
  }
}
