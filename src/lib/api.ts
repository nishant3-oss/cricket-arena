export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const TRANSIENT_GATEWAY_STATUSES = new Set([502, 503, 504]);
const RETRY_DELAYS_MS = [900, 1800, 3000];

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

export async function apiRequest<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const timeoutMs = options.timeoutMs ?? 15000;
  const maxAttempts = RETRY_DELAYS_MS.length + 1;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ApiError(
        'You are currently offline. Online Career, Ranked Leagues, Auctions, and Leaderboards require an active connection.',
        0,
      );
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: options.method ?? 'GET',
        credentials: 'include',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      globalThis.clearTimeout(timer);
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new ApiError('Request timed out. Please check your connection and try again.', 408);
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new ApiError(
          'Connection lost. Offline Practice Simulation remains available.',
          0,
        );
      }
      if (attempt < RETRY_DELAYS_MS.length) {
        await waitMs(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      throw new ApiError('Unable to reach Cricket Auction Arena server. Check your connection.', 0);
    } finally {
      globalThis.clearTimeout(timer);
    }

    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');

    if (TRANSIENT_GATEWAY_STATUSES.has(response.status) && !isJson) {
      if (attempt < RETRY_DELAYS_MS.length) {
        await waitMs(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      throw new ApiError(
        `The arena server is temporarily warming up or restarting (${response.status}). Please wait a few seconds and try again.`,
        response.status,
      );
    }

    let payload: Record<string, unknown> | null = null;
    if (isJson) {
      try {
        payload = (await response.json()) as Record<string, unknown>;
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      const message =
        payload && typeof payload.error === 'string'
          ? payload.error
          : TRANSIENT_GATEWAY_STATUSES.has(response.status)
            ? `The arena server is temporarily warming up or restarting (${response.status}). Please wait a few seconds and try again.`
            : `Request failed with status ${response.status}`;

      if (
        response.status === 401 &&
        typeof window !== 'undefined' &&
        url.startsWith('/api/admin/') &&
        !url.startsWith('/api/admin/auth/login') &&
        !url.startsWith('/api/admin/auth/claim-super-admin') &&
        !url.startsWith('/api/admin/auth/status') &&
        !url.startsWith('/api/admin/auth/session')
      ) {
        window.dispatchEvent(new CustomEvent('caa:admin-unauthorized', { detail: { message } }));
      }

      throw new ApiError(message, response.status);
    }

    return payload as T;
  }

  throw new ApiError('Unable to reach Cricket Auction Arena server. Check your connection.', 0);
}
