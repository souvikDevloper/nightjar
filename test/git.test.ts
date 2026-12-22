import { describe, it } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { TargetRepo } from '../src/forge/git.ts';
import type { RunFunction } from '../src/forge/command.ts';

function runGit(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function createTempRepo(): string {
  const dir = join('/tmp', `git-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  runGit(dir, ['init']);
  runGit(dir, ['config', 'user.name', 'Test']);
  runGit(dir, ['config', 'user.email', 'test@example.com']);
  return dir;
}


describe('git', () => {
  it('returns commit hash', async () => {
    const repo = createTempRepo();
    try {
      writeFileSync(join(repo, 'test.txt'), 'content');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'first']);
      const target = new TargetRepo(repo, 'main');
      const head = await target.head();
      assert.match(head, /^[a-f0-9]{40}$/);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('validates branch name', async () => {
    const repo = createTempRepo();
    try {
      const target = new TargetRepo(repo, 'main');
      await assert.rejects(
        async () => target.startBranch('nightjar/UPPERCASE', 'HEAD'),
        /Invalid branch name/
      );
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('validates push branch name', async () => {
    const repo = createTempRepo();
    try {
      const target = new TargetRepo(repo, 'main');
      await assert.rejects(
        async () => target.push('some-branch'),
        /Invalid branch name/
      );
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('returns null for nonexistent path', async () => {
    const repo = createTempRepo();
    try {
      writeFileSync(join(repo, 'test.txt'), 'content');
      runGit(repo, ['add', '.']);
      runGit(repo, ['commit', '-m', 'first']);
      const target = new TargetRepo(repo, 'main');
      const head = await target.head();
      const result = await target.readAt(head, 'nonexistent.txt');
      assert.strictEqual(result, null);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('throws on other errors', async () => {
    const repo = createTempRepo();
    try {
      const target = new TargetRepo(repo, 'main');
      await assert.rejects(
        async () => target.readAt('invalid-commit', 'file.txt'),
        /failed/
      );
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('handles spaces in path', async () => {
    const repo = createTempRepo();
    try {
      writeFileSync(join(repo, 'file with spaces.txt'), 'content');
      runGit(repo, ['add', '.']);
      const target = new TargetRepo(repo, 'main');
      const files = await target.uncommittedFiles();
      assert.ok(files.some(f => f.includes('file with spaces.txt')));
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('includes last 5 lines of stderr', async () => {
    const repo = createTempRepo();
    try {
      const runner: RunFunction = async () => ({
        exitCode: 1,
        stdout: '',
        stderr: 'line1\nline2\nline3\nline4\nline5\nline6\nline7'
      });
      const target = new TargetRepo(repo, 'main', runner);
      await assert.rejects(
        async () => target.head(),
        /line3\nline4\nline5\nline6\nline7/
      );
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});
