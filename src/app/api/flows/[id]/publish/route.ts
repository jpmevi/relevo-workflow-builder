import { publish } from "@/server/flows";
import { json, requireUuid, route, sameOrigin } from "@/server/http";
import { requireSpace } from "@/server/session";

export const POST = route<{ id: string }>(async (req, ctx) => {
  sameOrigin(req);
  const space = await requireSpace(req);
  return json(await publish(space.id, requireUuid((await ctx.params).id)));
});
