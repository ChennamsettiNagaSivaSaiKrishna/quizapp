export const API = `${import.meta.env.BASE_URL}api`;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * Calls the API. A busy server (503) is retried after its Retry-After,
 * and `onWait(seconds)` lets the screen say so.
 */
export async function api(path, { method = 'GET', body, retries = 4, onWait, keepalive = false } = {}) {
  const file = body instanceof Blob;
  for (let attempt = 0; ; attempt += 1) {
    let res;
    try {
      res = await fetch(`${API}${path}`, {
        method,
        credentials: 'same-origin',
        keepalive,
        headers: { 'X-Quiz-App': '1', ...(body !== undefined ? { 'Content-Type': file ? body.type : 'application/json' } : {}) },
        body: body === undefined ? undefined : file ? body : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'offline', 'You seem to be offline. Check your connection and try again.');
    }

    if (res.status === 503 && attempt < retries) {
      const wait = Math.min(30, Number(res.headers.get('Retry-After')) || 3);
      onWait?.(wait);
      await sleep(wait * 1000);
      continue;
    }
    if (res.status === 204) return null;

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('quiz:signed-out'));
      throw new ApiError(res.status, data.error || 'error', data.message || 'Something went wrong. Try again.');
    }
    return data;
  }
}
