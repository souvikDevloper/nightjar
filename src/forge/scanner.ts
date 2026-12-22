import { runCommand } from '../proof/run-command.ts';
import { RetryableError } from '../crew/types.ts';

export interface ScannerOptions {
  organization: string;
  projectKey: string;
  token: string;
  scannerPath: string;
  timeoutMs?: number;
  run?: typeof runCommand;
}

export interface ScanInput {
  targetDir: string;
  pull: {
    number: number;
    branch: string;
    base: string;
  };
}

/** SonarQube Cloud scans this project by itself after all, so its verdict will come without ours. */
const NOT_NEEDED_PATTERN = /Automatic Analysis is enabled/;
const CONNECTION_PATTERN = /\b50[0-4]\b|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|connection (reset|refused|timed out)/i;

function sanitizeOutput(text: string, token: string): string {
  return text.split(token).join('<SONAR_TOKEN>');
}

export function createScanner(options: ScannerOptions) {
  const { organization, projectKey, token, scannerPath, timeoutMs = 600000, run = runCommand } = options;

  return async function scan(input: ScanInput): Promise<void> {
    const { targetDir, pull } = input;

    const args = [
      `-Dsonar.host.url=https://sonarcloud.io`,
      `-Dsonar.organization=${organization}`,
      `-Dsonar.projectKey=${projectKey}`,
      `-Dsonar.sources=src`,
      `-Dsonar.exclusions=src/__tests__/**`,
      `-Dsonar.tests=src/__tests__`,
      `-Dsonar.pullrequest.key=${pull.number}`,
      `-Dsonar.pullrequest.branch=${pull.branch}`,
      `-Dsonar.pullrequest.base=${pull.base}`
    ];

    const result = await run(scannerPath, args, {
      cwd: targetDir,
      env: { ...process.env, SONAR_TOKEN: token },
      timeoutMs
    });

    const output = `${result.stdout}\n${result.stderr}`;
    const sanitized = sanitizeOutput(output, token);

    if (result.timedOut) {
      throw new RetryableError('Scanner timed out');
    }

    if (result.exitCode !== 0) {
      if (NOT_NEEDED_PATTERN.test(sanitized)) return;
      if (CONNECTION_PATTERN.test(sanitized)) {
        throw new RetryableError(`Scanner connection error: ${sanitized.slice(-500)}`);
      }

      const lines = sanitized.split('\n').filter(l => l.trim()).slice(-10).join('\n');
      throw new Error(`Scanner failed (exit ${result.exitCode}):\n${lines}`);
    }
  };
}
