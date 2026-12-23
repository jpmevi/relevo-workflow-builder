import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { LIMITS } from "@/engine/types";
import { activeGraph, flowByToken, readPayload, startRun, triggerOf } from "@/server/flows";
import { ApiError, json, parseJson, readText, route } from "@/server/http";
import { allow } from "@/server/limits";

export const maxDuration = 60;

function signatureMatches(secret: string, raw: string, header: string | null): boolean {
  const match = /^sha256=([0-9a-f]{64})$/i.exec(header ?? "");
  if (!match) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(match[1]!, "hex"));
}

export const POST = route<{ token: string }>(async (req, ctx) => {
  const { token } = await ctx.params;
  // Our own API block announces itself. A flow can never start another one.
  if (req.headers.get("user-agent")?.startsWith("Relevo-Demo/")) throw new ApiError(508, "loop");
  const found = await flowByToken("hook", token);
  if (!found) throw new ApiError(404, "not_found");
  if (!(await allow(`hook:${found.flow.id}`, 30, 60))) throw new ApiError(429, "too_fast");
  const raw = await readText(req, LIMITS.payloadBytes);
  const graph = await activeGraph(found.flow);
  const trigger = graph && triggerOf(graph);
  if (!graph || trigger?.type !== "webhook") throw new ApiError(404, "not_found");
  if (trigger.config.signed && !signatureMatches(found.flow.hookSecret, raw, req.headers.get("x-relevo-signature"))) throw new ApiError(401, "signature");
  const input = readPayload(trigger.config.fields, parseJson(raw, z.record(z.string(), z.unknown())));
  const key = req.headers.get("idempotency-key");
  const run = await startRun({ flow: found.flow, graph, version: found.flow.activeVersion, source: "webhook", input, dedupeKey: key && /^[\w:.-]{1,100}$/.test(key) ? `hook:${key}` : null });
  return json({ accepted: true, repeated: run.repeated }, { status: 202 });
});
