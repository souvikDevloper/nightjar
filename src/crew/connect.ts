import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { FileOmegaDurableTaskJournalStore } from '@future-agi/omega-core';
import { CheckpointStore } from '../checkpoint.ts';
import type { Config } from '../config.ts';
import { runOrThrow } from '../forge/command.ts';
import type { RunFunction } from '../forge/command.ts';
import { defaultRun } from '../forge/command.ts';
import { askAgainWhenSilent } from '../forge/automatic.ts';
import { TargetRepo } from '../forge/git.ts';
import { PullRequests } from '../forge/github.ts';
import { createScanner } from '../forge/scanner.ts';
import { createSonar } from '../forge/sonar.ts';
import { appendEntry } from '../ledger.ts';
import type { BaseEntry } from '../ledger.ts';
import { acquireLock } from '../lock.ts';
import { runShift } from '../night.ts';
import { runCommand } from '../proof/run-command.ts';
import { runJest, runVitest } from '../proof/test-runners.ts';
import { createCrewModel, scepticSpec, scoutSpec } from './agents.ts';
import { NightBudget } from './budget.ts';
import { stopLeftovers } from './leftovers.ts';
import { createLiveSteps } from './live-steps.ts';
import { clearCheckpoint, runFile } from './run-file.ts';
import { TirionWorker } from './tirion.ts';
import type { CrewSteps } from './types.ts';

const MIGRATED_LIST = 'scripts/vitest/migrated.json';
const TIRION_TIMEOUT_SECONDS = 900;
/** A shift stops while there is still enough money to finish a file properly. */
const RESERVE_USD = 0.3;
const DETAIL_LENGTH = 1500;

const PRICES_PER_MILLION: Record<string, { input: number; output: number }> = {
  'zai.glm-5': { input: 1, output: 3.2 },
  'qwen.qwen3-coder-next': { input: 0.5, output: 1.2 },
};

/** Test files still on Jest, smallest first, so a night starts with quick wins. */
export function listQueue(options: { sizes: Map<string, number>; migrated: string[] }): string[] {
  const { sizes, migrated } = options;
  return [...sizes]
    .filter(([file]) => /^src\/.*\.test\.tsx?$/.test(file) && !migrated.includes(file))
    .sort(([fileA, sizeA], [fileB, sizeB]) => sizeA - sizeB || fileA.localeCompare(fileB))
    .map(([file]) => file);
}

/** Reads `git ls-tree -r -l -z`: "<mode> blob <sha> <size>\t<path>" for each file. */
export function parseTree(output: string): Map<string, number> {
  const sizes = new Map<string, number>();
  for (const line of output.split('\0')) {
    const match = /^\d+ blob [0-9a-f]+ +(\d+)\t(.+)$/s.exec(line);
    if (match) sizes.set(match[2], Number(match[1]));
  }
  return sizes;
}

export function createLint(targetDir: string, run: typeof runCommand = runCommand) {
  return async (file: string): Promise<{ ok: boolean; detail: string }> => {
    for (const [tool, ...args] of [['eslint', file], ['prettier', '--check', file]]) {
      const command = join(targetDir, 'node_modules/.bin', tool);
      const result = await run(command, args, { cwd: targetDir, timeoutMs: 120_000 });
      if (result.exitCode !== 0) {
        const output = `${result.stdout}\n${result.stderr}`.replaceAll(`${targetDir}/`, '').trim();
        return { ok: false, detail: `${tool}: ${output.slice(-DETAIL_LENGTH)}` };
      }
    }
    return { ok: true, detail: 'eslint and prettier have no complaints' };
  };
}

function priceOf(model: string): { input: number; output: number } {
  const price = PRICES_PER_MILLION[model];
  if (!price) throw new Error(`No price is known for ${model}; add it to src/crew/connect.ts`);
  return price;
}

interface Secrets {
  tirionModel: string;
  agentModel: string;
  sonarToken: string;
  sonarOrg: string;
  sonarProjectKey: string;
}

/** All missing settings in one message, by the names a person has to set. */
export function requireSettings(config: Config): Secrets {
  const { tirionModel = '', agentModel = '', sonarToken = '', sonarOrg = '', sonarProjectKey = '' } = config;
  const settings = {
    NIGHTJAR_TIRION_MODEL: tirionModel,
    NIGHTJAR_AGENT_MODEL: agentModel,
    SONAR_TOKEN: sonarToken,
    SONAR_ORG: sonarOrg,
    SONAR_PROJECT_KEY: sonarProjectKey,
  };
  const missing = Object.entries(settings).filter(([, value]) => value === '').map(([name]) => name);
  if (missing.length > 0) throw new Error(`Please set ${missing.join(', ')}`);
  return { tirionModel, agentModel, sonarToken, sonarOrg, sonarProjectKey };
}

function promptsDirOf(runsDir: string): string {
  return resolve(runsDir, 'prompts');
}

function createSonarClient({ sonarToken: token, sonarProjectKey: projectKey }: Secrets) {
  return createSonar({ projectKey, token, fetch, sleep: (ms) => delay(ms), now: Date.now });
}

/** Either SonarQube Cloud scans by itself, or the crew scans; the project's own setting decides. */
function createGate(secrets: Secrets, pulls: PullRequests, automatic: boolean) {
  const { sonarToken: token, sonarOrg: organization, sonarProjectKey: projectKey } = secrets;
  const { waitForGate } = createSonarClient(secrets);
  if (automatic) {
    return { scan: async () => {}, waitForGate: askAgainWhenSilent(waitForGate, (number) => pulls.reopen(number)) };
  }
  const scannerPath = resolve(import.meta.dirname, '../../node_modules/.bin/sonar-scanner-npm');
  return { scan: createScanner({ organization, projectKey, token, scannerPath }), waitForGate };
}

export function createSteps(config: Config, secrets: Secrets, repo: TargetRepo, budget: NightBudget, automatic: boolean): CrewSteps {
  const { targetDir, baseBranch, runsDir } = config;
  const { tirionModel } = secrets;
  const promptsDir = promptsDirOf(runsDir);
  mkdirSync(promptsDir, { recursive: true });
  const pulls = new PullRequests(config.targetRepo);
  return createLiveSteps({
    repo,
    pulls,
    ...createGate(secrets, pulls, automatic),
    tirion: new TirionWorker({
      command: 'tirion',
      provider: config.providerProfile,
      model: tirionModel,
      price: priceOf(tirionModel),
      timeoutSeconds: TIRION_TIMEOUT_SECONDS,
      workDir: promptsDir,
    }),
    budget,
    targetDir,
    baseBranch,
    journalPath: resolve(runsDir, 'journal.json'),
    runJest,
    runVitest,
    lint: createLint(targetDir),
  });
}

/** Someone's unsaved work must never be reset away; what a killed run left behind may be. */
async function refuseUnsavedWork(repo: TargetRepo, runsDir: string): Promise<void> {
  const leftBehind = existsSync(join(runsDir, 'journal.json')) || readdirSync(join(runsDir, 'checkpoints')).length > 0;
  const files = leftBehind ? [] : await repo.uncommittedFiles();
  if (files.length > 0) throw new Error(`The target has uncommitted changes: ${files.slice(0, 5).join(', ')}`);
}

async function findFiles(targetDir: string, repo: TargetRepo, run: RunFunction = defaultRun): Promise<string[]> {
  const commit = await repo.fetchBase();
  const command = { command: 'git', args: ['ls-tree', '-r', '-l', '-z', commit, 'src'], cwd: targetDir };
  const tree = await runOrThrow('list the test files', command, run);
  const migrated: unknown = JSON.parse((await repo.readAt(commit, MIGRATED_LIST)) ?? '[]');
  if (!Array.isArray(migrated)) throw new Error(`${MIGRATED_LIST} must hold a list`);
  return listQueue({ sizes: parseTree(tree.stdout), migrated });
}

async function sleepUntilStopped(ms: number, signal?: AbortSignal): Promise<void> {
  try {
    await delay(ms, undefined, { signal });
  } catch (error) {
    if (!signal?.aborted) throw error;
  }
}

/** Builds the real crew from the settings and runs one shift. Only one shift can use a runs folder. */
export async function startShift(config: Config, options: { files?: string[]; signal: AbortSignal }) {
  const secrets = requireSettings(config);
  const { runsDir, targetDir, maxUsd, maxRepairs, secondsPerFile } = config;
  const ledgerPath = join(runsDir, 'ledger.jsonl');
  const checkpoints = new CheckpointStore(join(runsDir, 'checkpoints'));
  const journal = new FileOmegaDurableTaskJournalStore(join(runsDir, 'tool-journal.jsonl'));
  const release = acquireLock(join(runsDir, 'shift.lock'));
  try {
    const record = (entry: BaseEntry): void => appendEntry(ledgerPath, entry);
    const budget = new NightBudget(join(runsDir, 'budget.json'), maxUsd, record);
    const repo = new TargetRepo(targetDir, config.baseBranch);
    stopLeftovers(promptsDirOf(runsDir));
    await refuseUnsavedWork(repo, runsDir);
    const { agentModel } = secrets;
    const model = createCrewModel({
      modelId: agentModel,
      region: config.awsRegion,
      profile: config.awsProfile,
      price: priceOf(agentModel),
      onSpend: (usd) => budget.add(usd, 'omega'),
    });
    const automatic = await createSonarClient(secrets).usesAutomaticAnalysis();
    const steps = createSteps(config, secrets, repo, budget, automatic);
    const agents = { scout: scoutSpec(agentModel), sceptic: scepticSpec(agentModel) };
    return await runShift({
      files: options.files ?? (await findFiles(targetDir, repo)),
      runFile: (file) => runFile({ file, steps, model, agents, checkpoints, journal, record, maxRepairs }),
      clearCheckpoint: (file) => clearCheckpoint(checkpoints, file),
      hasCheckpoint: (file) => checkpoints.load(file) !== null,
      budget,
      maxUsd,
      ledgerPath,
      reserveUsd: RESERVE_USD,
      sleep: sleepUntilStopped,
      signal: options.signal,
      baseCommit: () => repo.fetchBase(),
      secondsPerFile,
    });
  } finally {
    release();
  }
}
