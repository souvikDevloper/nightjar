import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readEntries } from './ledger.ts';
import type { LedgerEntry } from './ledger.ts';

const MAX_WAIT_MS = 60_000;
const FILES = ['alpha.test.ts', 'beta.test.ts', 'gamma.test.ts'];

/**
 * The four moments: while Tirion edits, while SonarQube decides, after a step is done but before its
 * checkpoint is on disk (only Omega's tool journal knows about it), and just after a merge was logged.
 */
const MOMENTS = [
  { label: 'in migrate', line: 'start beta.test.ts migrate' },
  { label: 'in gate', line: 'start beta.test.ts gate' },
  { label: 'through with publish, but its checkpoint was not saved yet', line: 'unsaved beta.test.ts publish' },
  { label: 'merged, with its checkpoint not cleared yet', line: 'clearing beta.test.ts' },
];

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function readLines(path: string): string[] {
  return existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : [];
}

function startCrew(dir: string): ChildProcess {
  const script = join(import.meta.dirname, 'plug-test-child.ts');
  return spawn(process.execPath, [script], { env: { ...process.env, PLUG_TEST_DIR: dir }, stdio: 'ignore' });
}

/** Ends with the exit code, or null when the process was killed. */
function ended(child: ChildProcess): Promise<number | null> {
  return new Promise((resolve) => child.on('close', resolve));
}

async function waitForLine(path: string, line: string): Promise<void> {
  const deadline = Date.now() + MAX_WAIT_MS;
  while (!readLines(path).includes(line)) {
    if (Date.now() > deadline) throw new Error(`never saw "${line}"`);
    await pause(20);
  }
}

function findProblems(steps: string[], entries: LedgerEntry[], exitCode: number | null): string[] {
  const problems: string[] = [];
  const done = steps.filter((line) => line.startsWith('done '));
  const repeated = done.filter((line, i) => done.indexOf(line) !== i);
  if (repeated.length > 0) problems.push(`finished steps ran again: ${repeated.join(', ')}`);
  if (done.length !== FILES.length * 7) problems.push(`expected ${FILES.length * 7} finished steps, found ${done.length}`);
  for (const file of FILES) {
    const merges = entries.filter((entry) => entry.type === 'file.merged' && entry.file === file).length;
    if (merges !== 1) problems.push(`${file} was merged ${merges} times`);
  }
  for (const type of ['shift.started', 'shift.resumed']) {
    const count = entries.filter((entry) => entry.type === type).length;
    if (count !== 1) problems.push(`the log has ${count} ${type} entries`);
  }
  if (exitCode !== 0) problems.push(`the second run ended with exit code ${exitCode}`);
  return problems;
}

async function pullThePlug(moment: { label: string; line: string }): Promise<boolean> {
  const dir = mkdtempSync(join(tmpdir(), 'nightjar-plug-'));
  const log = join(dir, 'steps.log');
  try {
    const first = startCrew(dir);
    const firstEnd = ended(first);
    await waitForLine(log, moment.line);
    first.kill('SIGKILL');
    await firstEnd;
    const before = readLines(log);

    const second = startCrew(dir);
    const timer = setTimeout(() => second.kill('SIGKILL'), MAX_WAIT_MS);
    const exitCode = await ended(second);
    clearTimeout(timer);

    const after = readLines(log);
    const finished = before.filter((line) => line.startsWith('done ')).map((line) => line.slice(5));
    const next = after.slice(before.length).find((line) => line.startsWith('start '));
    const problems = findProblems(after, readEntries(join(dir, 'ledger.jsonl')), exitCode);
    console.log(`Pulled the plug while beta.test.ts was ${moment.label}.`);
    console.log(`  Finished before: ${finished.join(', ')}`);
    console.log(`  Carried on with: ${next?.slice(6) ?? 'nothing'}`);
    console.log(problems.length === 0
      ? '  PASS: no finished step ran again, and all three files were merged once.\n'
      : `  FAIL: ${problems.join('; ')}\n`);
    return problems.length === 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function runPlugTest(): Promise<boolean> {
  console.log('A rehearsal: the workflow, the log and the checkpoints are the real ones, the steps are made up.\n');
  let passed = true;
  for (const moment of MOMENTS) passed = (await pullThePlug(moment)) && passed;
  return passed;
}

if (process.argv[1] === import.meta.filename) {
  process.exitCode = (await runPlugTest()) ? 0 : 1;
}
