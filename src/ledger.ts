import { closeSync, existsSync, fstatSync, fsyncSync, ftruncateSync, openSync, readFileSync, readSync, writeSync } from 'node:fs';
import { ensureDirForFile } from './atomic.ts';

type BaseEntry =
  | { type: 'shift.started'; shiftId: string; queued: number; maxUsd: number }
  | { type: 'shift.resumed'; shiftId: string }
  | { type: 'shift.finished'; reason: 'queue-empty' | 'budget' | 'stopped' }
  | { type: 'heartbeat' }
  | { type: 'file.started'; file: string; baseCommit: string }
  | { type: 'step.started'; file: string; step: string }
  | { type: 'step.finished'; file: string; step: string }
  | { type: 'repair.requested'; file: string; source: 'proof' | 'sonarqube'; reason: string }
  | { type: 'wait'; reason: string; seconds: number }
  | { type: 'file.merged'; file: string; prUrl: string; commit: string; tests: number; bugsCaught: number; rewrittenLines: number; repairs: number }
  | { type: 'file.parked'; file: string; cause: 'proof' | 'sonarqube' | 'error'; reason: string }
  | { type: 'spend'; usd: number; who: 'tirion' | 'omega'; file?: string };

export type LedgerEntry = BaseEntry & { timestamp: string };
export type { BaseEntry };

const NEWLINE = 0x0a;

function isCompleteEntry(line: string): boolean {
  try {
    JSON.parse(line);
    return true;
  } catch {
    return false;
  }
}

/**
 * Repairs a last line that a crash left without its newline: keeps it when it is complete, cuts it
 * off when it is torn. Earlier lines are never rewritten, so a crash in here cannot lose them.
 */
function repairLastLine(fd: number): void {
  const { size } = fstatSync(fd);
  if (size === 0) return;
  const lastByte = Buffer.alloc(1);
  readSync(fd, lastByte, 0, 1, size - 1);
  if (lastByte[0] === NEWLINE) return;

  const content = Buffer.alloc(size);
  readSync(fd, content, 0, size, 0);
  const lineStart = content.lastIndexOf(NEWLINE) + 1;
  if (isCompleteEntry(content.toString('utf8', lineStart))) {
    writeSync(fd, '\n');
  } else {
    ftruncateSync(fd, lineStart);
  }
}

export function appendEntry(path: string, entry: BaseEntry): void {
  ensureDirForFile(path);
  const line = `${JSON.stringify({ ...entry, timestamp: new Date().toISOString() })}\n`;
  const fd = openSync(path, 'a+');
  try {
    repairLastLine(fd);
    writeSync(fd, line);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

export function readEntries(path: string): LedgerEntry[] {
  if (!existsSync(path)) {
    return [];
  }

  const content = readFileSync(path, 'utf8');
  const lines = content.split('\n');
  const entries: LedgerEntry[] = [];

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const line = lines[i];

    if (line.trim().length === 0) {
      if (i === lines.length - 1) continue;
      throw new Error(`Ledger corruption at line ${lineNum}: Empty line in the middle of the file`);
    }

    if (i === lines.length - 1) {
      try {
        entries.push(JSON.parse(line) as LedgerEntry);
      } catch {
        continue;
      }
      continue;
    }

    try {
      entries.push(JSON.parse(line) as LedgerEntry);
    } catch (error) {
      throw new Error(`Ledger corruption at line ${lineNum}: ${error instanceof Error ? error.message : 'Invalid JSON'}`);
    }
  }

  return entries;
}
