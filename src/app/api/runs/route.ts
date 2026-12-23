import { listRuns } from "@/server/flows";
import { json, requireUuid, route } from "@/server/http";
import { requireSpace } from "@/server/session";

export const GET = route(async (req) => {
  const space = await requireSpace(req);
  return json(await listRuns(space.id, requireUuid(new URL(req.url).searchParams.get("flow") ?? "")));
});
