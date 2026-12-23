import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
const store = globalThis as unknown as { relevoDb?: Db };

/** Opened on first use, so pages that need no data never touch the database. */
export function db(): Db {
  if (store.relevoDb) return store.relevoDb;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const pool = new pg.Pool({ connectionString, max: 5, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 10_000 });
  pool.on("error", (error) => console.error("idle database connection failed:", error.message));
  return (store.relevoDb = drizzle(pool, { schema }));
}
