import {
  CommandSubagentRunner,
  InMemoryTraceSink,
  LocalSandbox,
  createShellSubagentProfile,
} from '@future-agi/omega-core';
import type { SubagentProfile } from '@future-agi/omega-core';
import { writeFileAtomic } from '../atomic.ts';
import { RetryableError } from './types.ts';

export class TirionRetryableError extends RetryableError {
  readonly usd: number;

  constructor(message: string, usd: number) {
    super(message);
    Object.defineProperty(this, 'name', {
      value: 'TirionRetryableError',
      enumerable: false,
      configurable: true,
    });
    this.usd = usd;
  }
}

export class TirionError extends Error {
  readonly usd: number;

  constructor(message: string, usd: number) {
    super(message);
    Object.defineProperty(this, 'name', {
      value: 'TirionError',
      enumerable: false,
      configurable: true,
    });
    this.usd = usd;
  }
}

function isRetryable(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('throttl') ||
    lower.includes('rate limit') ||
    lower.includes('connection')
  );
}

export interface BuildPromptOptions {
  file: string;
  brief: string;
  repairNote: string | null;
}

/** The checks Tirion runs on its own work; the proof repeats them later, on its own. */
function checkCommand(file: string): string {
  const list = 'scripts/vitest/migrated.json';
  return `node scripts/vitest/add.mjs ${file} && npx eslint --fix ${file} && npx prettier --write ${file} ${list} && npx vitest run ${file}`;
}

/** Exact call formats keep a file at about four model requests instead of nine. */
export function buildPrompt(options: BuildPromptOptions): string {
  const { file, brief, repairNote } = options;
  const command = checkCommand(file);
  const task = repairNote === null
    ? `Move the test file ${file} from Jest to Vitest.`
    : `${file} was moved from Jest to Vitest, but a check refused it. Change only what this note calls for:\n${repairNote}\n`;
  return `${task}

Rules: edit only this file. Import everything it uses from 'vitest' (describe, it, test, expect, vi, hooks); globals are off. Use vi instead of jest. Keep every test, title and assertion. Never skip, loosen or delete a test. No git commands.

Take these steps and no others:
1. read_slice {"path": "${file}"}
2. One apply_patch with all edits together: {"operations": [{"kind": "search_replace", "path": "${file}", "search": "<text that occurs once>", "replace": "<new text>"}]}
3. shell {"command": "${command}"}
For a change that repeats many times, put sed -i in front of the command of step 3. If step 3 fails because of the file, repeat steps 2 and 3. When it passes, stop with a one-line answer; the crew commits your work.

Notes on this file:
${brief}
`;
}

export interface TirionWorkerOptions {
  command: string;
  provider: string;
  model: string;
  price: { input: number; output: number };
  timeoutSeconds: number;
  workDir: string;
  run?: (input: {
    task: string;
    profile: SubagentProfile;
    sandbox: LocalSandbox;
    trace: InMemoryTraceSink;
    parent: { agentId: string };
  }) => Promise<{
    status: 'succeeded' | 'failed' | 'timed_out' | 'cancelled';
    exitCode: number;
    stdout: string;
    stderr: string;
    timedOut: boolean;
  }>;
}

function parseJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}

function isMigrateResult(value: unknown): value is {
  final_text?: string;
  outcome?: { status?: string };
  session_id?: string;
  usage?: {
    turn?: {
      input_tokens?: number;
      output_tokens?: number;
      estimated_usd_micros?: number;
    };
  };
} {
  return typeof value === 'object' && value !== null;
}

export class TirionWorker {
  private readonly command: string;
  private readonly provider: string;
  private readonly model: string;
  private readonly price: { input: number; output: number };
  private readonly timeoutSeconds: number;
  private readonly workDir: string;
  private readonly run: TirionWorkerOptions['run'];

  constructor(options: TirionWorkerOptions) {
    this.command = options.command;
    this.provider = options.provider;
    this.model = options.model;
    this.price = options.price;
    this.timeoutSeconds = options.timeoutSeconds;
    this.workDir = options.workDir;
    this.run = options.run;
  }

  private computeCost(
    usage?: { input_tokens?: number; output_tokens?: number },
    estimatedUsdMicros?: number,
  ): number {
    if (estimatedUsdMicros !== undefined && Number.isFinite(estimatedUsdMicros)) {
      return estimatedUsdMicros / 1e6;
    }
    if (usage) {
      const inputTokens = usage.input_tokens ?? 0;
      const outputTokens = usage.output_tokens ?? 0;
      return (
        (inputTokens * this.price.input +
          outputTokens * this.price.output) /
        1e6
      );
    }
    return 0;
  }

  private classifyError(
    status: string,
    exitCode: number,
    timedOut: boolean,
    errorText: string,
    usd: number,
  ): never {
    const isRetry =
      exitCode === 75 ||
      exitCode === 143 ||
      status === 'timed_out' ||
      timedOut ||
      isRetryable(errorText);
    if (isRetry) {
      throw new TirionRetryableError(errorText, usd);
    }
    throw new TirionError(errorText, usd);
  }

  async migrate(options: {
    targetDir: string;
    file: string;
    brief: string;
    repairNote: string | null;
  }): Promise<{ summary: string; usd: number; sessionId: string }> {
    const { targetDir, file, brief, repairNote } = options;
    const promptText = buildPrompt({ file, brief, repairNote });

    const promptFileName = `tirion-prompt-${Date.now()}.txt`;
    const promptPath = `${this.workDir}/${promptFileName}`;
    writeFileAtomic(promptPath, promptText);

    const profile = createShellSubagentProfile({
      id: 'tirion-worker',
      name: 'Tirion Worker',
      command: this.command,
      args: [
        '--cd',
        targetDir,
        '--build-provider-profile',
        this.provider,
        '--build-base-model',
        this.model,
        '--mode',
        'build',
        '--access',
        'auto',
        '--prompt-permission-mode',
        'auto-approve-ask',
        '--no-subagents',
        '--no-memory-auto-save',
        '--max-model-requests',
        '16',
        '--timeout',
        String(this.timeoutSeconds),
        '--format',
        'result-json',
        '--prompt',
        `@${promptPath}`,
      ],
      env: {
        HOME: process.env.HOME ?? '',
        PATH: process.env.PATH ?? '',
        AWS_REGION: process.env.AWS_REGION ?? 'us-east-1',
        AWS_PROFILE: process.env.AWS_PROFILE ?? 'default',
      },
      timeoutMs: this.timeoutSeconds * 1000,
    });

    const sandbox = new LocalSandbox({
      mode: 'local',
      root: this.workDir,
      inheritEnv: false,
    });
    const trace = new InMemoryTraceSink();

    const runFn =
      this.run ??
      (() => {
        const runner = new CommandSubagentRunner();
        return runner.run.bind(runner);
      })();

    let result;
    try {
      result = await runFn({
        task: `Migrate ${file} as the prompt file says.`,
        profile,
        sandbox,
        trace,
        parent: { agentId: 'lead' },
      });
    } finally {
      try {
        const fs = await import('node:fs');
        if (fs.existsSync(promptPath)) {
          fs.unlinkSync(promptPath);
        }
      } catch {
        // Ignore cleanup errors
      }
    }

    const usd = this.computeCost();
    const raw = parseJson(result.stdout);
    if (!isMigrateResult(raw)) {
      this.classifyError(
        result.status,
        result.exitCode,
        result.timedOut,
        result.stderr.trim().slice(-500) || result.stdout.trim().slice(-500) || 'Tirion gave no output',
        usd,
      );
    }

    const turnUsage = raw?.usage?.turn;
    const cost = this.computeCost(
      turnUsage
        ? { input_tokens: turnUsage.input_tokens, output_tokens: turnUsage.output_tokens }
        : undefined,
      turnUsage?.estimated_usd_micros,
    );

    if (
      result.status !== 'succeeded' ||
      result.exitCode !== 0
    ) {
      const errorText =
        (raw as { final_text?: string }).final_text ?? result.stderr.slice(-500);
      this.classifyError(
        result.status,
        result.exitCode,
        result.timedOut,
        errorText,
        cost,
      );
    }

    if (!raw?.session_id) {
      throw new TirionError('Missing session_id in result', cost);
    }

    return {
      summary: (raw as { final_text?: string }).final_text ?? '',
      usd: cost,
      sessionId: raw.session_id,
    };
  }
}
