import { execFileSync } from 'node:child_process';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { branchFor, createLiveSteps } from '../src/crew/live-steps.ts';
import type { LiveStepsParts } from '../src/crew/live-steps.ts';
import { TirionError } from '../src/crew/tirion.ts';
import { RetryableError } from '../src/crew/types.ts';
import { TargetRepo } from '../src/forge/git.ts';
import type { TestRun } from '../src/proof/types.ts';

const TEST_FILE = 'src/__tests__/isBig.test.ts';
const SOURCE_FILE = 'src/isBig.ts';
const LIST = 'scripts/vitest/migrated.json';
const SOURCE = 'export function isBig(n: number) {\n  return n > 10;\n}\n';
const JEST_TEST = "import { isBig } from '../isBig';\n\ntest('big', () => {\n  expect(isBig(11)).toBe(true);\n  expect(isBig(10)).toBe(false);\n});\n";
const VITEST_TEST = `import { expect, test } from 'vitest';\n\n${JEST_TEST}`;
const dirs: string[] = [];

after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

/** A clone with a real origin, one source file and its Jest test. */
function createClone(): { root: string; targetDir: string; base: string } {
  const root = mkdtempSync(join(tmpdir(), 'nightjar-live-'));
  dirs.push(root);
  const targetDir = join(root, 'target');
  git(root, 'init', '--bare', '-b', 'master', 'origin.git');
  git(root, 'clone', join(root, 'origin.git'), 'target');
  git(targetDir, 'config', 'user.name', 'Test');
  git(targetDir, 'config', 'user.email', 'test@example.test');
  mkdirSync(join(targetDir, 'src/__tests__'), { recursive: true });
  mkdirSync(join(targetDir, 'scripts/vitest'), { recursive: true });
  writeFileSync(join(targetDir, SOURCE_FILE), SOURCE);
  writeFileSync(join(targetDir, TEST_FILE), JEST_TEST);
  writeFileSync(join(targetDir, LIST), '[]\n');
  git(targetDir, 'add', '.');
  git(targetDir, 'commit', '-m', 'first');
  git(targetDir, 'branch', '-M', 'master');
  git(targetDir, 'push', 'origin', 'master');
  return { root, targetDir, base: git(targetDir, 'rev-parse', 'HEAD') };
}

/** Runs the "test" by looking at the source file, so planted bugs in it are really noticed. */
function runTests(targetDir: string): { run: TestRun; timedOut: boolean } {
  const passed = readFileSync(join(targetDir, SOURCE_FILE), 'utf8') === SOURCE;
  return { run: { tests: [{ name: 'big', status: passed ? 'passed' : 'failed' }] }, timedOut: false };
}

function setUp(overrides: Partial<LiveStepsParts> = {}) {
  const { root, targetDir, base } = createClone();
  const spent: number[] = [];
  const bodies: string[] = [];
  const parts: LiveStepsParts = {
    repo: new TargetRepo(targetDir, 'master'),
    pulls: {
      ensure: async ({ body }) => {
        bodies.push(body);
        return { number: 7, url: 'https://example.test/pull/7', state: 'OPEN', headCommit: '', mergeCommit: null };
      },
      merge: async () => 'merged',
    },
    tirion: {
      migrate: async () => {
        writeFileSync(join(targetDir, TEST_FILE), VITEST_TEST);
        writeFileSync(join(targetDir, LIST), `${JSON.stringify([TEST_FILE])}\n`);
        return { summary: 'moved', usd: 0.2, sessionId: 's' };
      },
    },
    waitForGate: async () => ({ status: 'passed', conditions: [], issues: [], url: '' }),
    scan: async () => {},
    budget: { add: (usd) => spent.push(usd) },
    targetDir,
    baseBranch: 'master',
    journalPath: join(root, 'journal.json'),
    runJest: async () => ({ ...runTests(targetDir), coverage: [{ file: SOURCE_FILE, coveredLines: [1, 2] }] }),
    runVitest: async () => runTests(targetDir),
    lint: async () => ({ ok: true, detail: 'clean' }),
    ...overrides,
  };
  return { steps: createLiveSteps(parts), parts, targetDir, base, spent, bodies };
}

const firstTry = { file: TEST_FILE, previous: null, brief: 'a brief', repairNote: null };

test('branch names are readable and never shared', () => {
  assert.match(branchFor('src/__tests__/useForm/reset.test.tsx'), /^nightjar\/useform-reset-[0-9a-f]{6}$/);
  assert.notEqual(branchFor('src/__tests__/a-b.test.ts'), branchFor('src/__tests__/a/b.test.ts'));
});

test('takes a file from claim to merge', async () => {
  const { steps, targetDir, base, spent, bodies } = setUp();
  const claim = await steps.claim(TEST_FILE);
  assert.deepEqual(claim, { file: TEST_FILE, baseCommit: base, source: JEST_TEST });

  const baseline = await steps.baseline({ file: TEST_FILE, baseCommit: base });
  assert.equal(baseline.expectCount, 2);
  assert.ok(baseline.mutants.length > 0 && baseline.mutants.every((result) => result.caught));

  const moved = await steps.migrate({ ...firstTry, baseCommit: base });
  assert.equal(moved.attempt, 1);
  assert.deepEqual(spent, [0.2]);
  assert.equal(git(targetDir, 'log', '-1', '--format=%s'), 'test: move isBig.test.ts to Vitest');

  const proof = await steps.prove({ file: TEST_FILE, baseCommit: base, commit: moved.commit, baseline });
  assert.equal(proof.ok, true, proof.why);
  assert.equal(proof.bugsCaught, baseline.mutants.length);
  assert.deepEqual(proof.proof.checks.map((check) => check.name), [
    'only-this-file', 'same-assertions', 'lint', 'same-tests', 'same-bugs',
  ]);

  const pull = await steps.publish({ file: TEST_FILE, commit: moved.commit, baseline, proof: proof.proof, attempt: 2 });
  assert.equal(git(targetDir, 'ls-remote', 'origin', branchFor(TEST_FILE)).split('\t')[0], moved.commit);
  assert.match(bodies[0], /\| same-tests \| passed \|/);
  assert.match(bodies[0], /1 repair after review/);
  assert.equal((await steps.gate({ file: TEST_FILE, pull })).ok, true);
  assert.deepEqual(await steps.merge({ file: TEST_FILE, pull }), { commit: 'merged' });
});

test('every step cleans up what a killed run left behind', async () => {
  const { steps, parts, targetDir, base } = setUp();
  const baseline = await steps.baseline({ file: TEST_FILE, baseCommit: base });
  const { commit } = await steps.migrate({ ...firstTry, baseCommit: base });
  const pull = { number: 7, url: '', commit };
  const proof = { ok: true, checks: [] };
  const again = {
    claim: () => steps.claim(TEST_FILE),
    baseline: () => steps.baseline({ file: TEST_FILE, baseCommit: base }),
    migrate: () => steps.migrate({ ...firstTry, baseCommit: base }),
    prove: () => steps.prove({ file: TEST_FILE, baseCommit: base, commit, baseline }),
    publish: () => steps.publish({ file: TEST_FILE, commit, baseline, proof, attempt: 1 }),
    gate: () => steps.gate({ file: TEST_FILE, pull }),
  };
  for (const [name, run] of Object.entries(again)) {
    writeFileSync(join(targetDir, SOURCE_FILE), SOURCE.replace('>', '>='));
    writeFileSync(parts.journalPath, JSON.stringify({ file: SOURCE_FILE, original: SOURCE }));
    writeFileSync(join(targetDir, 'left-over.txt'), 'x');
    await run();
    assert.equal(git(targetDir, 'status', '--porcelain'), '', name);
    assert.equal(readFileSync(join(targetDir, SOURCE_FILE), 'utf8'), SOURCE, name);
  }
});

test('a repair starts from the previous attempt', async () => {
  const { steps, targetDir, base } = setUp();
  const first = await steps.migrate({ ...firstTry, baseCommit: base });
  const second = await steps.migrate({ ...firstTry, baseCommit: base, previous: first, repairNote: 'fix it' });
  assert.equal(second.attempt, 2);
  assert.equal(second.commit, first.commit, 'nothing changed, so there is nothing to commit');
  assert.equal(git(targetDir, 'rev-parse', 'HEAD~1'), base);
});

test('counts what Tirion cost, also when it fails with nothing done', async () => {
  const { steps, spent, base } = setUp({
    tirion: {
      migrate: async () => {
        throw new TirionError('no', 0.05);
      },
    },
  });
  await assert.rejects(steps.migrate({ ...firstTry, baseCommit: base }), /no/);
  assert.deepEqual(spent, [0.05]);
});

test('lets the proof judge work that Tirion finished before it ran out of requests', async () => {
  let targetDir = '';
  const world = setUp({
    tirion: {
      migrate: async () => {
        writeFileSync(join(targetDir, TEST_FILE), VITEST_TEST);
        writeFileSync(join(targetDir, LIST), `${JSON.stringify([TEST_FILE])}\n`);
        throw new TirionError('request limit reached', 0.3);
      },
    },
  });
  ({ targetDir } = world);
  const { steps, spent, base } = world;
  const baseline = await steps.baseline({ file: TEST_FILE, baseCommit: base });
  const moved = await steps.migrate({ ...firstTry, baseCommit: base });
  assert.deepEqual(spent, [0.3]);
  assert.match(moved.summary, /ended early: request limit reached/);
  assert.equal((await steps.prove({ file: TEST_FILE, baseCommit: base, commit: moved.commit, baseline })).ok, true);
});

test('refuses a move that edits another file or forgets the list', async () => {
  const { steps, targetDir, base } = setUp({
    tirion: { migrate: async () => ({ summary: '', usd: 0, sessionId: 's' }) },
  });
  const baseline = await steps.baseline({ file: TEST_FILE, baseCommit: base });
  git(targetDir, 'checkout', '-B', 'wrong', base);
  writeFileSync(join(targetDir, SOURCE_FILE), `${SOURCE}// edited\n`);
  git(targetDir, 'commit', '-am', 'edit the source');
  const commit = git(targetDir, 'rev-parse', 'HEAD');
  const { ok, why, proof } = await steps.prove({ file: TEST_FILE, baseCommit: base, commit, baseline });
  assert.equal(ok, false);
  assert.match(why, /^only-this-file: .*isBig\.ts/m);
  assert.match(why, /migrated\.json must add exactly testFile/);
  assert.doesNotMatch(why, /same-bugs/);
  assert.equal(proof.checks.at(-1)?.detail, 'not run, because an earlier check failed');
});

test('says why SonarQube refused, and waits when it does not answer', async () => {
  const pull = (commit: string) => ({ file: TEST_FILE, pull: { number: 7, url: '', commit } });
  const refused = setUp({
    waitForGate: async () => ({
      status: 'failed',
      conditions: [{ metric: 'new_violations', actual: '1', threshold: '0' }],
      issues: [{ rule: 'S100', severity: 'MAJOR', line: 4, message: 'Bad name' }],
      url: '',
    }),
  });
  const verdict = await refused.steps.gate(pull(refused.base));
  assert.equal(verdict.why, 'new_violations is 1, the limit is 0\nline 4: Bad name (S100)');
  const silent = setUp({ waitForGate: async () => ({ status: 'timed-out', conditions: [], issues: [], url: '' }) });
  await assert.rejects(silent.steps.gate(pull(silent.base)), RetryableError);
});

test('does not start from a Jest test that already fails', async () => {
  const { steps, base } = setUp({
    runJest: async () => ({ run: { tests: [{ name: 'big', status: 'failed' }] }, timedOut: false }),
  });
  await assert.rejects(steps.baseline({ file: TEST_FILE, baseCommit: base }), /Jest fails before any change: big/);
});
