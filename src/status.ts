import type { LedgerEntry } from './ledger.ts';

export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

interface Totals {
  current: string | null;
  usd: number;
  repairs: number;
  restarts: number;
  merged: number;
  parked: string[];
}

function addUp(totals: Totals, entry: LedgerEntry): void {
  switch (entry.type) {
    case 'file.started':
      totals.current = entry.file;
      break;
    case 'step.started':
      totals.current = `${entry.file} (${entry.step})`;
      break;
    case 'file.merged':
      totals.merged++;
      totals.current = null;
      break;
    case 'file.parked':
      totals.parked.push(`${entry.file}: ${entry.reason}`);
      totals.current = null;
      break;
    case 'spend':
      totals.usd += entry.usd;
      break;
    case 'repair.requested':
      totals.repairs++;
      break;
    case 'shift.resumed':
      totals.restarts++;
      break;
    default:
  }
}

/** One screen about the shift, from its log alone. */
export function describeStatus(entries: LedgerEntry[], now: number): string {
  const last = entries.at(-1);
  if (last === undefined) return 'No shift has run here yet.';
  const totals: Totals = { current: null, usd: 0, repairs: 0, restarts: 0, merged: 0, parked: [] };
  for (const entry of entries) addUp(totals, entry);
  const state = last.type === 'shift.finished' ? `Finished (${last.reason})` : `Working on ${totals.current ?? 'the queue'}`;
  return [
    state,
    `Merged ${totals.merged}, parked ${totals.parked.length}`,
    ...totals.parked.map((line) => `  ${line}`),
    `Spent $${totals.usd.toFixed(2)}, repairs ${totals.repairs}, restarts ${totals.restarts}`,
    `Last sign of life ${formatDuration(now - Date.parse(last.timestamp))} ago`,
  ].join('\n');
}

/** What happened, in words, without the time. */
function describeEvent(entry: LedgerEntry): string {
  switch (entry.type) {
    case 'shift.started':
      return `Shift started: ${entry.queued} files, at most $${entry.maxUsd}`;
    case 'shift.resumed':
      return 'Shift resumed after a stop';
    case 'shift.finished':
      return `Shift finished: ${entry.reason}`;
    case 'heartbeat':
      return 'Still working';
    case 'file.started':
      return `${entry.file}: started from ${entry.baseCommit.slice(0, 8)}`;
    case 'step.started':
      return `${entry.file}: ${entry.step} started`;
    case 'step.finished':
      return `${entry.file}: ${entry.step} done`;
    case 'repair.requested':
      return `${entry.file}: ${entry.source === 'proof' ? 'the proof' : 'SonarQube'} said no: ${entry.reason}`;
    case 'wait':
      return `Waiting ${entry.seconds} s: ${entry.reason}`;
    case 'file.merged':
      return `${entry.file}: MERGED ${entry.prUrl} (${entry.tests} tests, ${entry.bugsCaught} planted bugs caught, ${entry.repairs} repairs)`;
    case 'file.parked':
      return `${entry.file}: PARKED by ${entry.cause}: ${entry.reason}`;
    case 'spend':
      return `${entry.file ?? 'agents'}: ${entry.who} cost $${entry.usd.toFixed(4)}`;
  }
}

/** The whole log in plain words, one line per entry. */
export function describeLog(entries: LedgerEntry[]): string {
  return entries.map((entry) => `${entry.timestamp.slice(0, 19)}Z  ${describeEvent(entry)}`).join('\n');
}
