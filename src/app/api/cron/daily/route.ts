import { and, eq, gt, isNotNull, lte } from "drizzle-orm";
import { db } from "@/server/db";
import { abandoned, drive } from "@/server/executor";
import { startRun, triggerOf } from "@/server/flows";
import { ApiError, json, route } from "@/server/http";
import { allow } from "@/server/limits";
import { counters, flows, spaces, versions } from "@/server/schema";
import { removeExpired } from "@/server/session";

export const maxDuration = 60;
const DAILY_HOUR = 13;

/**
 * Runs once a day: daily flows, forgotten runs and clean-up. It needs no
 * password because calling it again on the same day, or too early, does nothing.
 */
export const GET = route(async (req) => {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) throw new ApiError(401, "unauthorized");
  const now = new Date();
  if (now.getUTCHours() < DAILY_HOUR && process.env.VERCEL) return json({ done: false });
  const day = now.toISOString().slice(0, 10);
  if (!(await allow(`daily:${day}`, 1, 48 * 3600))) return json({ done: false });

  let removed = 0;
  for (let n = 50; n === 50 && removed < 5_000; removed += n) n = await removeExpired(50);
  await db().delete(counters).where(lte(counters.resetsAt, Date.now()));
  for (const r of await abandoned(undefined, 20)) await drive(r.id, { budgetMs: 5_000 });

  const due = await db().select({ flow: flows, graph: versions.graph }).from(flows)
    .innerJoin(spaces, and(eq(spaces.id, flows.spaceId), gt(spaces.expiresAt, now)))
    .innerJoin(versions, and(eq(versions.flowId, flows.id), eq(versions.number, flows.activeVersion)))
    .where(isNotNull(flows.activeVersion)).limit(100);
  let started = 0;
  for (const { flow, graph } of due) {
    const trigger = triggerOf(graph);
    if (trigger?.type !== "schedule" || trigger.config.every !== "daily") continue;
    try {
      await startRun({ flow, graph, version: flow.activeVersion, source: "schedule", input: { date: day, time: now.toISOString().slice(11, 16) }, dedupeKey: `daily:${day}` });
      started++;
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
    }
  }
  return json({ done: true, removed, started });
});
