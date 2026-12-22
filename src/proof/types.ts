export type TestStatus = 'passed' | 'failed' | 'skipped' | 'todo';

export interface TestOutcome {
  /** Describe titles and the test title, joined with " > ". */
  name: string;
  status: TestStatus;
}

export interface TestRun {
  tests: TestOutcome[];
  /** Set when the file could not be loaded or held no tests. */
  loadError?: string;
}

/** A small deliberate bug: replace source characters [start, end) of `file` with `after`. */
export interface Mutant {
  id: string;
  file: string;
  line: number;
  start: number;
  end: number;
  before: string;
  after: string;
}

export interface MutantResult {
  mutant: Mutant;
  caught: boolean;
  reason: 'test-failed' | 'load-failed' | 'timed-out' | 'missed';
}

export interface Baseline {
  file: string;
  run: TestRun;
  expectCount: number;
  mutants: MutantResult[];
}

export interface ProofCheck {
  name: 'same-tests' | 'same-assertions' | 'only-this-file' | 'lint' | 'same-snapshots' | 'same-bugs';
  ok: boolean;
  detail: string;
}

export interface Proof {
  ok: boolean;
  checks: ProofCheck[];
}
