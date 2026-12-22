import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RunFunction } from './command.ts';
import { defaultRun, runOrThrow } from './command.ts';

const UPSTREAM = /^(https?:\/\/github\.com\/|git@github\.com:)?react-hook-form\/react-hook-form(\.git)?\/?$/i;
const FIELDS = 'number,url,state,headRefOid,mergeCommit';

export interface PullRequest {
  number: number;
  url: string;
  state: 'OPEN' | 'MERGED' | 'CLOSED';
  headCommit: string;
  mergeCommit: string | null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseJson(text: string, action: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Failed to parse the reply to: ${action}`);
  }
}

function parsePullRequest(item: unknown): PullRequest {
  if (isObject(item)) {
    const { number, url, state, headRefOid, mergeCommit } = item;
    const merged = isObject(mergeCommit) && typeof mergeCommit.oid === 'string' ? mergeCommit.oid : null;
    if (typeof number === 'number' && typeof url === 'string' && typeof headRefOid === 'string'
      && (state === 'OPEN' || state === 'MERGED' || state === 'CLOSED')) {
      return { number, url, state, headCommit: headRefOid, mergeCommit: merged };
    }
  }
  throw new Error('GitHub returned a pull request in an unexpected shape');
}

async function withTempFile<T>(body: string, use: (path: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'nightjar-gh-'));
  try {
    const path = join(dir, 'body.md');
    writeFileSync(path, body, 'utf8');
    return await use(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Pull requests on the fork, through the `gh` command. It refuses to work on the original project. */
export class PullRequests {
  private readonly repo: string;
  private readonly run: RunFunction;

  constructor(repo: string, run: RunFunction = defaultRun) {
    if (UPSTREAM.test(repo.trim())) throw new Error(`Refusing to operate on repository: ${repo}`);
    this.repo = repo;
    this.run = run;
  }

  private async gh(action: string, args: string[]): Promise<string> {
    const command = { command: 'gh', args: ['pr', ...args, '--repo', this.repo], cwd: process.cwd() };
    return (await runOrThrow(action, command, this.run)).stdout.trim();
  }

  private async view(number: number): Promise<PullRequest> {
    const action = `read pull request ${number}`;
    return parsePullRequest(parseJson(await this.gh(action, ['view', String(number), '--json', FIELDS]), action));
  }

  /** The open pull request of a branch, else its newest merged one. */
  async findByBranch(branch: string): Promise<PullRequest | null> {
    const action = `find pull request for ${branch}`;
    const reply = parseJson(await this.gh(action, ['list', '--head', branch, '--state', 'all', '--json', FIELDS]), action);
    if (!Array.isArray(reply)) throw new Error(`Failed to parse the reply to: ${action}`);
    const found = reply.map(parsePullRequest).sort((a, b) => b.number - a.number);
    return found.find((pull) => pull.state === 'OPEN') ?? found.find((pull) => pull.state === 'MERGED') ?? null;
  }

  /** Finds before it creates, so repeating it after a crash never opens a second pull request. */
  async ensure(options: { branch: string; base: string; title: string; body: string }): Promise<PullRequest> {
    const { branch, base, title, body } = options;
    const existing = await this.findByBranch(branch);
    if (existing?.state === 'MERGED') return existing;
    return withTempFile(body, async (path) => {
      if (existing) {
        await this.gh(`update pull request ${existing.number}`, ['edit', String(existing.number), '--body-file', path]);
        return existing;
      }
      const url = await this.gh(`open pull request for ${branch}`, [
        'create', '--head', branch, '--base', base, '--title', title, '--body-file', path,
      ]);
      const number = /\/pull\/(\d+)$/.exec(url)?.[1];
      if (number === undefined) throw new Error(`Failed to parse the pull request address: ${url}`);
      return this.view(Number(number));
    });
  }

  /** Closes and opens it again. A crash in between leaves it closed; the next call only opens it. */
  async reopen(number: number): Promise<void> {
    const { state } = await this.view(number);
    if (state === 'MERGED') return;
    if (state === 'OPEN') await this.gh(`close pull request ${number}`, ['close', String(number)]);
    await this.gh(`reopen pull request ${number}`, ['reopen', String(number)]);
  }

  /** Merges exactly this commit and returns the merge commit. Already merged counts as done. */
  async merge(number: number, headCommit: string): Promise<string> {
    const before = await this.view(number);
    if (before.state !== 'MERGED') {
      if (before.state === 'CLOSED') await this.reopen(number);
      await this.gh(`merge pull request ${number}`, ['merge', String(number), '--squash', '--match-head-commit', headCommit]);
    }
    const { mergeCommit } = before.state === 'MERGED' ? before : await this.view(number);
    if (mergeCommit === null) throw new Error(`Pull request ${number} has no merge commit`);
    return mergeCommit;
  }
}
