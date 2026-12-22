/** The crew's steps on the real repository. Each one can be repeated safely. */
import type { CrewSteps, Claim, MigrateInput, MigrateResult, Verdict, ProveResult, PublishResult } from './types.ts';
import type { Baseline, Proof, ProofCheck, MutantResult } from '../proof/types.ts';
import type { GateResult } from '../forge/sonar.ts';
import type { runJest, runVitest } from '../proof/test-runners.ts';
import type { TargetRepo } from '../forge/git.ts';
import type { PullRequests } from '../forge/github.ts';
import type { NightBudget } from './budget.ts';
import type { TirionWorker } from './tirion.ts';
import { recoverFromJournal, runMutants, compareCaught } from '../proof/same-bugs.ts';
import { countExpects, compareExpects } from '../proof/expects.ts';
import { checkScope } from '../proof/scope.ts';
import { compareRuns } from '../proof/compare.ts';
import { pickMutants } from '../proof/mutants.ts';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { RetryableError } from './types.ts';
import { findRewrites } from '../proof/rewrites.ts';
import { compareSnapshots, snapshotPathOf } from '../proof/snapshots.ts';
import { recipesFor } from './recipes.ts';
import { TirionError, TirionRetryableError } from './tirion.ts';

export interface LiveStepsParts {
  repo: Pick<TargetRepo, 'fetchBase' | 'resetTo' | 'startBranch' | 'commitPaths' | 'changedFiles' | 'uncommittedFiles' | 'readAt' | 'push'>;
  pulls: Pick<PullRequests, 'ensure' | 'merge'>;
  tirion: Pick<TirionWorker, 'migrate'>;
  waitForGate: (params: { pullRequest: number; commit: string; file: string; timeoutMs: number }) => Promise<GateResult>;
  scan: (input: { targetDir: string; pull: { number: number; branch: string; base: string } }) => Promise<void>;
  budget: Pick<NightBudget, 'add'>;
  targetDir: string;
  baseBranch: string;
  journalPath: string;
  runJest: typeof runJest;
  runVitest: typeof runVitest;
  lint: (file: string) => Promise<{ ok: boolean; detail: string }>;
}

const MIGRATED_PATH = 'scripts/vitest/migrated.json';
/**
 * Many lines of a large library do not matter to one test, so plant until Jest notices enough bugs.
 * This costs machine time but no model calls, and the night has plenty of the first.
 */
const MAX_PLANTED_BUGS = 40;
const ENOUGH_CAUGHT = 12;
/** A planted bug can make a loop endless. A healthy file needs a few seconds. */
const PLANTED_BUG_TIMEOUT_MS = 60_000;

/** Any step can be the first after a crash, so each begins from a clean tree at the commit it needs. */
async function checkout(parts: LiveStepsParts, file: string, commit: string): Promise<void> {
  recoverFromJournal(parts.targetDir, parts.journalPath);
  await parts.repo.startBranch(branchFor(file), commit);
  await parts.repo.resetTo(commit);
}

export function branchFor(file: string): string {
  const withoutPrefix = file.startsWith('src/__tests__/') ? file.slice('src/__tests__/'.length) : file;
  const withoutSuffix = withoutPrefix.replace(/\.test\.(ts|tsx)$/, '');
  const normalized = withoutSuffix.toLowerCase();
  const dashed = normalized.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const sha256 = createHash('sha256').update(file).digest('hex').slice(0, 6);
  return `nightjar/${dashed}-${sha256}`;
}

async function claimStep(parts: LiveStepsParts, file: string): Promise<Claim> {
  const { repo } = parts;
  const baseCommit = await repo.fetchBase();
  await checkout(parts, file, baseCommit);

  const sourceOpt = await repo.readAt(baseCommit, file);
  if (sourceOpt === null) {
    throw new Error(`Test file ${file} not found in base branch ${parts.baseBranch}`);
  }

  return { file, baseCommit, source: sourceOpt };
}

async function baselineStep(parts: LiveStepsParts, input: { file: string; baseCommit: string }): Promise<Baseline> {
  const { repo, targetDir, journalPath, runJest } = parts;
  const { file, baseCommit } = input;

  await checkout(parts, file, baseCommit);
  const source = await repo.readAt(baseCommit, file);
  if (source === null) {
    throw new Error(`File ${file} not found at ${baseCommit}`);
  }

  const result = await runJest(targetDir, file, { coverage: true });
  if (result.timedOut) throw new Error('Jest fails before any change: it ran out of time');
  if (result.run.loadError) {
    throw new Error(`Jest fails before any change: ${result.run.loadError}`);
  }

  const failedTests = result.run.tests.filter((t) => t.status === 'failed');
  if (failedTests.length > 0) {
    throw new Error(`Jest fails before any change: ${failedTests[0].name}`);
  }

  if (result.run.tests.length === 0) throw new Error('Jest fails before any change: it found no tests');

  const expectCount = countExpects(source, file);

  const coverage = result.coverage || [];
  const sourceFiles = coverage.map((c) => ({
    file: c.file,
    text: readFileSync(join(targetDir, c.file), 'utf8'),
    coveredLines: new Set(c.coveredLines)
  }));

  const mutants = pickMutants({ files: sourceFiles, seed: file, max: MAX_PLANTED_BUGS });

  const mutantResults: MutantResult[] = [];
  if (mutants.length > 0) {
    const mutantRunResults = await runMutants({
      targetDir,
      mutants,
      journalPath,
      enoughCaught: ENOUGH_CAUGHT,
      runTest: async () => {
        const r = await runJest(targetDir, file, { timeoutMs: PLANTED_BUG_TIMEOUT_MS });
        return { run: r.run, timedOut: r.timedOut };
      }
    });
    mutantResults.push(...mutantRunResults);
  }

  return { file, run: result.run, expectCount, mutants: mutantResults };
}

/**
 * Tirion can finish the work and still end with an error, for example when it runs out of requests.
 * Work that is there goes to the proof, which judges it like any other; only an empty hand is an error.
 */
async function askTirion(parts: LiveStepsParts, input: { file: string; advice: string; repairNote: string | null }): Promise<{ usd: number; summary: string }> {
  const { repo, tirion, budget, targetDir } = parts;
  const { file, advice, repairNote } = input;
  try {
    const { usd, summary } = await tirion.migrate({ targetDir, file, brief: advice, repairNote });
    budget.add(usd, 'tirion', file);
    return { usd, summary };
  } catch (error) {
    if (!(error instanceof TirionError || error instanceof TirionRetryableError)) throw error;
    budget.add(error.usd, 'tirion', file);
    const workIsThere = error instanceof TirionError && (await repo.uncommittedFiles()).length > 0;
    if (!workIsThere) throw error;
    return { usd: error.usd, summary: `Tirion ended early: ${error.message}` };
  }
}

async function migrateStep(parts: LiveStepsParts, input: MigrateInput): Promise<MigrateResult> {
  const { repo } = parts;
  const { file, baseCommit, previous, brief, repairNote } = input;
  const startCommit = previous?.commit ?? baseCommit;

  await checkout(parts, file, startCommit);

  const source = (await repo.readAt(baseCommit, file)) ?? '';
  const advice = [brief, recipesFor(source, file)].filter(Boolean).join('\n');
  const { usd, summary } = await askTirion(parts, { file, advice, repairNote });
  const changedFiles = await repo.uncommittedFiles();
  const baseName = basename(file);
  const message = repairNote ? `test: repair ${baseName} after review` : `test: move ${baseName} to Vitest`;

  const commit = changedFiles.length > 0
    ? await repo.commitPaths(changedFiles, message)
    : startCommit;

  return {
    commit,
    attempt: (previous?.attempt ?? 0) + 1,
    summary,
    usd
  };
}

async function proveStep(parts: LiveStepsParts, input: { file: string; baseCommit: string; commit: string; baseline: Baseline }): Promise<ProveResult> {
  const { repo, targetDir, journalPath, runVitest, lint } = parts;
  const { file, baseCommit, commit, baseline: baselineData } = input;

  await checkout(parts, file, commit);

  const checks: ProofCheck[] = [];

  // 1. only-this-file
  const afterFiles = await repo.changedFiles(baseCommit, commit);
  const beforeText = (await repo.readAt(baseCommit, file)) ?? '';
  const afterText = (await repo.readAt(commit, file)) ?? '';
  const beforeMigrated = await repo.readAt(baseCommit, MIGRATED_PATH);
  const afterMigrated = await repo.readAt(commit, MIGRATED_PATH);

  const scopeCheck = checkScope({
    testFile: file,
    changedFiles: afterFiles,
    beforeText,
    afterText,
    migratedBefore: beforeMigrated ?? '[]',
    migratedAfter: afterMigrated ?? '[]'
  });
  checks.push(scopeCheck);

  // 2. same-assertions
  const assertsCheck = compareExpects(
    { sourceText: beforeText, fileName: file },
    { sourceText: afterText, fileName: file }
  );
  checks.push(assertsCheck);

  const snapshots = snapshotPathOf(file);
  const snapshotCheck = compareSnapshots(await repo.readAt(baseCommit, snapshots), await repo.readAt(commit, snapshots));
  if (snapshotCheck !== null) checks.push(snapshotCheck);

  // 3. lint
  const lintResult = await lint(file);
  checks.push({ name: 'lint', ok: lintResult.ok, detail: lintResult.detail });

  // 4. same-tests
  const vitestResult = await runVitest(targetDir, file);
  if (vitestResult.timedOut) {
    checks.push({ name: 'same-tests', ok: false, detail: 'Vitest ran out of time' });
  } else {
    const compareCheck = compareRuns(baselineData.run, vitestResult.run);
    checks.push(compareCheck);
  }

  const earlierPassed = checks.every((c) => c.ok);
  let bugsCheck: ProofCheck = { name: 'same-bugs', ok: false, detail: 'not run, because an earlier check failed' };
  let bugsCaught = 0;

  if (earlierPassed) {
    const caughtByJest = baselineData.mutants.filter((result) => result.caught);
    if (baselineData.mutants.length === 0) {
      bugsCheck = { name: 'same-bugs', ok: true, detail: 'no bugs could be planted in the code this test covers' };
    } else {
      const vitestMutantResults = await runMutants({
        targetDir,
        mutants: caughtByJest.map((result) => result.mutant),
        journalPath,
        runTest: async () => {
          const r = await runVitest(targetDir, file, { timeoutMs: PLANTED_BUG_TIMEOUT_MS });
          return { run: r.run, timedOut: r.timedOut };
        }
      });

      bugsCheck = compareCaught(baselineData.mutants, vitestMutantResults);
      bugsCaught = vitestMutantResults.filter((r) => r.caught).length;
    }
  }

  const allPassed = checks.every((c) => c.ok) && bugsCheck.ok;
  const allChecks = [...checks, bugsCheck];

  const ranChecks = earlierPassed ? allChecks : checks;
  const failedChecks = ranChecks.filter((check) => !check.ok);
  const why = allPassed
    ? 'All checks passed'
    : failedChecks.map((c) => `${c.name}: ${c.detail}`).join('\n').slice(0, 3000);

  return {
    ok: allPassed,
    source: 'proof',
    why,
    proof: { ok: allPassed, checks: allChecks },
    bugsCaught,
    rewrittenLines: findRewrites(beforeText, afterText).length
  };
}

function escapeTable(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

async function publishStep(parts: LiveStepsParts, input: { file: string; commit: string; baseline: Baseline; proof: Proof; attempt: number }): Promise<PublishResult> {
  const { repo, pulls, baseBranch } = parts;
  const { file, commit, baseline: baselineData, proof: proofData, attempt } = input;
  const branchName = branchFor(file);

  await checkout(parts, file, commit);
  await repo.push(branchName);

  const baseName = basename(file);
  const title = `test: move ${baseName} to Vitest`;

  const checksTable = proofData.checks.map(c =>
    `| ${c.name} | ${c.ok ? 'passed' : 'failed'} | ${escapeTable(c.detail)} |`
  ).join('\n');

  const bugsJest = baselineData.mutants.filter((m) => m.caught).length;

  const body = `| Check | Result | Detail |
|-------|--------|--------|
${checksTable}

${bugsJest} planted bug${bugsJest === 1 ? '' : 's'} ${bugsJest === 1 ? 'was' : 'were'} caught by Jest before the move.
${attempt > 1 ? `${attempt - 1} repair${attempt - 1 === 1 ? '' : 's'} after review.` : ''}

This change was written by Tirion. SonarQube decides the merge.

See https://github.com/souvikDevloper/nightjar`;

  const pr = await pulls.ensure({
    branch: branchName,
    base: baseBranch,
    title,
    body
  });

  return { number: pr.number, url: pr.url, commit };
}

async function gateStep(parts: LiveStepsParts, input: { file: string; pull: PublishResult }): Promise<Verdict> {
  const { scan, waitForGate, targetDir, baseBranch } = parts;
  const { file, pull } = input;
  const branchName = branchFor(file);

  await checkout(parts, file, pull.commit);
  await scan({ targetDir, pull: { number: pull.number, branch: branchName, base: baseBranch } });

  const result = await waitForGate({ pullRequest: pull.number, commit: pull.commit, file, timeoutMs: 600000 });

  if (result.status === 'timed-out') {
    throw new RetryableError('SonarQube gate timed out');
  }

  if (result.status === 'failed') {
    const conditionLines = result.conditions.map(c => `${c.metric} is ${c.actual}, the limit is ${c.threshold}`);
    const issueLines = result.issues.map(i => `line ${i.line}: ${i.message} (${i.rule})`);
    const why = [...conditionLines, ...issueLines].join('\n').slice(0, 3000);
    return { ok: false, source: 'sonarqube', why };
  }

  return { ok: true, source: 'sonarqube', why: 'Quality gate passed' };
}

async function mergeStep(parts: LiveStepsParts, input: { file: string; pull: PublishResult }): Promise<{ commit: string }> {
  return { commit: await parts.pulls.merge(input.pull.number, input.pull.commit) };
}

export function createLiveSteps(parts: LiveStepsParts): CrewSteps {
  return {
    claim: (file) => claimStep(parts, file),
    baseline: (input) => baselineStep(parts, input),
    migrate: (input) => migrateStep(parts, input),
    prove: (input) => proveStep(parts, input),
    publish: (input) => publishStep(parts, input),
    gate: (input) => gateStep(parts, input),
    merge: (input) => mergeStep(parts, input)
  };
}
