import type { Baseline, Proof } from '../proof/types.ts';

/** Every step names the commit it starts from, so repeating a step after a crash starts clean. */
export interface Claim {
  file: string;
  baseCommit: string;
  source: string;
}

export interface MigrateInput {
  file: string;
  baseCommit: string;
  /** Null on the first pass; on a repair, work continues from this attempt's commit. */
  previous: MigrateResult | null;
  brief: string;
  repairNote: string | null;
}

export interface MigrateResult {
  commit: string;
  /** 1 for the first pass, one more for each repair. */
  attempt: number;
  summary: string;
  usd: number;
}

export interface Verdict {
  ok: boolean;
  source: 'proof' | 'sonarqube';
  why: string;
}

export interface ProveResult extends Verdict {
  proof: Proof;
  bugsCaught: number;
  /** Lines that changed beyond imports and jest -> vi. */
  rewrittenLines: number;
}

export interface PublishResult {
  number: number;
  url: string;
  commit: string;
}

export interface CrewSteps {
  claim(file: string): Promise<Claim>;
  baseline(input: { file: string; baseCommit: string }): Promise<Baseline>;
  migrate(input: MigrateInput): Promise<MigrateResult>;
  prove(input: { file: string; baseCommit: string; commit: string; baseline: Baseline }): Promise<ProveResult>;
  publish(input: { file: string; commit: string; baseline: Baseline; proof: Proof; attempt: number }): Promise<PublishResult>;
  gate(input: { file: string; pull: PublishResult }): Promise<Verdict>;
  merge(input: { file: string; pull: PublishResult }): Promise<{ commit: string }>;
}

export type FileOutcome =
  | { status: 'merged'; file: string; prUrl: string; commit: string; tests: number; bugsCaught: number; rewrittenLines: number; repairs: number }
  | { status: 'parked'; file: string; cause: 'proof' | 'sonarqube' | 'error'; reason: string; repairs: number };

/** Provider trouble (rate limits, lost connections): wait and try again, never park the file for it. */
export class RetryableError extends Error {
  override readonly name = 'RetryableError';
}
