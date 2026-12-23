import { and, count, eq, sql } from "drizzle-orm";
import type { Data, FlowNode, Scalar } from "@/engine/types";
import { runCondition, runTransform } from "@/engine/logic";
import { resolve, show, toNumber, ValueError, type Outputs } from "@/engine/values";
import { db } from "./db";
import { renderPdf } from "./pdf";
import { FetchError, safeFetch, type Destination } from "./safe-fetch";
import { documents, notices, runs, spaces, tableRows, type Lang, type StepError } from "./schema";

/** `retry` separates a passing problem from one that will fail every time. */
export class StepFailure extends Error {
  constructor(public error: StepError, public retry: boolean) { super(error.code); }
}

export type StepContext = { run: typeof runs.$inferSelect; lang: Lang; outputs: Outputs };
export type StepResult = { input: Data; output: Data };

export function ownOrigin(): string {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}` : (process.env.APP_ORIGIN ?? "http://localhost:3000");
}

/** The complete list of places the API block can reach. */
export function destination(key: "demo" | "rates"): Destination {
  if (key === "rates") return { origin: "https://api.frankfurter.dev", prefix: "/v1" };
  return { origin: ownOrigin(), prefix: "/api/demo", local: !process.env.VERCEL };
}

const cut = (v: Scalar, max = 500): Scalar => (typeof v === "string" && v.length > max ? `${v.slice(0, max)}…` : v);

/** Keeps simple values and one level of nesting, up to 16 fields. */
export function flatten(value: unknown): Data {
  const out: Data = {};
  const add = (key: string, v: unknown) => {
    const k = key.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+/, "").slice(0, 32);
    if (!k || Object.keys(out).length >= 16) return;
    if (v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[k] = cut(v, 300);
  };
  if (value && typeof value === "object" && !Array.isArray(value))
    for (const [k, v] of Object.entries(value).slice(0, 40)) {
      if (v && typeof v === "object" && !Array.isArray(v)) for (const [k2, v2] of Object.entries(v).slice(0, 16)) add(`${k}_${k2}`, v2);
      else add(k, v);
    }
  return out;
}

export async function execute(node: FlowNode, ctx: StepContext): Promise<StepResult> {
  const { run, outputs, lang } = ctx;
  const read = (v: Parameters<typeof resolve>[0]) => cut(resolve(v, outputs));
  const effect = { spaceId: run.spaceId, runId: run.id, effectKey: `${run.id}:${node.id}` };
  try {
    switch (node.type) {
      case "form": case "webhook": case "schedule": return { input: {}, output: run.input };
      case "condition": return runCondition(node, outputs);
      case "transform": return runTransform(node, outputs);
      case "pdf": {
        const c = node.config;
        const amount = toNumber(resolve(c.amount, outputs));
        if (amount === null) throw new ValueError("not_a_number", show(resolve(c.amount, outputs)).slice(0, 60));
        const input: Data = { heading: read(c.heading), to: read(c.to), concept: read(c.concept), amount, note: read(c.note) };
        const saved = await db().transaction(async (tx) => {
          const existing = await tx.select({ id: documents.id, number: documents.number }).from(documents).where(eq(documents.effectKey, effect.effectKey));
          if (existing[0]) return existing[0];
          const [seq] = await tx.update(spaces).set({ documentCount: sql`${spaces.documentCount} + 1` }).where(eq(spaces.id, run.spaceId)).returning({ n: spaces.documentCount });
          const number = `R-${String(seq!.n).padStart(4, "0")}`;
          const pdf = await renderPdf({ number, heading: show(input.heading), to: show(input.to), concept: show(input.concept), amount, note: show(input.note), date: run.createdAt, lang });
          const [row] = await tx.insert(documents).values({ ...effect, number, data: input, pdf }).returning({ id: documents.id, number: documents.number });
          return row!;
        });
        return { input, output: { number: saved.number, amount, file: `${saved.number}.pdf`, document_id: saved.id } };
      }
      case "table": {
        const input: Data = Object.fromEntries(node.config.columns.map((c) => [c.key, read(c.value)]));
        const row = await db().transaction(async (tx) => {
          const existing = await tx.select({ row: tableRows.row }).from(tableRows).where(eq(tableRows.effectKey, effect.effectKey));
          if (existing[0]) return existing[0].row;
          const [n] = await tx.select({ n: count() }).from(tableRows).where(and(eq(tableRows.spaceId, run.spaceId), eq(tableRows.table, node.config.table)));
          await tx.insert(tableRows).values({ ...effect, table: node.config.table, row: n!.n + 1, data: input });
          return n!.n + 1;
        });
        return { input, output: { row, table: node.config.table } };
      }
      case "notify": {
        const input = { title: read(node.config.title), message: read(node.config.message) };
        await db().insert(notices).values({ ...effect, title: show(input.title), message: show(input.message) }).onConflictDoNothing({ target: notices.effectKey });
        return { input, output: { sent: true } };
      }
      case "http": {
        const c = node.config;
        // Values from earlier blocks are escaped, so they cannot add path pieces or parameters.
        const path = c.path.map((p) => (p.t === "text" ? p.v : encodeURIComponent(show(resolve([p], outputs))))).join("");
        const payload = c.method === "POST" ? Object.fromEntries(c.body.map((b) => [b.key, read(b.value)])) : null;
        const res = await safeFetch({
          destination: destination(c.destination), path, method: c.method,
          ...(payload ? { body: JSON.stringify(payload) } : {}),
          headers: { "Idempotency-Key": effect.effectKey },
        });
        if (res.status >= 500 || res.status === 429) throw new StepFailure({ code: "http_status", detail: String(res.status) }, true);
        if (res.status >= 400) throw new StepFailure({ code: "http_status", detail: String(res.status) }, false);
        let parsed: unknown = null;
        try { parsed = JSON.parse(res.text); } catch { throw new StepFailure({ code: "not_json" }, false); }
        return { input: { request: `${c.method} ${path}`.slice(0, 300), ...payload }, output: { status: res.status, ...flatten(parsed) } };
      }
    }
  } catch (e) {
    if (e instanceof StepFailure) throw e;
    if (e instanceof ValueError) throw new StepFailure({ code: e.code, detail: e.detail }, false);
    if (e instanceof FetchError) throw new StepFailure({ code: `fetch_${e.code}`, detail: e.detail }, e.code === "timeout" || e.code === "unreachable");
    throw e;
  }
}
