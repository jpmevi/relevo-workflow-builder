import { z } from "zod";
import { LIMITS } from "@/engine/types";
import { activeGraph, flowByToken, readPayload, startRun, triggerOf } from "@/server/flows";
import { ApiError, body, json, route, sameOrigin, visitorKey } from "@/server/http";
import { allow } from "@/server/limits";

export const maxDuration = 60;

const input = z.strictObject({ key: z.uuid(), values: z.record(z.string().max(32), z.string().max(200)) });

/** The public form. Its long random address is the only way in. */
export const POST = route<{ token: string }>(async (req, ctx) => {
  sameOrigin(req);
  const found = await flowByToken("form", (await ctx.params).token);
  if (!found) throw new ApiError(404, "not_found");
  if (!(await allow(`form:${visitorKey(req)}`, 20, 60))) throw new ApiError(429, "too_fast");
  const { key, values } = await body(req, input, LIMITS.payloadBytes);
  const graph = await activeGraph(found.flow);
  const trigger = graph && triggerOf(graph);
  if (!graph || trigger?.type !== "form") throw new ApiError(404, "not_found");
  const run = await startRun({ flow: found.flow, graph, version: found.flow.activeVersion, source: "form", input: readPayload(trigger.config.fields, values), dedupeKey: key });
  return json({ ok: true, repeated: run.repeated }, { status: 202 });
});
