import { z } from "zod";
import { LIMITS } from "@/engine/types";
import { ownFlow, readPayload, startRun, triggerOf } from "@/server/flows";
import { ApiError, body, json, requireUuid, route, sameOrigin } from "@/server/http";
import { requireSpace } from "@/server/session";

export const maxDuration = 60;

const input = z.strictObject({ key: z.uuid(), values: z.record(z.string().max(32), z.union([z.string(), z.number()])) });

/** Runs the draft, so a change can be tried before it goes live. */
export const POST = route<{ id: string }>(async (req, ctx) => {
  sameOrigin(req);
  const space = await requireSpace(req);
  const flow = await ownFlow(space.id, requireUuid((await ctx.params).id));
  const { key, values } = await body(req, input, LIMITS.payloadBytes);
  const trigger = triggerOf(flow.draft);
  if (!trigger) throw new ApiError(422, "broken_flow", { issues: [{ code: "no_trigger" }] });
  const now = new Date().toISOString();
  const data = trigger.type === "form" || trigger.type === "webhook"
    ? readPayload(trigger.config.fields, values)
    : { date: now.slice(0, 10), time: now.slice(11, 16) };
  const run = await startRun({ flow, graph: flow.draft, version: null, source: trigger.type === "schedule" ? "manual" : "test", input: data, dedupeKey: key });
  return json(run, { status: 202 });
});
