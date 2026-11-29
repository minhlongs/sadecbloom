let currentCsrfToken = '';

export function setCsrfToken(token: string): void {
  currentCsrfToken = token;
}

export type ApiErrorCode =
  | 'ACCESS_SESSION_EXPIRED'
  | 'ACCOUNT_REVOKED'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR';

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  errorCode?: ApiErrorCode;
}

export async function apiFetch<T>(
  path: string,
  options: { method?: string; body?: unknown; headers?: Record<string, string> } = {}
): Promise<ApiResult<T>> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(currentCsrfToken && method !== 'GET' ? { 'x-csrf-token': currentCsrfToken } : {}),
    ...(options.headers ?? {}),
  };

  try {
    const res = await fetch(path, {
      method,
      headers,
      credentials: 'include',
      redirect: 'manual',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    if (res.type === 'opaqueredirect' || res.status === 401) {
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return {
        ok: false,
        status: res.status || 401,
        errorCode: 'ACCESS_SESSION_EXPIRED',
        error:
          typeof json.error === 'string'
            ? json.error
            : 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại (dữ liệu ngoại tuyến vẫn được giữ an toàn).',
      };
    }

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const rawCode =
        typeof json.code === 'string'
          ? json.code
          : typeof json.errorCode === 'string'
            ? json.errorCode
            : '';
      const rawError = typeof json.error === 'string' ? json.error : '';
      const isAccountRevoked =
        res.status === 403 &&
        (rawCode === 'ACCOUNT_REVOKED' || rawError.includes('ACCOUNT_REVOKED'));

      return {
        ok: false,
        status: res.status,
        errorCode: isAccountRevoked ? 'ACCOUNT_REVOKED' : 'HTTP_ERROR',
        error: rawError || `Lỗi máy chủ (HTTP ${res.status})`,
      };
    }
    return { ok: true, status: res.status, data: json as T };
  } catch {
    return {
      ok: false,
      status: 0,
      errorCode: 'NETWORK_ERROR',
      error: 'Không thể kết nối máy chủ (đang ngoại tuyến hoặc mạng không ổn định).',
    };
  }
}
