export class RequestError extends Error {
  constructor(public code: string, public status: number, public data: Record<string, unknown> = {}) { super(code); }
}

/** Calls our own API. Every failure becomes a short code that has a text in both languages. */
export async function request<T>(path: string, method: "GET" | "POST" | "PUT" = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch { throw new RequestError("offline", 0); }
  const data = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok) throw new RequestError(typeof data.error === "string" ? data.error : "other", res.status, data);
  return data as T;
}
