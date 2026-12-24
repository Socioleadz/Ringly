import axios, { type AxiosRequestConfig, type AxiosResponse, type Method } from 'axios';

// Centralized axios HTTP API client holding short-lived access JWT strictly in JS memory (never localStorage).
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

export interface ApiResponseLike {
  status: number;
  headers: {
    get: (name: string) => string | null;
  };
}

type ResponseInterceptor = (response: ApiResponseLike) => void;
const responseInterceptors: ResponseInterceptor[] = [];

export function addResponseInterceptor(fn: ResponseInterceptor): () => void {
  responseInterceptors.push(fn);
  return () => {
    const idx = responseInterceptors.indexOf(fn);
    if (idx !== -1) responseInterceptors.splice(idx, 1);
  };
}

const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 30_000,
  validateStatus: () => true,
});

function toResponseLike(res: AxiosResponse): ApiResponseLike {
  return {
    status: res.status,
    headers: {
      get: (name: string) => {
        const lower = name.toLowerCase();
        const raw = res.headers?.[lower] ?? res.headers?.[name];
        if (raw === undefined || raw === null) return null;
        return Array.isArray(raw) ? raw.join(', ') : String(raw);
      },
    },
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

function parseAxiosErrorResponse(res: AxiosResponse): ApiError {
  let code = 'REQUEST_FAILED';
  let message = `Request failed (${res.status})`;
  let details: unknown;
  const data = res.data as
    | { error?: { code?: string; message?: string; details?: unknown } | string }
    | string
    | undefined;

  if (data && typeof data === 'object' && 'error' in data) {
    if (typeof data.error === 'string') {
      message = data.error;
    } else if (data.error && typeof data.error === 'object') {
      code = data.error.code || code;
      message = data.error.message || message;
      details = data.error.details;
    }
  } else if (typeof data === 'string' && data.trim().length > 0) {
    try {
      const parsed = JSON.parse(data) as { error?: { code?: string; message?: string; details?: unknown } };
      if (parsed.error) {
        code = parsed.error.code || code;
        message = parsed.error.message || message;
        details = parsed.error.details;
      }
    } catch {
      message = data;
    }
  }
  return new ApiError(res.status, code, message, details);
}

export async function httpRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const hasJsonBody = Boolean(options.body && typeof options.body === 'string');
  const headers = buildHeaders(options.headers, hasJsonBody);
  const config: AxiosRequestConfig = {
    url: path,
    method: ((options.method || 'GET') as Method),
    headers,
    data: options.body,
    signal: options.signal ?? undefined,
  };

  let res: AxiosResponse;
  try {
    res = await api.request(config);
  } catch (err) {
    if (axios.isAxiosError(err)) {
      throw new ApiError(err.response?.status || 0, err.code || 'NETWORK_ERROR', err.message || 'Network error.');
    }
    throw err;
  }

  const responseLike = toResponseLike(res);
  for (const interceptor of responseInterceptors) {
    try {
      interceptor(responseLike);
    } catch {
      // ignore interceptor errors
    }
  }

  if (res.status < 200 || res.status >= 300) {
    throw parseAxiosErrorResponse(res);
  }

  const contentType = responseLike.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    return (typeof res.data === 'string' ? res.data : JSON.stringify(res.data)) as unknown as T;
  }
  return res.data as T;
}

export async function uploadBinary<T>(
  path: string,
  body: Blob | ArrayBuffer,
  contentType: string
): Promise<T> {
  const headers = buildHeaders({ 'Content-Type': contentType }, false);
  let res: AxiosResponse;
  try {
    res = await api.post(path, body, { headers, timeout: 60_000 });
  } catch (err) {
    if (axios.isAxiosError(err)) {
      throw new ApiError(err.response?.status || 0, err.code || 'NETWORK_ERROR', err.message || 'Upload failed.');
    }
    throw err;
  }

  if (res.status < 200 || res.status >= 300) {
    throw parseAxiosErrorResponse(res);
  }
  return res.data as T;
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
