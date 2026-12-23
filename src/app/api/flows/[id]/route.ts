import { z } from "zod";
import { graphSchema } from "@/engine/schema";
import { saveDraft } from "@/server/flows";
import { body, json, requireUuid, route, sameOrigin } from "@/server/http";
import { requireSpace } from "@/server/session";

const draft = z.strictObject({ rev: z.number().int().positive(), name: z.string().trim().min(1).max(60), graph: graphSchema });

export const PUT = route<{ id: string }>(async (req, ctx) => {
  sameOrigin(req);
  const space = await requireSpace(req);
  const id = requireUuid((await ctx.params).id);
  const { rev, graph, name } = await body(req, draft);
  return json({ rev: await saveDraft(space.id, id, rev, graph, name) });
});
