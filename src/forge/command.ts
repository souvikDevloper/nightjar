import { runCommand } from '../proof/run-command.ts';

export interface RunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type RunFunction = (options: {
  command: string;
  args: string[];
  cwd: string;
}) => Promise<RunResult>;

function lastFiveLines(text: string): string {
  const lines = text.split('\n').filter((line) => line.length > 0);
  const last = lines.slice(-5);
  return last.join('\n');
}

export async function runOrThrow(
  action: string,
  options: { command: string; args: string[]; cwd: string },
  run: RunFunction,
): Promise<RunResult> {
  const result = await run(options);
  if (result.exitCode !== 0) {
    const last = lastFiveLines(result.stderr);
    throw new Error(`${action} failed\n${last}`);
  }
  return result;
}

export const defaultRun: RunFunction = async (options) => {
  const result = await runCommand(options.command, options.args, {
    cwd: options.cwd,
    timeoutMs: 120000
  });
  return {
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr
  };
};
