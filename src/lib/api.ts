export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const NETWORK_ERROR_MESSAGE =
  "اتصال به سرور قطع شد. لطفاً چند ثانیه بعد دوباره تلاش کنید.";

function isNetworkFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return (
      msg.includes("failed to fetch") ||
      msg.includes("networkerror") ||
      msg.includes("load failed") ||
      msg.includes("network request failed")
    );
  }
  return false;
}

const DEFAULT_FETCH_TIMEOUT_MS = 15_000;
const AUTH_FETCH_TIMEOUT_MS = 8_000;

function isAbortError(error: unknown): boolean {
  if (typeof DOMException !== "undefined" && error instanceof DOMException) {
    return error.name === "AbortError";
  }
  return error instanceof Error && error.name === "AbortError";
}

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const timeoutMs = path.startsWith("/api/auth/")
    ? AUTH_FETCH_TIMEOUT_MS
    : DEFAULT_FETCH_TIMEOUT_MS;
  const controller = new AbortController();
  const externalSignal = init?.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(path, {
      credentials: "include",
      ...init,
      signal: controller.signal,
    });
  } catch (error) {
    if (isAbortError(error) || isNetworkFailure(error)) {
      throw new ApiError(0, NETWORK_ERROR_MESSAGE);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

function looksLikeHtml(text: string): boolean {
  const t = text.trimStart().toLowerCase();
  return t.startsWith("<!doctype") || t.startsWith("<html");
}

async function parseResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (looksLikeHtml(text)) {
    throw new ApiError(
      res.status || 502,
      "سرور یک صفحهٔ HTML فرستاده، نه JSON. مطمئن شوید بک‌اند روی پورت ۴۰۰۰ در حال اجراست یا مسیر `/api` درست پروکسی شده است.",
    );
  }

  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      throw new ApiError(res.status, text.trim().slice(0, 200) || res.statusText);
    }
  }

  if (!res.ok) {
    const msg =
      typeof data === "object" &&
      data !== null &&
      "error" in data &&
      typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : res.statusText;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await apiFetch(path, { cache: "no-store" });
  return parseResponse<T>(res);
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const res = await apiFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return parseResponse<T>(res);
}

export async function apiPut<T>(path: string, body: unknown): Promise<T> {
  const res = await apiFetch(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseResponse<T>(res);
}

export async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  const res = await apiFetch(path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseResponse<T>(res);
}

export async function apiDelete<T>(path: string): Promise<T> {
  const res = await apiFetch(path, { method: "DELETE" });
  return parseResponse<T>(res);
}
