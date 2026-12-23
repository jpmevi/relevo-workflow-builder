import { and, eq } from "drizzle-orm";
import { db } from "@/server/db";
import { ApiError, requireUuid, route } from "@/server/http";
import { documents } from "@/server/schema";
import { requireSpace } from "@/server/session";

export const GET = route<{ id: string }>(async (req, ctx) => {
  const space = await requireSpace(req);
  const id = requireUuid((await ctx.params).id);
  const [doc] = await db().select({ pdf: documents.pdf, number: documents.number }).from(documents).where(and(eq(documents.id, id), eq(documents.spaceId, space.id)));
  if (!doc) throw new ApiError(404, "not_found");
  return new Response(new Uint8Array(doc.pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${doc.number}.pdf"`, "Cache-Control": "private, no-store" },
  });
});
