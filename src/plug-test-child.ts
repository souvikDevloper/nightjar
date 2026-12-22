/** The crew that plug-test.ts kills: real workflow, checkpoints and log, made-up steps. */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FileOmegaDurableTaskJournalStore } from '@future-agi/omega-core';
import { liveOrScripted } from '@future-agi/omega-core/testing';
import { CheckpointStore } from './checkpoint.ts';
import { NightBudget } from './crew/budget.ts';
import { runFile } from './crew/run-file.ts';
import type { CrewSteps } from './crew/types.ts';
import { appendEntry } from './ledger.ts';
import type { BaseEntry } from './ledger.ts';
import { runShift } from './night.ts';

const dir = process.env.PLUG_TEST_DIR;
if (!dir) throw new Error('PLUG_TEST_DIR required');

const stepsLog = join(dir, 'steps.log');
const ledgerPath = join(dir, 'ledger.jsonl');
const budgetPath = join(dir, 'budget.json');
const checkpointDir = join(dir, 'checkpoints');

mkdirSync(checkpointDir, { recursive: true });

const logStep = (step: string): void => appendFileSync(stepsLog, step + '\n');

/** Leaves time to be killed after publish is done and before Omega's checkpoint of it is on disk. */
class SlowCheckpoints extends CheckpointStore {
  override save<T>(key: string, value: T): void {
    const lines = existsSync(stepsLog) ? readFileSync(stepsLog, 'utf8').trimEnd().split('\n') : [];
    if (lines.at(-1) === 'done beta.test.ts publish') {
      logStep('unsaved beta.test.ts publish');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    }
    super.save(key, value);
  }
}

const files = ['alpha.test.ts', 'beta.test.ts', 'gamma.test.ts'];

const scriptedTurns = Array(30).fill(null).map(() => ({ content: 'work' }));
const model = liveOrScripted({ scripted: { id: 'test', turns: scriptedTurns } });

/** A made-up step: says when it starts and when it is done, with some time in between to be killed in. */
function step<Input, Output>(name: string, fileOf: (input: Input) => string, output: (file: string) => Output) {
  return async (input: Input): Promise<Output> => {
    const file = fileOf(input);
    logStep(`start ${file} ${name}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
    logStep(`done ${file} ${name}`);
    return output(file);
  };
}

const byFile = (input: { file: string }): string => input.file;
const steps: CrewSteps = {
  claim: step('claim', (file: string) => file, (file) => ({ file, baseCommit: 'base', source: 'source' })),
  baseline: step('baseline', byFile, (file) => ({ file, expectCount: 1, mutants: [], run: { tests: [] } })),
  migrate: step('migrate', byFile, () => ({ commit: 'commit', attempt: 1, summary: 'done', usd: 0.01 })),
  prove: step('prove', byFile, () => ({
    ok: true, source: 'proof', why: '', proof: { ok: true, checks: [] }, bugsCaught: 0, rewrittenLines: 0,
  })),
  publish: step('publish', byFile, () => ({ number: 1, url: 'https://example.com/pull/1', commit: 'commit' })),
  gate: step('gate', byFile, () => ({ ok: true, source: 'sonarqube', why: '' })),
  merge: step('merge', byFile, () => ({ commit: 'merged-commit' })),
};

const scoutAgent = { id: 'scout', name: 'Scout', instructions: 'test', model: 'test', tools: [] };
const scepticAgent = { id: 'sceptic', name: 'Sceptic', instructions: 'test', model: 'test', tools: [] };

const checkpoints = new SlowCheckpoints(checkpointDir);
const journal = new FileOmegaDurableTaskJournalStore(join(dir, 'tool-journal.jsonl'));

const record = (entry: BaseEntry): void => appendEntry(ledgerPath, entry);

const budget = new NightBudget(budgetPath, 100, record);

await runShift({
  files,
  runFile: async (file: string) => {
    return runFile({
      file,
      steps,
      model,
      agents: { scout: scoutAgent, sceptic: scepticAgent },
      checkpoints,
      journal,
      maxRepairs: 2,
      record,
    });
  },
  clearCheckpoint: async (file: string) => {
    logStep(`clearing ${file}`);
    await new Promise(r => setTimeout(r, 300));
    checkpoints.remove(file);
  },
  hasCheckpoint: (file: string) => checkpoints.load(file) !== null,
  budget,
  maxUsd: 100,
  ledgerPath,
  reserveUsd: 0,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  baseCommit: async () => 'base',
});

logStep('complete');
