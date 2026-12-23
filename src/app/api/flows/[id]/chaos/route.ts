import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { ApiError, body, json, requireUuid, route, sameOrigin } from "@/server/http";
import { flows } from "@/server/schema";
import { requireSpace } from "@/server/session";

const input = z.strictObject({
  chaos: z.strictObject({ node: z.string().regex(/^[\w-]{1,40}$/), fails: z.number().int().min(1).max(4) }).nullable(),
});

/** Chooses which block fails on purpose, and how many times. */
export const PUT = route<{ id: string }>(async (req, ctx) => {
  sameOrigin(req);
  const space = await requireSpace(req);
  const id = requireUuid((await ctx.params).id);
  const { chaos } = await body(req, input, 1024);
  const [row] = await db().update(flows).set({ chaos }).where(and(eq(flows.id, id), eq(flows.spaceId, space.id))).returning({ id: flows.id });
  if (!row) throw new ApiError(404, "not_found");
  return json({ chaos });
});
