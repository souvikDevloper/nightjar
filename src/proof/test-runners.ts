import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import type { TestRun } from './types.ts';
import { parseReport } from './test-results.ts';
import type { runCommand } from './run-command.ts';

export interface TestRunnerResult {
  run: TestRun;
  timedOut: boolean;
}

export interface CoverageResult {
  file: string;
  coveredLines: number[];
}

export type CommandRunner = typeof runCommand;

export interface RunnerOptions {
  coverage?: boolean;
  timeoutMs?: number;
}

function getLastLines(text: string, maxLines: number): string {
  const lines = text.split('\n');
  const start = Math.max(0, lines.length - maxLines);
  return lines.slice(start).join('\n');
}

interface SharedRunOptions {
  targetDir: string;
  binName: string;
  file: string;
  jsonOutputFile: string;
  args: (tempDir: string) => string[];
  coverage?: boolean;
  coverageFile?: string;
  timeoutMs: number;
  /** Whether a bad exit code counts when every test passed. For Jest it can also mean low coverage. */
  trustExitCode?: boolean;
}

/** With CI set, neither runner writes snapshots or accepts test.only. The token is not for them. */
function testEnvironment(): NodeJS.ProcessEnv {
  const { SONAR_TOKEN: _, ...env } = process.env;
  return { ...env, CI: '1' };
}

/**
 * An error outside a test, for example in a React event handler, fails a Jest test. Vitest reports the
 * tests as passed, and only its exit code and the text output tell.
 */
function describeUncaught(output: string): string {
  const lines = stripVTControlCharacters(output).split('\n').map((line) => line.trim());
  const message = lines.find((line) => /^(Uncaught )?\w*Error: /.test(line));
  return `all tests passed, but the run failed: ${message ?? getLastLines(output.trim(), 5)}`;
}

async function runTestRunner(
  options: SharedRunOptions,
  commandRunner?: CommandRunner
): Promise<TestRunnerResult & { coverage?: CoverageResult[] }> {
  const runner = commandRunner ?? (await import('./run-command.ts')).runCommand;
  const tempDir = await mkdtemp(join(tmpdir(), `${options.binName}-`));
  const outputFile = join(tempDir, options.jsonOutputFile);

  try {
    const binPath = resolve(options.targetDir, 'node_modules/.bin', options.binName);
    const args = options.args(tempDir);
    const result = await runner(binPath, args.concat([`--outputFile=${outputFile}`]), {
      cwd: options.targetDir,
      timeoutMs: options.timeoutMs,
      env: testEnvironment()
    });

    let jsonContent: string;
    try {
      jsonContent = await readFile(outputFile, 'utf8');
    } catch {
      const run: TestRun = {
        tests: [],
        loadError: result.timedOut
          ? `timed out after ${Math.floor(options.timeoutMs / 1000)} seconds`
          : getLastLines(result.stderr, 50)
      };
      return { run, timedOut: result.timedOut };
    }

    const report = JSON.parse(jsonContent) as unknown;
    const run = parseReport(report);
    const looksFine = run.loadError === undefined && !run.tests.some((test) => test.status === 'failed');
    if (options.trustExitCode && result.exitCode !== 0 && looksFine) {
      run.loadError = describeUncaught(`${result.stderr}\n${result.stdout}`);
    }

    let coverage: CoverageResult[] | undefined;
    if (options.coverage && options.coverageFile) {
      const coverageFile = join(tempDir, options.coverageFile);
      const coverageContent = await readFile(coverageFile, 'utf8');
      coverage = parseCoverage(coverageContent, options.targetDir);
    }

    return { run, timedOut: result.timedOut, coverage };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

export async function runJest(
  targetDir: string,
  file: string,
  options: RunnerOptions = {},
  commandRunner?: CommandRunner
): Promise<TestRunnerResult & { coverage?: CoverageResult[] }> {
  const timeoutMs = options.timeoutMs ?? 120000;

  const result = await runTestRunner({
    targetDir,
    binName: 'jest',
    file,
    jsonOutputFile: 'report.json',
    args: (tempDir) => {
      const args = [
        '--config', './scripts/jest/jest.config.js',
        '--runTestsByPath', file,
        '--json'
      ];
      if (options.coverage) {
        args.push('--coverage', '--coverageReporters=json', `--coverageDirectory=${tempDir}`);
      }
      return args;
    },
    coverage: options.coverage,
    coverageFile: options.coverage ? 'coverage-final.json' : undefined,
    timeoutMs
  }, commandRunner);

  return result;
}

export async function runVitest(
  targetDir: string,
  file: string,
  options: RunnerOptions = {},
  commandRunner?: CommandRunner
): Promise<TestRunnerResult> {
  const timeoutMs = options.timeoutMs ?? 120000;

  const result = await runTestRunner({
    targetDir,
    binName: 'vitest',
    file,
    jsonOutputFile: 'report.json',
    args: () => ['run', file, '--reporter=json', '--reporter=dot'],
    timeoutMs,
    trustExitCode: true
  }, commandRunner);

  return { run: result.run, timedOut: result.timedOut };
}

function parseCoverage(content: string, targetDir: string): CoverageResult[] {
  const coverage = JSON.parse(content) as {
    [key: string]: {
      statementMap?: { [key: string]: { start: { line: number } } };
      s?: { [key: string]: number };
    };
  };

  const results: CoverageResult[] = [];

  for (const [filePath, data] of Object.entries(coverage)) {
    if (!filePath.includes('/src/') || filePath.includes('.test.')) {
      continue;
    }

    let relPath = filePath.startsWith(targetDir) ? filePath.slice(targetDir.length) : filePath;
    if (relPath.startsWith('/')) {
      relPath = relPath.slice(1);
    }

    if (!data.statementMap || !data.s) continue;

    const coveredLines: number[] = [];
    for (const [stmtId, count] of Object.entries(data.s)) {
      if (count > 0) {
        const stmt = data.statementMap[stmtId];
        if (stmt) {
          coveredLines.push(stmt.start.line);
        }
      }
    }

    results.push({
      file: relPath,
      coveredLines: coveredLines.sort((a, b) => a - b)
    });
  }

  return results;
}
