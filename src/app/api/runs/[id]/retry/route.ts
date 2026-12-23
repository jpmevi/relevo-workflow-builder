import { LIMITS } from "@/engine/types";
import { drive, retryRun } from "@/server/executor";
import { ownRun } from "@/server/flows";
import { ApiError, json, later, requireUuid, route, sameOrigin } from "@/server/http";
import { allow } from "@/server/limits";
import { requireSpace } from "@/server/session";

export const maxDuration = 60;

/** Continues from the block that failed, without repeating the ones that finished. */
export const POST = route<{ id: string }>(async (req, ctx) => {
  sameOrigin(req);
  const space = await requireSpace(req);
  const run = await ownRun(space.id, requireUuid((await ctx.params).id));
  if (!(await allow(`runs:${space.id}`, LIMITS.runsPerHour, 3600))) throw new ApiError(429, "run_limit", { max: LIMITS.runsPerHour });
  if (!(await retryRun(run))) throw new ApiError(409, "not_failed");
  later(() => drive(run.id));
  return json({ id: run.id }, { status: 202 });
});
