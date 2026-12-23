import { sql } from "drizzle-orm";
import { db } from "./db";
import { counters } from "./schema";

/** Fixed-window counter in one atomic statement. Returns false once `max` is passed. */
export async function allow(bucket: string, max: number, seconds: number): Promise<boolean> {
  const now = Date.now();
  const resetsAt = now + seconds * 1000;
  const [row] = await db().insert(counters).values({ bucket, hits: 1, resetsAt })
    .onConflictDoUpdate({
      target: counters.bucket,
      set: {
        hits: sql`case when ${counters.resetsAt} <= ${now} then 1 else ${counters.hits} + 1 end`,
        resetsAt: sql`case when ${counters.resetsAt} <= ${now} then ${resetsAt} else ${counters.resetsAt} end`,
      },
    })
    .returning({ hits: counters.hits });
  return row!.hits <= max;
}
