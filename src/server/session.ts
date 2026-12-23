import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, inArray, lte } from "drizzle-orm";
import { db } from "./db";
import { ApiError } from "./http";
import { spaces } from "./schema";

export const SPACE_HOURS = 24;
const secure = () => process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES;
const cookieName = () => (secure() ? "__Host-relevo" : "relevo");

export const hash = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

export function spaceCookie(token: string) {
  return `${cookieName()}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SPACE_HOURS * 3600}${secure() ? "; Secure" : ""}`;
}

function readToken(req: Request): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === cookieName() && value && /^[\w-]{43}$/.test(value)) return value;
  }
  return null;
}

export type Space = typeof spaces.$inferSelect;

export async function findSpace(req: Request): Promise<Space | null> {
  const token = readToken(req);
  if (!token) return null;
  const [row] = await db().select().from(spaces)
    .where(and(eq(spaces.tokenHash, hash(token)), gt(spaces.expiresAt, new Date())));
  return row ?? null;
}

export async function requireSpace(req: Request): Promise<Space> {
  const space = await findSpace(req);
  if (!space) throw new ApiError(401, "no_space");
  return space;
}

/** Deleting a space removes everything in it. */
export async function removeExpired(limit = 50) {
  const old = db().select({ id: spaces.id }).from(spaces).where(lte(spaces.expiresAt, new Date())).limit(limit);
  return (await db().delete(spaces).where(inArray(spaces.id, old)).returning({ id: spaces.id })).length;
}
