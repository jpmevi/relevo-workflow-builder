import { createHash } from "node:crypto";
import { after } from "next/server";
import type { z } from "zod";

export class ApiError extends Error {
  constructor(public status: number, public code: string, public extra: Record<string, unknown> = {}) {
    super(code);
  }
}

export const json = (body: unknown, init: ResponseInit = {}) =>
  Response.json(body, { ...init, headers: { "Cache-Control": "no-store", ...init.headers } });

type Handler<P> = (req: Request, ctx: { params: Promise<P> }) => Promise<Response>;

/** Turns errors into short codes. Details stay in the server log. */
export function route<P = Record<string, never>>(handler: Handler<P>): Handler<P> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.code, ...e.extra }, { status: e.status });
      console.error(`${req.method} ${new URL(req.url).pathname}:`, e);
      return json({ error: "server" }, { status: 500 });
    }
  };
}

/** Changes are accepted only from our own pages. */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  let ok = false;
  try { ok = origin !== null && new URL(origin).host === host; } catch { ok = false; }
  if (!ok) throw new ApiError(403, "origin");
}

/** Reads at most `max` bytes, whatever the Content-Length header claims. */
export async function readText(req: Request, max: number): Promise<string> {
  if (Number(req.headers.get("content-length") ?? 0) > max) throw new ApiError(413, "too_large");
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); throw new ApiError(413, "too_large"); }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function parseJson<T>(raw: string, schema: z.ZodType<T>): T {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new ApiError(400, "bad_json"); }
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError(422, "invalid", { fields: result.error.issues.slice(0, 5).map((i) => i.path.join(".")) });
  return result.data;
}

export const body = async <T>(req: Request, schema: z.ZodType<T>, max = 256 * 1024): Promise<T> =>
  parseJson(await readText(req, max), schema);

/** Changes every day, so visits cannot be linked over time. */
export function visitorKey(req: Request): string {
  const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  return createHash("sha256").update(`${new Date().toISOString().slice(0, 10)}|${ip}`).digest("hex").slice(0, 24);
}

/** Keeps working after the response is sent. */
export function later(work: () => Promise<unknown>) {
  const safe = () => work().catch((e) => console.error("background work failed:", e));
  try { after(safe); } catch { void safe(); }
}

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function requireUuid(id: string) {
  if (!uuidPattern.test(id)) throw new ApiError(404, "not_found");
  return id;
}
