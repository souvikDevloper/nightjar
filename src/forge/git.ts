import type { RunFunction, RunResult } from './command.ts';
import { runOrThrow, defaultRun } from './command.ts';

const BRANCH_NAME_RE = /^nightjar\/[a-z0-9-]+$/;
const PROTECTED_BRANCHES = new Set(['master', 'main']);

function checkBranchName(branch: string): void {
  if (!BRANCH_NAME_RE.test(branch)) {
    throw new Error(
      `Invalid branch name: ${branch}; it must look like nightjar/some-name`
    );
  }
}

function splitNul(output: string): string[] {
  if (output === '') return [];
  return output.split('\0').filter((s) => s.length > 0);
}

export class TargetRepo {
  private readonly targetDir: string;
  private readonly baseBranch: string;
  private readonly run: RunFunction;

  constructor(
    targetDir: string,
    baseBranch: string,
    run: RunFunction = defaultRun
  ) {
    this.targetDir = targetDir;
    this.baseBranch = baseBranch;
    this.run = run;
  }

  private runGit(args: string[]): Promise<RunResult> {
    return this.run({ command: 'git', args, cwd: this.targetDir });
  }

  async head(): Promise<string> {
    const result = await runOrThrow('get HEAD', {
      command: 'git',
      args: ['rev-parse', 'HEAD'],
      cwd: this.targetDir
    }, this.run);
    return result.stdout.trim();
  }

  async fetchBase(): Promise<string> {
    await runOrThrow(`fetch origin/${this.baseBranch}`, {
      command: 'git',
      args: ['fetch', 'origin', this.baseBranch],
      cwd: this.targetDir
    }, this.run);
    const result = await runOrThrow(`get origin/${this.baseBranch}`, {
      command: 'git',
      args: ['rev-parse', `origin/${this.baseBranch}`],
      cwd: this.targetDir
    }, this.run);
    return result.stdout.trim();
  }

  async resetTo(commit: string): Promise<void> {
    await runOrThrow(`reset to ${commit}`, {
      command: 'git',
      args: ['reset', '--hard', commit],
      cwd: this.targetDir
    }, this.run);
    await runOrThrow('clean working directory', {
      command: 'git',
      args: ['clean', '-fd'],
      cwd: this.targetDir
    }, this.run);
  }

  async startBranch(name: string, commit: string): Promise<void> {
    checkBranchName(name);
    await runOrThrow(`create branch ${name} at ${commit}`, {
      command: 'git',
      args: ['checkout', '--force', '-B', name, commit],
      cwd: this.targetDir
    }, this.run);
  }

  async commitPaths(paths: string[], message: string): Promise<string> {
    if (paths.length === 0) {
      throw new Error('refusing to commit an empty list');
    }
    await runOrThrow('add paths for commit', {
      command: 'git',
      args: ['add', '--', ...paths],
      cwd: this.targetDir
    }, this.run);
    await runOrThrow('commit paths', {
      command: 'git',
      args: ['commit', '--no-verify', '-m', message],
      cwd: this.targetDir
    }, this.run);
    const result = await runOrThrow('get HEAD after commit', {
      command: 'git',
      args: ['rev-parse', 'HEAD'],
      cwd: this.targetDir
    }, this.run);
    return result.stdout.trim();
  }

  async changedFiles(from: string, to: string): Promise<string[]> {
    const result = await runOrThrow(`diff ${from}..${to}`, {
      command: 'git',
      args: ['diff', '--name-only', '--no-renames', '-z', from, to],
      cwd: this.targetDir
    }, this.run);
    return splitNul(result.stdout);
  }

  async uncommittedFiles(): Promise<string[]> {
    const result = await runOrThrow('get status', {
      command: 'git',
      args: ['status', '--porcelain=v1', '-z', '--no-renames', '-uall'],
      cwd: this.targetDir
    }, this.run);
    return splitNul(result.stdout).map((line) => line.substring(3));
  }

  async readAt(commit: string, path: string): Promise<string | null> {
    const result = await this.runGit(['show', `${commit}:${path}`]);
    if (result.exitCode === 0) {
      return result.stdout;
    }
    if (/does not exist in|exists on disk, but not in/.test(result.stderr)) {
      return null;
    }
    throw new Error(`read ${commit}:${path} failed\n${result.stderr.trim()}`);
  }

  async push(branch: string): Promise<void> {
    if (branch === this.baseBranch || PROTECTED_BRANCHES.has(branch)) {
      throw new Error(`Refusing to push to protected branch: ${branch}`);
    }
    checkBranchName(branch);
    await runOrThrow(`push ${branch}`, {
      command: 'git',
      args: ['push', '--force-with-lease', 'origin', branch],
      cwd: this.targetDir
    }, this.run);
  }
}
