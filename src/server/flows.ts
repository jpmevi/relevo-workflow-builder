import { and, asc, count, desc, eq, gt, max, sql } from "drizzle-orm";
import { readField } from "@/engine/samples";
import { graphSchema } from "@/engine/schema";
import { isTrigger, LIMITS, type Data, type Graph, type InputField } from "@/engine/types";
import { validate } from "@/engine/graph";
import type { EventDto, FlowDto, RunDto, RunSummary } from "@/lib/api-types";
import { template, templateKeys, type Lang, type TemplateKey } from "@/lib/templates";
import { db } from "./db";
import { drive } from "./executor";
import { ApiError, later } from "./http";
import { events, flows, runs, spaces, steps, versions, type RunStatus } from "./schema";
import { hash, newToken, SPACE_HOURS } from "./session";
import { allow } from "./limits";

type FlowRow = typeof flows.$inferSelect;

const newFlow = (spaceId: string, key: TemplateKey, lang: Lang, position: number) => {
  const t = template(key, lang);
  return {
    spaceId, name: t.name, template: key, position, draft: t.graph, activeVersion: 1, chaos: t.chaos,
    formToken: newToken(24), hookToken: newToken(24), hookSecret: newToken(24),
  };
};

export async function createSpace(lang: Lang) {
  const token = newToken();
  const space = await db().transaction(async (tx) => {
    const [row] = await tx.insert(spaces).values({ tokenHash: hash(token), lang, expiresAt: new Date(Date.now() + SPACE_HOURS * 3600_000) }).returning();
    const created = await tx.insert(flows).values(templateKeys.map((k, i) => newFlow(row!.id, k, lang, i))).returning();
    await tx.insert(versions).values(created.map((f) => ({ flowId: f.id, number: 1, graph: f.draft })));
    return row!;
  });
  return { token, space };
}

/** Templates nobody has edited follow the language of the page. Edited flows are never touched. */
export async function switchLang(spaceId: string, lang: Lang) {
  await db().transaction(async (tx) => {
    await tx.update(spaces).set({ lang }).where(eq(spaces.id, spaceId));
    const untouched = await tx.select().from(flows).where(and(eq(flows.spaceId, spaceId), eq(flows.rev, 1), eq(flows.activeVersion, 1))).for("update");
    for (const f of untouched) {
      const t = template(f.template as TemplateKey, lang);
      await tx.update(flows).set({ name: t.name, draft: t.graph }).where(eq(flows.id, f.id));
      await tx.update(versions).set({ graph: t.graph }).where(and(eq(versions.flowId, f.id), eq(versions.number, 1)));
    }
  });
}

export async function addFlow(spaceId: string, key: TemplateKey, lang: Lang): Promise<string> {
  return db().transaction(async (tx) => {
    // Locks the space, so two requests at once cannot both take the last place.
    await tx.select({ id: spaces.id }).from(spaces).where(eq(spaces.id, spaceId)).for("update");
    const [n] = await tx.select({ n: count(), last: max(flows.position) }).from(flows).where(eq(flows.spaceId, spaceId));
    if (n!.n >= LIMITS.flowsPerSpace) throw new ApiError(429, "flow_limit", { max: LIMITS.flowsPerSpace });
    const [flow] = await tx.insert(flows).values(newFlow(spaceId, key, lang, (n!.last ?? 0) + 1)).returning();
    await tx.insert(versions).values({ flowId: flow!.id, number: 1, graph: flow!.draft });
    return flow!.id;
  });
}

const flowDto = (f: FlowRow, active: Graph | null): FlowDto => ({
  id: f.id, name: f.name, template: f.template, draft: f.draft, rev: f.rev, activeVersion: f.activeVersion, active,
  chaos: f.chaos, formToken: f.formToken, hookToken: f.hookToken, hookSecret: f.hookSecret,
});

export async function listFlows(spaceId: string): Promise<FlowDto[]> {
  const rows = await db().select({ flow: flows, active: versions.graph }).from(flows)
    .leftJoin(versions, and(eq(versions.flowId, flows.id), eq(versions.number, flows.activeVersion)))
    .where(eq(flows.spaceId, spaceId)).orderBy(asc(flows.position));
  return rows.map((r) => flowDto(r.flow, r.active));
}

/** Every read goes through the owner's space. Someone else's flow looks like it does not exist. */
export async function ownFlow(spaceId: string, id: string): Promise<FlowRow> {
  const [row] = await db().select().from(flows).where(and(eq(flows.id, id), eq(flows.spaceId, spaceId)));
  if (!row) throw new ApiError(404, "not_found");
  return row;
}

export async function saveDraft(spaceId: string, id: string, rev: number, graph: Graph, name: string) {
  const [row] = await db().update(flows).set({ draft: graph, name, rev: sql`${flows.rev} + 1`, updatedAt: new Date() })
    .where(and(eq(flows.id, id), eq(flows.spaceId, spaceId), eq(flows.rev, rev))).returning({ rev: flows.rev });
  if (row) return row.rev;
  const current = await ownFlow(spaceId, id);
  throw new ApiError(409, "stale", { rev: current.rev, draft: current.draft, name: current.name });
}

export async function publish(spaceId: string, id: string) {
  return db().transaction(async (tx) => {
    const [flow] = await tx.select().from(flows).where(and(eq(flows.id, id), eq(flows.spaceId, spaceId))).for("update");
    if (!flow) throw new ApiError(404, "not_found");
    const issues = validate(flow.draft);
    if (issues.length) throw new ApiError(422, "broken_flow", { issues });
    const [last] = await tx.select({ n: max(versions.number) }).from(versions).where(eq(versions.flowId, id));
    const number = (last!.n ?? 0) + 1;
    await tx.insert(versions).values({ flowId: id, number, graph: flow.draft });
    await tx.delete(versions).where(and(eq(versions.flowId, id), sql`${versions.number} <= ${number - LIMITS.versionsPerFlow}`));
    await tx.update(flows).set({ activeVersion: number }).where(eq(flows.id, id));
    return { number, graph: flow.draft };
  });
}

export async function restore(spaceId: string, id: string, number: number) {
  return db().transaction(async (tx) => {
    const [flow] = await tx.select().from(flows).where(and(eq(flows.id, id), eq(flows.spaceId, spaceId))).for("update");
    const [version] = flow ? await tx.select().from(versions).where(and(eq(versions.flowId, id), eq(versions.number, number))) : [];
    if (!flow || !version) throw new ApiError(404, "not_found");
    await tx.update(flows).set({ activeVersion: number, draft: version.graph, rev: flow.rev + 1 }).where(eq(flows.id, id));
    return { number, graph: version.graph, rev: flow.rev + 1 };
  });
}

export async function listVersions(spaceId: string, id: string) {
  await ownFlow(spaceId, id);
  const rows = await db().select().from(versions).where(eq(versions.flowId, id)).orderBy(desc(versions.number));
  return rows.map((v) => ({ number: v.number, createdAt: v.createdAt.toISOString(), blocks: v.graph.nodes.length }));
}

export const triggerOf = (graph: Graph) => graph.nodes.find((n) => isTrigger(n.type));

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Reads only the declared fields and converts them to their type. */
export function readPayload(fields: InputField[], raw: Record<string, unknown>): Data {
  const out: Data = {};
  const bad: string[] = [];
  for (const f of fields) {
    const v = Object.prototype.hasOwnProperty.call(raw, f.key) ? raw[f.key] : undefined;
    const s = typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? String(v).trim() : "";
    if (s === "") { if (f.required) bad.push(f.key); out[f.key] = null; continue; }
    if (s.length > 200) { bad.push(f.key); continue; }
    const value = readField(f, s);
    if (value === null || (f.type === "email" && !emailPattern.test(s))) bad.push(f.key);
    out[f.key] = value;
  }
  if (bad.length) throw new ApiError(422, "invalid", { fields: bad });
  return out;
}

type Start = { flow: FlowRow; graph: Graph; version: number | null; source: typeof runs.$inferSelect["source"]; input: Data; dedupeKey?: string | null };

/** Saves the run first and works on it after the answer is sent. */
export async function startRun({ flow, graph, version, source, input, dedupeKey = null }: Start) {
  const checked = graphSchema.safeParse(graph);
  if (!checked.success) throw new ApiError(422, "invalid");
  const issues = validate(checked.data);
  if (issues.length) throw new ApiError(422, "broken_flow", { issues });
  if (dedupeKey) {
    const [same] = await db().select({ id: runs.id }).from(runs).where(and(eq(runs.flowId, flow.id), eq(runs.dedupeKey, dedupeKey)));
    if (same) return { id: same.id, repeated: true };
  }
  if (!(await allow(`runs:${flow.spaceId}`, LIMITS.runsPerHour, 3600))) throw new ApiError(429, "run_limit", { max: LIMITS.runsPerHour });
  const chaos = flow.chaos && graph.nodes.some((n) => n.id === flow.chaos!.node) ? flow.chaos : null;
  const run = await db().transaction(async (tx) => {
    const [row] = await tx.insert(runs).values({ spaceId: flow.spaceId, flowId: flow.id, graph: checked.data, version, source, input, chaos, dedupeKey })
      .onConflictDoNothing({ target: [runs.flowId, runs.dedupeKey] }).returning({ id: runs.id });
    if (!row) return null;
    await tx.insert(events).values({ spaceId: flow.spaceId, runId: row.id, kind: "run", data: { status: "queued", source, flowId: flow.id, version, input } });
    return row;
  });
  if (!run) {
    const [same] = await db().select({ id: runs.id }).from(runs).where(and(eq(runs.flowId, flow.id), eq(runs.dedupeKey, dedupeKey!)));
    return { id: same!.id, repeated: true };
  }
  later(() => drive(run.id));
  return { id: run.id, repeated: false };
}

export async function activeGraph(flow: FlowRow): Promise<Graph | null> {
  if (flow.activeVersion === null) return null;
  const [v] = await db().select({ graph: versions.graph }).from(versions).where(and(eq(versions.flowId, flow.id), eq(versions.number, flow.activeVersion)));
  return v?.graph ?? null;
}

/** Finds a flow by its public address, only while its space is alive. */
export async function flowByToken(kind: "form" | "hook", token: string) {
  if (!/^[\w-]{32}$/.test(token)) return null;
  const column = kind === "form" ? flows.formToken : flows.hookToken;
  const [row] = await db().select({ flow: flows, lang: spaces.lang }).from(flows).innerJoin(spaces, eq(spaces.id, flows.spaceId))
    .where(and(eq(column, token), gt(spaces.expiresAt, new Date())));
  return row ?? null;
}

const summary = (r: typeof runs.$inferSelect): RunSummary => ({
  id: r.id, flowId: r.flowId, source: r.source, status: r.status as RunStatus, version: r.version, input: r.input,
  createdAt: r.createdAt.toISOString(), finishedAt: r.finishedAt?.toISOString() ?? null,
});

export async function listRuns(spaceId: string, flowId: string): Promise<RunSummary[]> {
  const rows = await db().select().from(runs).where(and(eq(runs.spaceId, spaceId), eq(runs.flowId, flowId))).orderBy(desc(runs.createdAt)).limit(30);
  return rows.map(summary);
}

export async function ownRun(spaceId: string, id: string) {
  const [run] = await db().select().from(runs).where(and(eq(runs.id, id), eq(runs.spaceId, spaceId)));
  if (!run) throw new ApiError(404, "not_found");
  return run;
}

export async function runDetail(spaceId: string, id: string): Promise<RunDto> {
  // Read the last event first: anything newer is then sent again by the live view, never lost.
  const [last] = await db().select({ id: max(events.id) }).from(events).where(and(eq(events.spaceId, spaceId), eq(events.runId, id)));
  const run = await ownRun(spaceId, id);
  const rows = await db().select().from(steps).where(eq(steps.runId, id));
  return {
    ...summary(run), graph: run.graph, lastEvent: last?.id ?? 0,
    steps: rows.map((s) => ({ nodeId: s.nodeId, status: s.status, attempt: s.attempt, input: s.input, output: s.output, error: s.error, attempts: s.attempts, until: s.nextAt?.getTime() ?? null, ms: s.ms })),
  };
}

export async function lastEvent(spaceId: string): Promise<number> {
  const [row] = await db().select({ id: max(events.id) }).from(events).where(eq(events.spaceId, spaceId));
  return row?.id ?? 0;
}

export async function eventsAfter(spaceId: string, after: number): Promise<EventDto[]> {
  const rows = await db().select().from(events).where(and(eq(events.spaceId, spaceId), gt(events.id, after))).orderBy(asc(events.id)).limit(200);
  return rows.map((e) => ({ id: e.id, runId: e.runId, nodeId: e.nodeId, kind: e.kind, data: e.data, at: e.at.getTime() }));
}
