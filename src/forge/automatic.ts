import type { GateResult } from './sonar.ts';

export interface GateQuestion {
  pullRequest: number;
  commit: string;
  file: string;
  timeoutMs: number;
}

/** SonarQube Cloud usually answers within forty seconds. */
const FIRST_LOOK_MS = 90_000;
const REOPENINGS = 3;

/**
 * SonarQube Cloud can judge an older commit than the latest one, or none at all, when it scans pull
 * requests by itself. A verdict on another commit never counts here, so that would be a long wait for
 * nothing. Closing and reopening the pull request makes it look again; Sonar advises the same.
 */
export function askAgainWhenSilent(
  waitForGate: (question: GateQuestion) => Promise<GateResult>,
  reopen: (pullRequest: number) => Promise<void>,
): (question: GateQuestion) => Promise<GateResult> {
  return async (question) => {
    let result = await waitForGate({ ...question, timeoutMs: FIRST_LOOK_MS });
    for (let i = 0; i < REOPENINGS && result.status === 'timed-out'; i++) {
      await reopen(question.pullRequest);
      result = await waitForGate({ ...question, timeoutMs: question.timeoutMs / REOPENINGS });
    }
    return result;
  };
}
