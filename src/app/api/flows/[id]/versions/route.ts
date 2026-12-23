import { z } from "zod";
import { listVersions, restore } from "@/server/flows";
import { body, json, requireUuid, route, sameOrigin } from "@/server/http";
import { requireSpace } from "@/server/session";

export const GET = route<{ id: string }>(async (req, ctx) => {
  const space = await requireSpace(req);
  return json(await listVersions(space.id, requireUuid((await ctx.params).id)));
});

/** Goes back to an earlier version. */
export const POST = route<{ id: string }>(async (req, ctx) => {
  sameOrigin(req);
  const space = await requireSpace(req);
  const { number } = await body(req, z.strictObject({ number: z.number().int().positive() }), 1024);
  return json(await restore(space.id, requireUuid((await ctx.params).id), number));
});
