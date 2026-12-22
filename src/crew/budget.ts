import {
  existsSync,
  readFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { ensureDirForFile, writeFileAtomic } from '../atomic.ts';
import type { BaseEntry } from '../ledger.ts';

function ensureParentDir(path: string): void {
  const dir = dirname(path);
  if (dir !== '.' && !existsSync(dir)) {
    ensureDirForFile(path);
  }
}

export class NightBudget {
  private readonly path: string;
  private readonly maxUsd: number;
  private readonly record: (entry: BaseEntry) => void;

  constructor(
    path: string,
    maxUsd: number,
    record: (entry: BaseEntry) => void,
  ) {
    this.path = path;
    this.maxUsd = maxUsd;
    this.record = record;
    ensureParentDir(path);
    if (!existsSync(path)) {
      writeFileAtomic(path, JSON.stringify({ spent: 0 }));
    }
  }

  private read(): number {
    const content = readFileSync(this.path, 'utf8');
    let data: unknown;
    try {
      data = JSON.parse(content);
    } catch {
      throw new Error(`Budget file ${this.path} is corrupted: invalid JSON`);
    }
    if (
      typeof data !== 'object' ||
      data === null ||
      !('spent' in data) ||
      typeof (data as Record<string, unknown>).spent !== 'number'
    ) {
      throw new Error(
        `Budget file ${this.path} is corrupted: expected { spent: number }`,
      );
    }
    return (data as { spent: number }).spent;
  }

  private write(spent: number): void {
    writeFileAtomic(this.path, JSON.stringify({ spent }));
  }

  add(usd: number, who: 'tirion' | 'omega', file?: string): void {
    if (!Number.isFinite(usd) || usd < 0) {
      throw new Error('Amount must be a finite non-negative number');
    }
    const current = this.read();
    const updated = current + usd;
    this.write(updated);
    this.record({ type: 'spend', usd, who, file });
  }

  spent(): number {
    return this.read();
  }

  remaining(): number {
    const spent = this.read();
    return Math.max(0, this.maxUsd - spent);
  }

  exhausted(reserveUsd: number): boolean {
    return this.remaining() < reserveUsd;
  }
}
