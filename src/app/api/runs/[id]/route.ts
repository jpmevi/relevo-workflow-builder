import { runDetail } from "@/server/flows";
import { json, requireUuid, route } from "@/server/http";
import { requireSpace } from "@/server/session";

export const GET = route<{ id: string }>(async (req, ctx) => {
  const space = await requireSpace(req);
  return json(await runDetail(space.id, requireUuid((await ctx.params).id)));
});
