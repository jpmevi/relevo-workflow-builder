import { createHash } from "node:crypto";
import { json, readText, route } from "@/server/http";

/** Test API: the same Idempotency-Key always gets the same reservation. */
export const POST = route(async (req) => {
  const raw = await readText(req, 8 * 1024);
  const key = req.headers.get("idempotency-key") ?? raw;
  const n = createHash("sha256").update(key).digest().readUInt32BE(0);
  return json({ id: `RSV-${String(n % 10_000).padStart(4, "0")}`, eta_days: 1 + (n % 4) }, { status: 201 });
});
