import type { ApiResponse } from '@notch/shared/types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Calls the API through this site's own /api path and unwraps the response envelope. */
async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Notch cannot be reached. Check your connection.', 0, 'NETWORK');
  }
  if (response.status === 204) return undefined as T;

  const reply = (await response.json().catch(() => null)) as ApiResponse<T> | null;
  if (reply?.success) return reply.data;
  throw new ApiError(
    reply?.error.message ?? 'The server did not answer as expected. Try again.',
    response.status,
    reply?.error.code ?? 'UNKNOWN',
  );
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T = void>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T = void>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: (path: string) => request<void>('DELETE', path),
};
