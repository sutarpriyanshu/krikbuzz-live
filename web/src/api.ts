export interface User {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}

const TOKEN_KEY = 'krikbuzz.token';

export const session = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Without a limit, a request on a dying connection can hang for minutes. */
const TIMEOUT_MS = 15_000;

export async function request<T>(path: string, body?: unknown): Promise<T> {
  const token = session.get();
  let response: Response;
  try {
    response = await fetch(path, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  } catch {
    throw new RequestError(0, 'offline', "Can't reach Krikbuzz. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const { code = 'unknown', message = 'Something went wrong. Try again.' } = data?.error ?? {};
    throw new RequestError(response.status, code, message);
  }
  return data as T;
}
