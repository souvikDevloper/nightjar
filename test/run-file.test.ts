import { spawn } from 'node:child_process';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileOmegaDurableTaskJournalStore } from '@future-agi/omega-core';
import { liveOrScripted } from '@future-agi/omega-core/testing';
import { CheckpointStore } from '../src/checkpoint.ts';
import { clearCheckpoint, runFile } from '../src/crew/run-file.ts';
import { RetryableError } from '../src/crew/types.ts';
import type { CrewSteps, FileOutcome, MigrateInput } from '../src/crew/types.ts';
import type { BaseEntry } from '../src/ledger.ts';

const file = 'src/__tests__/example.test.ts';
const dirs: string[] = [];
const agent = (id: string) => ({ id, name: id, instructions: id, model: 'test', tools: [] });

function fakeSteps(log: (step: string) => void, overrides: Partial<CrewSteps>): CrewSteps {
  const steps: CrewSteps = {
    claim: async () => ({ file, baseCommit: 'base', source: 'test("a", () => {})' }),
    baseline: async () => ({
      file,
      expectCount: 1,
      mutants: [],
      run: { tests: [{ name: 'a', status: 'passed' }, { name: 'b', status: 'passed' }] },
    }),
    migrate: async ({ previous }) => {
      const attempt = (previous?.attempt ?? 0) + 1;
      return { commit: `commit-${attempt}`, attempt, summary: 'moved', usd: 0.1 };
    },
    prove: async () => ({ ok: true, source: 'proof', why: '', proof: { ok: true, checks: [] }, bugsCaught: 3, rewrittenLines: 0 }),
    publish: async ({ commit }) => ({ number: 7, url: 'https://example.test/pull/7', commit }),
    gate: async () => ({ ok: true, source: 'sonarqube', why: '' }),
    merge: async () => ({ commit: 'merged' }),
    ...overrides,
  };
  const logged = <I, O>(name: string, step: (input: I) => Promise<O>) => async (input: I): Promise<O> => {
    const result = await step(input);
    log(name);
    return result;
  };
  return {
    claim: logged('claim', steps.claim),
    baseline: logged('baseline', steps.baseline),
    migrate: logged('migrate', steps.migrate),
    prove: logged('prove', steps.prove),
    publish: logged('publish', steps.publish),
    gate: logged('gate', steps.gate),
    merge: logged('merge', steps.merge),
  };
}

interface CrewOptions {
  dir?: string;
  log?: (step: string) => void;
}

function crew(overrides: Partial<CrewSteps> = {}, options: CrewOptions = {}) {
  const dir = options.dir ?? mkdtempSync(join(tmpdir(), 'nightjar-run-'));
  dirs.push(dir);
  const finished: string[] = [];
  const entries: BaseEntry[] = [];
  const checkpoints = new CheckpointStore(dir);
  const journal = new FileOmegaDurableTaskJournalStore(join(dir, 'tool-journal.jsonl'));
  const turns = Array(8).fill(() => ({ content: 'a note' }));
  const model = liveOrScripted({ scripted: { id: 'test', turns }, maxCalls: 8 });
  const steps = fakeSteps(options.log ?? ((step) => finished.push(step)), overrides);
  const run = (): Promise<FileOutcome> => runFile({
    file,
    steps,
    model,
    agents: { scout: agent('scout'), sceptic: agent('sceptic') },
    checkpoints,
    journal,
    maxRepairs: 2,
    record: (entry) => entries.push(entry),
  });
  return { run, finished, entries, checkpoints };
}

/** Child mode for the SIGKILL test: hangs in migrate until the parent kills it. */
const childDir = process.env.NIGHTJAR_TEST_CHILD;
if (childDir) {
  const log = (step: string) => appendFileSync(join(childDir, 'steps.log'), `${step}\n`);
  const hang = () => new Promise<never>(() => {
    log('hanging');
    setInterval(() => {}, 1000);
  });
  await crew({ migrate: hang }, { dir: childDir, log }).run();
}

after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

test('merges a file that passes the first time', async () => {
  const { run, finished, entries } = crew();
  assert.deepEqual(await run(), {
    status: 'merged',
    file,
    prUrl: 'https://example.test/pull/7',
    commit: 'merged',
    tests: 2,
    bugsCaught: 3, rewrittenLines: 0,
    repairs: 0,
  });
  assert.deepEqual(finished, ['claim', 'baseline', 'migrate', 'prove', 'publish', 'gate', 'merge']);
  const started = entries.flatMap((entry) => (entry.type === 'step.started' ? [entry.step] : []));
  assert.deepEqual(started, ['claim', 'baseline', 'brief', 'migrate', 'prove', 'publish', 'gate', 'merge']);
});

for (const source of ['proof', 'sonarqube'] as const) {
  test(`repairs once when ${source} says no, starting from the previous attempt`, async () => {
    const seen: MigrateInput[] = [];
    let refusals = 1;
    const verdict = () => {
      const ok = refusals === 0;
      refusals = 0;
      return { ok, source, why: ok ? '' : 'b fails\nmore' };
    };
    const refuse: Partial<CrewSteps> = source === 'proof'
      ? { prove: async () => ({ ...verdict(), proof: { ok: true, checks: [] }, bugsCaught: 1, rewrittenLines: 0 }) }
      : { gate: async () => verdict() };
    const { run, entries } = crew({
      migrate: async (input) => {
        seen.push(input);
        const attempt = (input.previous?.attempt ?? 0) + 1;
        return { commit: `commit-${attempt}`, attempt, summary: 'moved', usd: 0 };
      },
      ...refuse,
    });
    const outcome = await run();
    assert.equal(outcome.status, 'merged');
    assert.equal(outcome.repairs, 1);
    assert.equal(seen[0].previous, null);
    assert.equal(seen[0].repairNote, null);
    assert.equal(seen[1].previous?.commit, 'commit-1');
    assert.equal(seen[1].repairNote, 'a note');
    assert.deepEqual(entries.filter((entry) => entry.type === 'repair.requested'), [
      { type: 'repair.requested', file, source, reason: 'b fails more' },
    ]);
  });
}

test('parks a file when its repairs run out, and never publishes it', async () => {
  const { run, finished } = crew({
    prove: async () => ({ ok: false, source: 'proof', why: 'b fails', proof: { ok: false, checks: [] }, bugsCaught: 0, rewrittenLines: 0 }),
  });
  assert.deepEqual(await run(), { status: 'parked', file, cause: 'proof', reason: 'b fails', repairs: 2 });
  assert.equal(finished.filter((step) => step === 'migrate').length, 3);
  assert.ok(!finished.includes('publish'));
});

test('parks a file whose step fails for good', async () => {
  const { run } = crew({
    baseline: async () => {
      throw new Error('Jest fails before any change\ndetails');
    },
  });
  const reason = 'Jest fails before any change';
  assert.deepEqual(await run(), { status: 'parked', file, cause: 'error', reason, repairs: 0 });
});

test('a temporary fault is thrown, and the next call repeats only that step', async () => {
  const faults = [new RetryableError('SonarQube is slow'), new Error('connect ECONNRESET')];
  const { run, finished, checkpoints } = crew({
    gate: async () => {
      const fault = faults.shift();
      if (fault) throw fault;
      return { ok: true, source: 'sonarqube', why: '' };
    },
  });
  await assert.rejects(run, RetryableError);
  await assert.rejects(run, RetryableError);
  assert.equal((await run()).status, 'merged');
  assert.deepEqual(finished, ['claim', 'baseline', 'migrate', 'prove', 'publish', 'gate', 'merge']);
  clearCheckpoint(checkpoints, file);
  assert.equal(checkpoints.load(file), null);
});

test('after SIGKILL in the middle of migrate, finished steps do not run again', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nightjar-kill-'));
  const log = join(dir, 'steps.log');
  appendFileSync(log, '');
  const env = { ...process.env, NIGHTJAR_TEST_CHILD: dir };
  const child = spawn(process.execPath, [import.meta.filename], { env, stdio: 'ignore' });
  const closed = new Promise((resolve) => child.on('close', resolve));
  while (!readFileSync(log, 'utf8').includes('hanging')) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  child.kill('SIGKILL');
  await closed;
  assert.equal(readFileSync(log, 'utf8'), 'claim\nbaseline\nhanging\n');

  const { run, finished, entries } = crew({}, { dir });
  assert.equal((await run()).status, 'merged');
  assert.deepEqual(finished, ['migrate', 'prove', 'publish', 'gate', 'merge']);
  assert.ok(!entries.some((entry) => entry.type === 'step.started' && entry.step === 'brief'));
});

test('does not repeat a finished step whose checkpoint was lost', async () => {
  let busy = true;
  const { run, finished, checkpoints } = crew({
    gate: async () => {
      if (busy) throw new RetryableError('SonarQube is busy');
      return { ok: true, source: 'sonarqube', why: '' };
    },
  });
  const save = checkpoints.save.bind(checkpoints);
  checkpoints.save = (key, value) => {
    if (!finished.includes('publish')) save(key, value);
  };
  await assert.rejects(run(), RetryableError);
  assert.equal(finished.at(-1), 'publish');
  checkpoints.save = save;
  busy = false;
  assert.equal((await run()).status, 'merged');
  assert.deepEqual(finished, ['claim', 'baseline', 'migrate', 'prove', 'publish', 'gate', 'merge']);
});
