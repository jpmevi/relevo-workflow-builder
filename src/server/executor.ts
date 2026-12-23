import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { validate } from "@/engine/graph";
import { backoff, decide, rerunSet, type Steps } from "@/engine/runner";
import { graphSchema } from "@/engine/schema";
import { LIMITS } from "@/engine/types";
import type { Outputs } from "@/engine/values";
import { execute, inputOf, StepFailure } from "./actions";
import { db } from "./db";
import { events, runs, spaces, steps, type Attempt, type EventData, type StepError } from "./schema";

const LEASE_MS = 15_000;
/** Below the function limit, so there is always time to hand the run over cleanly. */
const BUDGET_MS = 45_000;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

class LostLease extends Error {}
type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
type StepPatch = Partial<typeof steps.$inferInsert>;

async function claim(runId: string, owner: string) {
  const now = new Date();
  const [run] = await db().update(runs)
    .set({ leaseOwner: owner, leaseUntil: new Date(now.getTime() + LEASE_MS), status: "running" })
    .where(and(eq(runs.id, runId), inArray(runs.status, ["queued", "running"]), or(isNull(runs.leaseUntil), lt(runs.leaseUntil, now))))
    .returning();
  return run ?? null;
}

/**
 * Runs a flow to the end, or until time is up. Every change is saved together
 * with its event, and only while this worker still owns the run.
 */
export async function drive(runId: string, options: { budgetMs?: number } = {}): Promise<void> {
  const owner = randomUUID();
  const run = await claim(runId, owner);
  if (!run) return;
  const deadline = Date.now() + (options.budgetMs ?? BUDGET_MS);

  const save = <T>(work: (tx: Tx) => Promise<T>) => db().transaction(async (tx) => {
    const held = await tx.update(runs).set({ leaseUntil: new Date(Date.now() + LEASE_MS) })
      .where(and(eq(runs.id, runId), eq(runs.leaseOwner, owner))).returning({ id: runs.id });
    if (!held.length) throw new LostLease();
    return work(tx);
  });
  const log = (tx: Tx, kind: "run" | "step", nodeId: string | null, data: EventData) =>
    tx.insert(events).values({ spaceId: run.spaceId, runId, nodeId, kind, data });
  const setStep = (tx: Tx, nodeId: string, patch: StepPatch) =>
    tx.insert(steps).values({ runId, nodeId, status: "waiting", ...patch }).onConflictDoUpdate({ target: [steps.runId, steps.nodeId], set: patch });

  try {
    // The saved copy is checked again: nothing runs on trust.
    const parsed = graphSchema.safeParse(run.graph);
    if (!parsed.success || validate(parsed.data).length) {
      await finish("failed");
      return;
    }
    const graph = parsed.data;
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    const [space] = await db().select({ lang: spaces.lang }).from(spaces).where(eq(spaces.id, run.spaceId));

    while (Date.now() < deadline) {
      const rows = await db().select().from(steps).where(eq(steps.runId, runId));
      const state: Steps = Object.fromEntries(rows.map((r) => [r.nodeId, { status: r.status, attempt: r.attempt, output: r.output, nextAt: r.nextAt?.getTime() ?? null }]));
      const next = decide(graph, state, Date.now());

      if (next.do === "finish") { await finish(next.status); return; }
      if (next.do === "wait") {
        const ms = next.until - Date.now();
        if (Date.now() + ms > deadline) break;
        await sleep(Math.max(0, Math.min(ms, LEASE_MS / 3)));
        await save(async () => undefined);
        continue;
      }
      if (next.do === "skip") {
        await save(async (tx) => {
          for (const nodeId of next.nodes) {
            await setStep(tx, nodeId, { status: "skipped", finishedAt: new Date() });
            await log(tx, "step", nodeId, { status: "skipped" });
          }
        });
        continue;
      }

      const node = byId.get(next.node)!;
      const attempt = next.attempt;
      const previous = rows.find((r) => r.nodeId === node.id)?.attempts ?? [];
      const outputs: Outputs = Object.fromEntries(rows.map((r) => [r.nodeId, r.output ?? undefined]));
      const input = inputOf(node, outputs);
      const startedAt = new Date();
      await save(async (tx) => {
        await setStep(tx, node.id, { status: "running", attempt, input, startedAt, nextAt: null, error: null });
        await log(tx, "step", node.id, { status: "running", attempt, input });
      });

      const record = (error: StepError | null): Attempt[] =>
        [...previous, { n: attempt, startedAt: startedAt.toISOString(), ms: Date.now() - startedAt.getTime(), error }].slice(-12);
      try {
        if (attempt > LIMITS.maxAttempts) throw new StepFailure({ code: "interrupted" }, false);
        if (run.chaos?.node === node.id && attempt <= run.chaos.fails) {
          await sleep(350);
          throw new StepFailure({ code: "simulated" }, true);
        }
        const output = await execute(node, { run, lang: space?.lang ?? "en", outputs }, input);
        const attempts = record(null);
        const ms = attempts.at(-1)!.ms;
        await save(async (tx) => {
          await setStep(tx, node.id, { status: "succeeded", output, error: null, attempts, finishedAt: new Date(), ms });
          await log(tx, "step", node.id, { status: "succeeded", attempt, ms, output });
        });
      } catch (e) {
        if (e instanceof LostLease) throw e;
        if (!(e instanceof StepFailure)) console.error(`run ${runId}, block ${node.id}:`, e);
        const failure = e instanceof StepFailure ? e : new StepFailure({ code: "internal" }, true);
        const attempts = record(failure.error);
        const ms = attempts.at(-1)!.ms;
        const again = failure.retry && attempt < LIMITS.maxAttempts;
        const nextAt = again ? new Date(Date.now() + backoff(attempt)) : null;
        await save(async (tx) => {
          await setStep(tx, node.id, { status: again ? "retrying" : "failed", error: failure.error, attempts, nextAt, finishedAt: again ? null : new Date(), ms });
          await log(tx, "step", node.id, { status: again ? "retrying" : "failed", attempt, ms, error: failure.error, ...(nextAt ? { until: nextAt.getTime() } : {}) });
        });
      }
    }
    // Out of time: let go, so the next worker can continue at once.
    await db().update(runs).set({ leaseOwner: null, leaseUntil: null }).where(and(eq(runs.id, runId), eq(runs.leaseOwner, owner)));
  } catch (e) {
    if (!(e instanceof LostLease)) throw e;
  }

  async function finish(status: "succeeded" | "failed") {
    await save(async (tx) => {
      await tx.update(runs).set({ status, finishedAt: new Date(), leaseOwner: null, leaseUntil: null }).where(eq(runs.id, runId));
      await log(tx, "run", null, { status });
    });
  }
}

/** Clears the failed block and what follows. Finished blocks keep their results. */
export async function retryRun(run: typeof runs.$inferSelect): Promise<boolean> {
  return db().transaction(async (tx) => {
    const [reopened] = await tx.update(runs).set({ status: "queued", finishedAt: null, chaos: null, leaseOwner: null, leaseUntil: null })
      .where(and(eq(runs.id, run.id), eq(runs.status, "failed"))).returning({ id: runs.id });
    if (!reopened) return false;
    const rows = await tx.select().from(steps).where(eq(steps.runId, run.id));
    const state: Steps = Object.fromEntries(rows.map((r) => [r.nodeId, { status: r.status, attempt: r.attempt, output: r.output, nextAt: null }]));
    const reset = rerunSet(run.graph, state);
    if (reset.length)
      await tx.update(steps).set({ status: "waiting", error: null, nextAt: null, finishedAt: null, attempt: sql`0` })
        .where(and(eq(steps.runId, run.id), inArray(steps.nodeId, reset)));
    await tx.insert(events).values({ spaceId: run.spaceId, runId: run.id, kind: "run", data: { status: "resumed", flowId: run.flowId } });
    return true;
  });
}

/** Runs whose worker disappeared. Called by the live view and by the daily job. */
export async function abandoned(spaceId?: string, limit = 5) {
  const now = new Date();
  return db().select({ id: runs.id }).from(runs).where(and(
    inArray(runs.status, ["queued", "running"]),
    or(lt(runs.leaseUntil, now), and(isNull(runs.leaseUntil), lt(runs.createdAt, new Date(now.getTime() - 3_000)))),
    ...(spaceId ? [eq(runs.spaceId, spaceId)] : []),
  )).limit(limit);
}
