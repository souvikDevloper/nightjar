import type { Mutant, MutantResult, TestRun, ProofCheck } from './types.ts';
import { writeFileAtomic } from '../atomic.ts';
import { readFileSync, unlinkSync, existsSync } from 'node:fs';
import { resolve, relative } from 'node:path';

export interface JournalEntry {
  file: string;
  original: string;
}

function isJournalEntry(value: unknown): value is JournalEntry {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  return typeof obj.file === 'string' && typeof obj.original === 'string';
}

function computeCaughtReason(run: TestRun, timedOut: boolean): 'test-failed' | 'load-failed' | 'timed-out' | 'missed' {
  if (timedOut) return 'timed-out';
  if (run.loadError !== undefined) return 'load-failed';
  if (run.tests.some(t => t.status === 'failed')) return 'test-failed';
  return 'missed';
}

function isCaught(reason: 'test-failed' | 'load-failed' | 'timed-out' | 'missed'): boolean {
  return reason !== 'missed';
}

/**
 * Ensure a path stays within the target directory.
 */
function assertInTargetDir(targetDir: string, filePath: string): void {
  const resolved = resolve(targetDir, filePath);
  const relativePath = relative(targetDir, resolved);
  if (relativePath.startsWith('..') || relativePath.startsWith('/')) {
    throw new Error(`Path ${filePath} escapes target directory`);
  }
}

/**
 * Recover a source file left changed by a crash.
 */
export function recoverFromJournal(targetDir: string, journalPath: string): void {
  if (!existsSync(journalPath)) return;

  const raw = readFileSync(journalPath, 'utf8');
  const journal: unknown = JSON.parse(raw);
  if (!isJournalEntry(journal)) {
    throw new Error('Invalid journal format');
  }
  assertInTargetDir(targetDir, journal.file);

  const fullPath = resolve(targetDir, journal.file);
  writeFileAtomic(fullPath, journal.original);
  unlinkSync(journalPath);
}

/**
 * Apply a mutant to a source file.
 */
function applyMutant(source: string, mutant: Mutant): string {
  return source.slice(0, mutant.start) + mutant.after + source.slice(mutant.end);
}

/**
 * Run a single mutant test.
 */
async function runSingleMutant(
  targetDir: string,
  mutant: Mutant,
  journalPath: string,
  runTest: (mutant: Mutant) => Promise<{ run: TestRun; timedOut: boolean }>
): Promise<MutantResult> {
  assertInTargetDir(targetDir, mutant.file);

  const fullPath = resolve(targetDir, mutant.file);
  const original = readFileSync(fullPath, 'utf8');

  // Verify that the 'before' text is at the expected position
  const actualBefore = original.slice(mutant.start, mutant.end);
  if (actualBefore !== mutant.before) {
    throw new Error(
      `Mutant ${mutant.id}: expected '${mutant.before}' at position ${mutant.start}-${mutant.end}, found '${actualBefore}'`
    );
  }

  // Write journal before changing the source
  const journal: JournalEntry = { file: mutant.file, original };
  writeFileAtomic(journalPath, JSON.stringify(journal));

  try {
    // Apply mutant
    const mutated = applyMutant(original, mutant);
    writeFileAtomic(fullPath, mutated);

    // Run test
    const { run, timedOut } = await runTest(mutant);

    // Determine result
    const reason = computeCaughtReason(run, timedOut);
    const caught = isCaught(reason);

    return {
      mutant,
      caught,
      reason
    };
  } finally {
    // Restore original source and remove journal
    writeFileAtomic(fullPath, original);
    if (existsSync(journalPath)) {
      unlinkSync(journalPath);
    }
  }
}

/**
 * Runs planted bugs one after another. With `enoughCaught` it stops once that many were noticed,
 * because the rest would only cost time.
 */
export async function runMutants(params: {
  targetDir: string;
  mutants: Mutant[];
  journalPath: string;
  runTest: (mutant: Mutant) => Promise<{ run: TestRun; timedOut: boolean }>;
  enoughCaught?: number;
}): Promise<MutantResult[]> {
  const { targetDir, mutants, journalPath, runTest, enoughCaught = Infinity } = params;

  // Recover from any previous crash
  recoverFromJournal(targetDir, journalPath);

  const results: MutantResult[] = [];

  for (const mutant of mutants) {
    if (results.filter((result) => result.caught).length >= enoughCaught) break;
    const result = await runSingleMutant(targetDir, mutant, journalPath, runTest);
    results.push(result);
  }

  return results;
}

function formatMissed(mutant: Mutant): string {
  return `${mutant.file}:${mutant.line} '${mutant.before}' -> '${mutant.after}'`;
}

/**
 * Compare which mutants Jest and Vitest caught.
 */
export function compareCaught(jest: MutantResult[], vitest: MutantResult[]): ProofCheck {
  const jestCaught = jest.filter(r => r.caught);

  // Find mutants caught by Jest but missed by Vitest
  const vitestMissed = jestCaught.filter(jr => {
    const vr = vitest.find(r => r.mutant.id === jr.mutant.id);
    // Jest caught it but Vitest has no result for it - that's a failure
    if (vr === undefined) return true;
    // Jest caught it but Vitest missed it
    return !vr.caught;
  });

  const totalJestCaught = jestCaught.length;
  const totalMutants = jest.length;

  // When Jest caught none, the check proves nothing
  if (totalJestCaught === 0) {
    return {
      name: 'same-bugs',
      ok: true,
      detail: `No mutants caught: Jest caught 0 of ${totalMutants}, so this check proves nothing for this file`
    };
  }

  if (vitestMissed.length === 0) {
    return {
      name: 'same-bugs',
      ok: true,
      detail: `Vitest caught all mutants that Jest caught (${totalJestCaught} of ${totalMutants})`
    };
  }

  // Build detail message - list all missed bugs (at most 10)
  const toList = vitestMissed.slice(0, 10);
  const remaining = vitestMissed.length - toList.length;

  const parts = toList.map(r => formatMissed(r.mutant));
  let detail = `Jest caught ${totalJestCaught} of ${totalMutants}, Vitest missed: ${parts.join(', ')}`;
  if (remaining > 0) {
    detail += `, and ${remaining} more`;
  }

  return {
    name: 'same-bugs',
    ok: false,
    detail
  };
}
