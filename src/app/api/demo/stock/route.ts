import { createHash } from "node:crypto";
import { json, route } from "@/server/http";

const catalog: Record<string, { stock: number; supplier: string; unit_cost: number }> = {
  "CAFE-250": { stock: 7, supplier: "Finca La Loma", unit_cost: 6.5 },
  "CACAO-1K": { stock: 42, supplier: "Cacao del Norte", unit_cost: 11.2 },
  "MIEL-500": { stock: 4, supplier: "Colmena Alta", unit_cost: 5.8 },
};

/** Test API with made-up data. The same code always gets the same answer. */
export const GET = route(async (req) => {
  const sku = (new URL(req.url).searchParams.get("sku") ?? "").slice(0, 40).toUpperCase();
  if (!/^[A-Z0-9-]{1,40}$/.test(sku)) return json({ error: "unknown_sku" }, { status: 404 });
  const n = createHash("sha256").update(sku).digest()[0]!;
  return json({ sku, ...(catalog[sku] ?? { stock: n % 30, supplier: "Bodega Central", unit_cost: 4 + (n % 9) }) });
});
