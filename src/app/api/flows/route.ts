import { z } from "zod";
import { templateKeys } from "@/lib/templates";
import { addFlow, listFlows } from "@/server/flows";
import { body, json, route, sameOrigin } from "@/server/http";
import { requireSpace } from "@/server/session";

export const POST = route(async (req) => {
  sameOrigin(req);
  const space = await requireSpace(req);
  const { template, lang } = await body(req, z.strictObject({ template: z.enum(templateKeys), lang: z.enum(["en", "es"]) }), 1024);
  const id = await addFlow(space.id, template, lang);
  return json({ id, flows: await listFlows(space.id) }, { status: 201 });
});
