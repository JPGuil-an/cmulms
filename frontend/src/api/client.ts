import axios, { AxiosError } from 'axios';

export const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_BASE_URL ?? ''}/api/v1`,
  withCredentials: true,
  withXSRFToken: true,
  headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
});

/** While an exam is open, every request carries the device fingerprint (for device-change flags). */
export function setDeviceFingerprint(fp: string | null) {
  if (fp) api.defaults.headers.common['X-Device-Fingerprint'] = fp;
  else delete api.defaults.headers.common['X-Device-Fingerprint'];
}

/** The XSRF token Sanctum keeps in a cookie, for requests made without axios. */
export function xsrfToken(): string | null {
  const m = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/.exec(document.cookie);
  return m ? decodeURIComponent(m[1]) : null;
}

let csrfReady: Promise<unknown> | null = null;

/** Sanctum SPA auth: fetch the CSRF cookie once before the first state-changing request. */
export function ensureCsrf(force = false) {
  if (!csrfReady || force) {
    csrfReady = axios
      .get(`${import.meta.env.VITE_API_BASE_URL ?? ''}/sanctum/csrf-cookie`, { withCredentials: true })
      .catch((e) => {
        csrfReady = null; // do not cache a failure; retry on the next request
        throw e;
      });
  }
  return csrfReady;
}

api.interceptors.request.use(async (config) => {
  if (config.method && !['get', 'head', 'options'].includes(config.method.toLowerCase())) {
    await ensureCsrf();
  }
  return config;
});

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors: Record<string, string[]> = {},
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
  get code(): string | undefined {
    return this.data.code as string | undefined;
  }
}

type ErrorBody = { message?: string; errors?: Record<string, string[]> } & Record<string, unknown>;

/** Listeners for global auth events (401 → logged out, 403 password_change_required). */
type Listener = (e: ApiError) => void;
const listeners = new Set<Listener>();
export const onApiError = (l: Listener) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError<ErrorBody>) => {
    // CSRF token expired: refresh once and retry.
    if (error.response?.status === 419 && error.config && !(error.config as { _retried?: boolean })._retried) {
      (error.config as { _retried?: boolean })._retried = true;
      await ensureCsrf(true);
      return api.request(error.config);
    }
    const status = error.response?.status ?? 0;
    const body = (error.response?.data ?? {}) as ErrorBody;
    const message =
      status === 0
        ? 'Cannot reach the server. Check your connection.'
        : body.message || (status >= 500 ? 'The server is unavailable right now. Please try again shortly.' : error.message || 'Request failed.');
    const e = new ApiError(status, message, body.errors ?? {}, body);
    listeners.forEach((l) => l(e));
    return Promise.reject(e);
  },
);

/** Trigger a browser download for an authenticated file endpoint. */
export async function downloadFile(path: string, fallbackName: string) {
  const res = await api.get(path, { responseType: 'blob' });
  const cd = (res.headers['content-disposition'] as string | undefined) ?? '';
  const name = /filename="?([^";]+)"?/.exec(cd)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
