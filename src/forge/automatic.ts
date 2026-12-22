import type { GateResult } from './sonar.ts';

export interface GateQuestion {
  pullRequest: number;
  commit: string;
  file: string;
  timeoutMs: number;
}

/** SonarQube Cloud usually answers within forty seconds. */
const FIRST_LOOK_MS = 90_000;

/**
 * With automatic analysis SonarQube Cloud scans pull requests by itself. It judges the first commit of
 * a pull request, but after a later push it can judge the commit before it. A verdict on another commit
 * never counts here, so that would be a long wait for nothing. Reopening makes it look at the latest one.
 */
export function askAgainWhenSilent(
  waitForGate: (question: GateQuestion) => Promise<GateResult>,
  reopen: (pullRequest: number) => Promise<void>,
): (question: GateQuestion) => Promise<GateResult> {
  return async (question) => {
    const first = await waitForGate({ ...question, timeoutMs: FIRST_LOOK_MS });
    if (first.status !== 'timed-out') return first;
    await reopen(question.pullRequest);
    return waitForGate(question);
  };
}
