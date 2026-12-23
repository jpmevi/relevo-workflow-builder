import { abandoned, drive } from "@/server/executor";
import { eventsAfter } from "@/server/flows";
import { ApiError, route } from "@/server/http";
import { allow } from "@/server/limits";
import { requireSpace } from "@/server/session";

export const maxDuration = 60;
const LIFETIME_MS = 50_000;

/**
 * Sends new events as they are saved. Each connection ends by itself and the
 * page opens another one only while someone is looking at it.
 */
export const GET = route(async (req) => {
  const space = await requireSpace(req);
  if (!(await allow(`live:${space.id}`, 240, 3600))) throw new ApiError(429, "live_limit");
  const from = req.headers.get("last-event-id") ?? new URL(req.url).searchParams.get("after") ?? "0";
  let cursor = /^\d{1,15}$/.test(from) ? Number(from) : 0;
  const end = Date.now() + LIFETIME_MS;
  const encoder = new TextEncoder();
  let open = true;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (s: string) => { if (open) try { controller.enqueue(encoder.encode(s)); } catch { open = false; } };
      req.signal.addEventListener("abort", () => { open = false; });
      send("retry: 1000\n\n");
      let quiet = 0;
      let tick = 0;
      try {
        while (open && Date.now() < end) {
          const fresh = await eventsAfter(space.id, cursor);
          for (const e of fresh) { cursor = e.id; send(`id: ${e.id}\ndata: ${JSON.stringify(e)}\n\n`); }
          quiet = fresh.length ? 0 : quiet + 1;
          // Picks up runs whose server stopped half way.
          if (tick++ % 8 === 0) for (const r of await abandoned(space.id)) void drive(r.id, { budgetMs: Math.max(5_000, end - Date.now()) }).catch((e) => console.error("resume failed:", e));
          if (quiet && quiet % 15 === 0) send(": still here\n\n");
          await new Promise((done) => setTimeout(done, quiet > 40 ? 1200 : 400));
        }
        if (open) { send("event: bye\ndata: {}\n\n"); controller.close(); }
      } catch (e) {
        console.error("live view:", e);
        try { controller.close(); } catch { /* already closed */ }
      }
    },
    cancel() { open = false; },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
  });
});
