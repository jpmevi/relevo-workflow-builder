import { z } from "zod";
import { createSpace, lastEvent, listFlows, switchLang } from "@/server/flows";
import { ApiError, body, json, later, route, sameOrigin, visitorKey } from "@/server/http";
import { allow } from "@/server/limits";
import { findSpace, removeExpired, spaceCookie } from "@/server/session";

/** Opens the visitor's space, or creates one with the four templates in it. */
export const POST = route(async (req) => {
  sameOrigin(req);
  const { lang } = await body(req, z.strictObject({ lang: z.enum(["en", "es"]) }), 1024);
  const known = await findSpace(req);
  if (known) {
    if (known.lang !== lang) await switchLang(known.id, lang);
    const [flows, last] = await Promise.all([listFlows(known.id), lastEvent(known.id)]);
    return json({ flows, lastEvent: last, expiresAt: known.expiresAt.toISOString() });
  }
  if (!(await allow(`spaces:${visitorKey(req)}`, 20, 3600))) throw new ApiError(429, "space_limit");
  const { token, space } = await createSpace(lang);
  later(() => removeExpired());
  return json(
    { flows: await listFlows(space.id), lastEvent: 0, expiresAt: space.expiresAt.toISOString() },
    { status: 201, headers: { "Set-Cookie": spaceCookie(token) } },
  );
});
