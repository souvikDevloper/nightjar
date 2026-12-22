export class AuthenticationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthenticationError';
  }
}

export class TemporaryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TemporaryError';
  }
}

export class RequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RequestError';
  }
}

export interface FetchWithRetryOptions {
  baseUrl: string;
  token: string;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  deadline: number;
}

async function waitBeforeRetry(
  attempt: number,
  deadline: number,
  now: () => number,
  sleep: (ms: number) => Promise<void>,
  timeoutMessage: string
): Promise<number> {
  const maxDelay = 30000;
  const delay = Math.min(1000 * Math.pow(2, attempt), maxDelay);
  const remaining = deadline - now();
  if (remaining <= 0) {
    throw new TemporaryError(timeoutMessage);
  }
  await sleep(Math.min(delay, remaining));
  return remaining;
}

export async function fetchWithRetry(
  endpoint: string,
  options: FetchWithRetryOptions
): Promise<unknown> {
  const { baseUrl, token, fetch, sleep, now, deadline } = options;
  let attempt = 0;

  while (true) {
    attempt++;
    const url = `${baseUrl}${endpoint}`;

    const remaining = deadline - now();
    if (remaining <= 0) {
      throw new TemporaryError('Timeout before request');
    }

    let response: Response;
    try {
      response = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
    } catch {
      await waitBeforeRetry(attempt, deadline, now, sleep, 'Timeout during network error');
      continue;
    }

    if (response.status === 401 || response.status === 403) {
      throw new AuthenticationError(
        `Authentication failed (status ${response.status}). Check the token.`
      );
    }

    if (response.status === 429) {
      await waitBeforeRetry(attempt, deadline, now, sleep, 'Timeout during rate limit');
      continue;
    }

    if (response.status >= 500 && response.status < 600) {
      await waitBeforeRetry(attempt, deadline, now, sleep, 'Timeout during server error');
      continue;
    }

    if (!response.ok) {
      throw new RequestError(`Request failed with status ${response.status}`);
    }

    return await response.json();
  }
}
