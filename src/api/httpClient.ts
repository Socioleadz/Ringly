// Centralized HTTP API client holding short-lived access JWT strictly in JS memory (never localStorage).
let memoryAccessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  memoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type ResponseInterceptor = (response: Response) => void;
const responseInterceptors: ResponseInterceptor[] = [];

export function addResponseInterceptor(fn: ResponseInterceptor): () => void {
  responseInterceptors.push(fn);
  return () => {
    const idx = responseInterceptors.indexOf(fn);
    if (idx !== -1) responseInterceptors.splice(idx, 1);
  };
}

function buildHeaders(custom?: HeadersInit, hasJsonBody?: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'RinglyClient',
  };
  if (custom) {
    if (custom instanceof Headers) {
      custom.forEach((v, k) => {
        headers[k] = v;
      });
    } else if (Array.isArray(custom)) {
      for (const [k, v] of custom) headers[k] = v;
    } else {
      Object.assign(headers, custom);
    }
  }
  if (hasJsonBody && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (memoryAccessToken && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${memoryAccessToken}`;
  }
  return headers;
}

async function parseError(res: Response): Promise<ApiError> {
  let code = 'REQUEST_FAILED';
  let message = `Request failed (${res.status})`;
  let details: unknown;
  try {
    const json = (await res.json()) as { error?: { code?: string; message?: string; details?: unknown } };
    if (json.error) {
      code = json.error.code || code;
      message = json.error.message || message;
      details = json.error.details;
    }
  } catch {
    // ignore parse error
  }
  return new ApiError(res.status, code, message, details);
}

export async function httpRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const hasJsonBody = Boolean(options.body && typeof options.body === 'string');
  const headers = buildHeaders(options.headers, hasJsonBody);

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  for (const interceptor of responseInterceptors) {
    try {
      interceptor(res);
    } catch {
      // ignore interceptor errors
    }
  }

  if (!res.ok) {
    throw await parseError(res);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    return (await res.text()) as unknown as T;
  }
  return (await res.json()) as T;
}

export async function uploadBinary<T>(
  path: string,
  body: Blob | ArrayBuffer,
  contentType: string
): Promise<T> {
  const headers = buildHeaders({ 'Content-Type': contentType }, false);
  const res = await fetch(`/api${path}`, {
    method: 'POST',
    headers,
    body,
    credentials: 'include',
  });

  if (!res.ok) {
    throw await parseError(res);
  }
  return (await res.json()) as T;
}

export const httpClient = {
  get: <T>(path: string) => httpRequest<T>(path, { method: 'GET' }),
  post: <T>(path: string, body?: unknown) =>
    httpRequest<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) =>
    httpRequest<T>(path, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined }),
  delete: <T>(path: string) => httpRequest<T>(path, { method: 'DELETE' }),
  uploadBinary,
};
