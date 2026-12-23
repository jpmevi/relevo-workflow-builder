import { desc, eq } from "drizzle-orm";
import type { ResultsDto } from "@/lib/api-types";
import { db } from "@/server/db";
import { json, route } from "@/server/http";
import { documents, notices, tableRows } from "@/server/schema";
import { requireSpace } from "@/server/session";

export const GET = route(async (req) => {
  const { id } = await requireSpace(req);
  const [docs, rows, messages] = await Promise.all([
    db().select({ id: documents.id, runId: documents.runId, number: documents.number, data: documents.data, createdAt: documents.createdAt })
      .from(documents).where(eq(documents.spaceId, id)).orderBy(desc(documents.createdAt)).limit(30),
    db().select({ id: tableRows.id, runId: tableRows.runId, table: tableRows.table, row: tableRows.row, data: tableRows.data, createdAt: tableRows.createdAt })
      .from(tableRows).where(eq(tableRows.spaceId, id)).orderBy(desc(tableRows.createdAt)).limit(100),
    db().select({ id: notices.id, runId: notices.runId, title: notices.title, message: notices.message, createdAt: notices.createdAt })
      .from(notices).where(eq(notices.spaceId, id)).orderBy(desc(notices.createdAt)).limit(30),
  ]);
  const iso = <T extends { createdAt: Date }>(list: T[]) => list.map((x) => ({ ...x, createdAt: x.createdAt.toISOString() }));
  const result: ResultsDto = { documents: iso(docs), rows: iso(rows), notices: iso(messages) };
  return json(result);
});
