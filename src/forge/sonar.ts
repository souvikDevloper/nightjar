import { RequestError, TemporaryError, fetchWithRetry } from './http.ts';

export interface SonarOptions {
  baseUrl?: string;
  projectKey: string;
  token: string;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
}

export interface GateResult {
  status: 'passed' | 'failed' | 'timed-out';
  conditions: Array<{ metric: string; actual: string; threshold: string }>;
  issues: Array<{ rule: string; severity: string; line: number | null; message: string }>;
  url: string;
}

function isPullRequestsResponse(value: unknown): value is {
  pullRequests: Array<{
    key: string;
    commit?: { sha: string } | null;
    status?: { value: string };
  }>;
} {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  if (!Array.isArray(obj.pullRequests)) return false;
  for (const pr of obj.pullRequests) {
    if (typeof pr !== 'object' || pr === null) return false;
    if (typeof pr.key !== 'string') return false;
    // A pull request that was just opened has no analysed commit yet.
    if (pr.commit !== undefined && pr.commit !== null) {
      if (typeof pr.commit !== 'object') return false;
      if (typeof (pr.commit as Record<string, unknown>).sha !== 'string') return false;
    }
  }
  return true;
}

function isQualityGateResponse(value: unknown): value is {
  projectStatus: {
    status: string;
    conditions: Array<{
      metricKey: string;
      actualValue?: string;
      errorThreshold: string;
      status: string;
    }>;
  };
} {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  if (typeof obj.projectStatus !== 'object' || obj.projectStatus === null) return false;
  const ps = obj.projectStatus as Record<string, unknown>;
  if (typeof ps.status !== 'string') return false;
  if (!Array.isArray(ps.conditions)) return false;
  for (const c of ps.conditions) {
    if (typeof c !== 'object' || c === null) return false;
    const cond = c as Record<string, unknown>;
    if (typeof cond.metricKey !== 'string') return false;
    if (cond.actualValue !== undefined && typeof cond.actualValue !== 'string') return false;
    if (typeof cond.errorThreshold !== 'string') return false;
    if (typeof cond.status !== 'string') return false;
  }
  return true;
}

function isIssuesResponse(value: unknown): value is {
  issues: Array<{
    rule: string;
    severity: string;
    line?: number;
    message: string;
    component: string;
  }>;
} {
  if (typeof value !== 'object' || value === null) return false;
  const obj = value as Record<string, unknown>;
  if (!Array.isArray(obj.issues)) return false;
  for (const issue of obj.issues) {
    if (typeof issue !== 'object' || issue === null) return false;
    const iss = issue as Record<string, unknown>;
    if (typeof iss.rule !== 'string') return false;
    if (typeof iss.severity !== 'string') return false;
    if (iss.line !== undefined && typeof iss.line !== 'number') return false;
    if (typeof iss.message !== 'string') return false;
    if (typeof iss.component !== 'string') return false;
  }
  return true;
}

export function createSonar(options: SonarOptions) {
  const baseUrl = options.baseUrl ?? 'https://sonarcloud.io';
  const { projectKey, token, fetch, sleep, now } = options;

  async function request(endpoint: string, deadline: number): Promise<unknown> {
    return fetchWithRetry(endpoint, {
      baseUrl,
      token,
      fetch,
      sleep,
      now,
      deadline
    });
  }

  async function waitForPullRequest(
    prNumber: number,
    commit: string,
    deadline: number
  ): Promise<boolean> {
    let pollDelay = 1000;

    while (true) {
      const remaining = deadline - now();
      if (remaining <= 0) return false;

      const encodedProjectKey = encodeURIComponent(projectKey);
      const data = await request(
        `/api/project_pull_requests/list?project=${encodedProjectKey}`,
        deadline
      );

      if (!isPullRequestsResponse(data)) {
        throw new RequestError('Invalid pull requests response shape');
      }

      const pr = data.pullRequests.find(p => p.key === String(prNumber));
      if (pr && pr.commit && pr.commit.sha === commit) {
        return true;
      }

      await sleep(Math.min(pollDelay, remaining));
      pollDelay = Math.min(pollDelay * 2, 30000);
    }
  }

  async function getQualityGateStatus(
    prNumber: number,
    deadline: number
  ): Promise<{
    status: string;
    conditions: Array<{ metric: string; actual: string; threshold: string }>;
  }> {
    const encodedProjectKey = encodeURIComponent(projectKey);
    const encodedPrNumber = encodeURIComponent(String(prNumber));
    const data = await request(
      `/api/qualitygates/project_status?projectKey=${encodedProjectKey}&pullRequest=${encodedPrNumber}`,
      deadline
    );

    if (!isQualityGateResponse(data)) {
      throw new RequestError('Invalid quality gate response shape');
    }

    return {
      status: data.projectStatus.status,
      conditions: data.projectStatus.conditions.filter(c => c.status === 'ERROR').map(c => ({
        metric: c.metricKey,
        actual: c.actualValue ?? '',
        threshold: c.errorThreshold
      }))
    };
  }

  async function getFileIssues(
    prNumber: number,
    filePath: string,
    deadline: number
  ): Promise<Array<{
    rule: string;
    severity: string;
    line: number | null;
    message: string;
  }>> {
    const encodedProjectKey = encodeURIComponent(projectKey);
    const encodedPrNumber = encodeURIComponent(String(prNumber));
    const data = await request(
      `/api/issues/search?componentKeys=${encodedProjectKey}&pullRequest=${encodedPrNumber}&resolved=false&ps=100`,
      deadline
    );

    if (!isIssuesResponse(data)) {
      throw new RequestError('Invalid issues response shape');
    }

    const fileSuffix = `:${filePath}`;
    return data.issues
      .filter(issue => issue.component.endsWith(fileSuffix))
      .map(issue => ({
        rule: issue.rule,
        severity: issue.severity,
        line: issue.line !== undefined ? issue.line : null,
        message: issue.message
      }));
  }

  function buildResultUrl(prNumber: number): string {
    const encodedProjectKey = encodeURIComponent(projectKey);
    const encodedPrNumber = encodeURIComponent(String(prNumber));
    return `${baseUrl}/summary/new_code?id=${encodedProjectKey}&pullRequest=${encodedPrNumber}`;
  }

  function buildTimedOutResult(url: string): GateResult {
    return {
      status: 'timed-out',
      conditions: [],
      issues: [],
      url
    };
  }

  async function waitForGate(params: {
    pullRequest: number;
    commit: string;
    file: string;
    timeoutMs: number;
  }): Promise<GateResult> {
    const deadline = now() + params.timeoutMs;
    const url = buildResultUrl(params.pullRequest);

    let prReady: boolean;
    try {
      prReady = await waitForPullRequest(params.pullRequest, params.commit, deadline);
    } catch (error) {
      if (error instanceof TemporaryError) {
        return buildTimedOutResult(url);
      }
      throw error;
    }

    if (!prReady) {
      return buildTimedOutResult(url);
    }

    let gateStatus: { status: string; conditions: Array<{ metric: string; actual: string; threshold: string }> };
    let issues: Array<{ rule: string; severity: string; line: number | null; message: string }>;

    try {
      [gateStatus, issues] = await Promise.all([
        getQualityGateStatus(params.pullRequest, deadline),
        getFileIssues(params.pullRequest, params.file, deadline)
      ]);
    } catch (error) {
      if (error instanceof TemporaryError) {
        return buildTimedOutResult(url);
      }
      throw error;
    }

    if (gateStatus.status === 'OK' && issues.length === 0) {
      return {
        status: 'passed',
        conditions: [],
        issues: [],
        url
      };
    }

    const failedConditions: Array<{ metric: string; actual: string; threshold: string }> = [];

    if (gateStatus.status !== 'OK' && gateStatus.status !== 'ERROR') {
      failedConditions.push({
        metric: 'quality gate',
        actual: gateStatus.status,
        threshold: 'OK'
      });
    } else if (gateStatus.status === 'ERROR') {
      for (const c of gateStatus.conditions) {
        failedConditions.push({
          metric: c.metric,
          actual: c.actual,
          threshold: c.threshold
        });
      }
    }

    return {
      status: 'failed',
      conditions: failedConditions,
      issues,
      url
    };
  }

  /**
   * Whether SonarQube Cloud scans this project by itself; then it refuses scans from anyone else. It leaves
   * the field out now and then, so only a clear no counts as no.
   */
  async function usesAutomaticAnalysis(): Promise<boolean> {
    const endpoint = `/api/navigation/component?component=${encodeURIComponent(projectKey)}`;
    const data = await request(endpoint, now() + 60_000);
    return !(typeof data === 'object' && data !== null && 'autoscanEnabled' in data && data.autoscanEnabled === false);
  }

  return { waitForGate, usesAutomaticAnalysis };
}
