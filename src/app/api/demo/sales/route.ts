import { json, route } from "@/server/http";

/** Test API: made-up sales that change with the date. */
export const GET = route(async () => {
  const day = Math.floor(Date.now() / 86_400_000);
  const orders = 12 + (day * 7) % 19;
  return json({ orders, total: Math.round(orders * (96 + (day * 13) % 60) * 100) / 100, best_seller: ["CAFE-250", "MIEL-500", "CACAO-1K"][day % 3] });
});
