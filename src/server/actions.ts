import { and, count, eq, sql } from "drizzle-orm";
import type { Data, FlowNode, Scalar, Value } from "@/engine/types";
import { conditionInput, runCondition, runTransform, transformInput } from "@/engine/logic";
import { resolve, show, toNumber, ValueError, type Outputs } from "@/engine/values";
import { db } from "./db";
import { ownOrigin } from "./origin";
import { renderPdf } from "./pdf";
import { FetchError, safeFetch, type Destination } from "./safe-fetch";
import { documents, notices, runs, spaces, tableRows, type Lang, type StepError } from "./schema";

/** `retry` separates a passing problem from one that will fail every time. */
export class StepFailure extends Error {
  constructor(public error: StepError, public retry: boolean) { super(error.code); }
}

export type StepContext = { run: typeof runs.$inferSelect; lang: Lang; outputs: Outputs };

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

const reader = (outputs: Outputs) => (v: Value) => cut(resolve(v, outputs));

/** Values from earlier blocks are escaped, so they cannot add path pieces or parameters. */
const pathOf = (path: Value, outputs: Outputs) => path.map((p) => (p.t === "text" ? p.v : encodeURIComponent(show(resolve([p], outputs))))).join("");

/** What goes into a block. Saved before it runs, so it can be read even when the block fails. */
export function inputOf(node: FlowNode, outputs: Outputs): Data {
  const read = reader(outputs);
  switch (node.type) {
    case "form": case "webhook": case "schedule": return {};
    case "condition": return conditionInput(node, outputs);
    case "transform": return transformInput(node, outputs);
    case "pdf": {
      const c = node.config;
      return { heading: read(c.heading), to: read(c.to), concept: read(c.concept), amount: read(c.amount), note: read(c.note) };
    }
    case "table": return Object.fromEntries(node.config.columns.map((c) => [c.key, read(c.value)]));
    case "notify": return { title: read(node.config.title), message: read(node.config.message) };
    case "http": return {
      request: `${node.config.method} ${pathOf(node.config.path, outputs)}`.slice(0, 300),
      ...(node.config.method === "POST" ? Object.fromEntries(node.config.body.map((b) => [b.key, read(b.value)])) : {}),
    };
  }
}

export async function execute(node: FlowNode, ctx: StepContext, input: Data): Promise<Data> {
  const { run, outputs, lang } = ctx;
  const effect = { spaceId: run.spaceId, runId: run.id, effectKey: `${run.id}:${node.id}` };
  try {
    switch (node.type) {
      case "form": case "webhook": case "schedule": return run.input;
      case "condition": return runCondition(node, outputs);
      case "transform": return runTransform(node, outputs);
      case "pdf": {
        const amount = toNumber(input.amount ?? null);
        if (amount === null) throw new ValueError("not_a_number", show(input.amount).slice(0, 60));
        const saved = await db().transaction(async (tx) => {
          const existing = await tx.select({ id: documents.id, number: documents.number }).from(documents).where(eq(documents.effectKey, effect.effectKey));
          if (existing[0]) return existing[0];
          const [seq] = await tx.update(spaces).set({ documentCount: sql`${spaces.documentCount} + 1` }).where(eq(spaces.id, run.spaceId)).returning({ n: spaces.documentCount });
          const number = `R-${String(seq!.n).padStart(4, "0")}`;
          const pdf = await renderPdf({ number, heading: show(input.heading), to: show(input.to), concept: show(input.concept), amount, note: show(input.note), date: run.createdAt, lang });
          const [row] = await tx.insert(documents).values({ ...effect, number, data: { ...input, amount }, pdf }).returning({ id: documents.id, number: documents.number });
          return row!;
        });
        return { number: saved.number, amount, file: `${saved.number}.pdf`, document_id: saved.id };
      }
      case "table": {
        const row = await db().transaction(async (tx) => {
          // Rows are numbered one at a time in each space.
          await tx.select({ id: spaces.id }).from(spaces).where(eq(spaces.id, run.spaceId)).for("update");
          const existing = await tx.select({ row: tableRows.row }).from(tableRows).where(eq(tableRows.effectKey, effect.effectKey));
          if (existing[0]) return existing[0].row;
          const [n] = await tx.select({ n: count() }).from(tableRows).where(and(eq(tableRows.spaceId, run.spaceId), eq(tableRows.table, node.config.table)));
          await tx.insert(tableRows).values({ ...effect, table: node.config.table, row: n!.n + 1, data: input });
          return n!.n + 1;
        });
        return { row, table: node.config.table };
      }
      case "notify":
        await db().insert(notices).values({ ...effect, title: show(input.title), message: show(input.message) }).onConflictDoNothing({ target: notices.effectKey });
        return { sent: true };
      case "http": {
        const c = node.config;
        const payload = Object.fromEntries(c.body.map((b) => [b.key, input[b.key] ?? null]));
        const res = await safeFetch({
          destination: destination(c.destination), path: pathOf(c.path, outputs), method: c.method,
          ...(c.method === "POST" ? { body: JSON.stringify(payload) } : {}),
          headers: { "Idempotency-Key": effect.effectKey },
        });
        if (res.status >= 500 || res.status === 429) throw new StepFailure({ code: "http_status", detail: String(res.status) }, true);
        if (res.status >= 400) throw new StepFailure({ code: "http_status", detail: String(res.status) }, false);
        let parsed: unknown = null;
        try { parsed = JSON.parse(res.text); } catch { throw new StepFailure({ code: "not_json" }, false); }
        return { status: res.status, ...flatten(parsed) };
      }
    }
  } catch (e) {
    if (e instanceof StepFailure) throw e;
    if (e instanceof ValueError) throw new StepFailure({ code: e.code, detail: e.detail }, false);
    if (e instanceof FetchError) throw new StepFailure({ code: `fetch_${e.code}`, detail: e.detail }, e.code === "timeout" || e.code === "unreachable");
    throw e;
  }
}
