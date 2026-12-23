import { createHmac, randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FlowDto, RunDto, SessionDto } from "@/lib/api-types";
import type { FlowNode, Graph } from "@/engine/types";
import { edgeId } from "@/engine/graph";
import { drive } from "@/server/executor";
import { db } from "@/server/db";
import { documents, events, flows, notices, runs, spaces, steps, tableRows } from "@/server/schema";
import * as session from "@/app/api/session/route";
import * as newFlow from "@/app/api/flows/route";
import * as flow from "@/app/api/flows/[id]/route";
import * as publishRoute from "@/app/api/flows/[id]/publish/route";
import * as versionsRoute from "@/app/api/flows/[id]/versions/route";
import * as runRoute from "@/app/api/flows/[id]/run/route";
import * as chaosRoute from "@/app/api/flows/[id]/chaos/route";
import * as runsRoute from "@/app/api/runs/route";
import * as runDetailRoute from "@/app/api/runs/[id]/route";
import * as retryRoute from "@/app/api/runs/[id]/retry/route";
import * as results from "@/app/api/results/route";
import * as documentRoute from "@/app/api/documents/[id]/route";
import * as form from "@/app/api/forms/[token]/route";
import * as hook from "@/app/api/hooks/[token]/route";
import * as live from "@/app/api/live/route";
import * as stock from "@/app/api/demo/stock/route";

const ORIGIN = "http://relevo.test";
type Ctx = { params: Promise<never> };
type RouteFn = (req: Request, ctx: Ctx) => Promise<Response>;
type Options = { cookie?: string; body?: unknown; raw?: string; params?: Record<string, string>; headers?: Record<string, string>; method?: string; path?: string; origin?: string | null };

function call(fn: unknown, o: Options = {}) {
  const payload = o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body));
  const headers = new Headers({ host: "relevo.test", ...(o.cookie ? { cookie: o.cookie } : {}), ...o.headers });
  if (o.origin !== null) headers.set("origin", o.origin ?? ORIGIN);
  return (fn as RouteFn)(
    new Request(`${ORIGIN}${o.path ?? "/"}`, { method: o.method ?? (payload === undefined ? "GET" : "POST"), headers, ...(payload === undefined ? {} : { body: payload }) }),
    { params: Promise.resolve(o.params ?? {}) as Promise<never> },
  );
}

async function visitor() {
  const res = await call(session.POST, { body: { lang: "en" }, headers: { "x-real-ip": randomUUID() } });
  expect(res.status).toBe(201);
  const setCookie = res.headers.get("set-cookie")!;
  const data = (await res.json()) as SessionDto;
  return { cookie: setCookie.split(";")[0]!, setCookie, flows: data.flows, order: data.flows[0]! };
}
type Visitor = Awaited<ReturnType<typeof visitor>>;

const detail = async (v: Visitor, id: string) => (await (await call(runDetailRoute.GET, { cookie: v.cookie, params: { id } })).json()) as RunDto;
async function finished(v: Visitor, id: string, ms = 15_000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 40))) {
    const run = await detail(v, id);
    if (run.status === "succeeded" || run.status === "failed") return run;
  }
  throw new Error("the run did not finish");
}
const order = { customer: "Ana", item: "Tea", total: "148" };
const start = (v: Visitor, f: FlowDto, values: Record<string, string>, key: string = randomUUID()) => call(runRoute.POST, { cookie: v.cookie, params: { id: f.id }, body: { key, values } });
const chaos = (v: Visitor, f: FlowDto, value: unknown) => call(chaosRoute.PUT, { cookie: v.cookie, params: { id: f.id }, method: "PUT", body: { chaos: value } });
const saveGraph = (v: Visitor, f: FlowDto, graph: Graph, rev = f.rev) => call(flow.PUT, { cookie: v.cookie, params: { id: f.id }, method: "PUT", body: { rev, name: f.name, graph } });
const statuses = (run: RunDto) => Object.fromEntries(run.steps.map((s) => [s.nodeId, s.status]));

let demo: http.Server;
beforeAll(async () => {
  if (!process.env.DATABASE_URL?.includes("test")) throw new Error("These tests need DATABASE_URL to point at a test database");
  await db().execute(sql`truncate spaces, counters cascade`);
  // The API block makes real requests, so the test API is served over a real socket.
  demo = http.createServer(async (req, res) => {
    const answer = await call(stock.GET, { path: req.url! });
    res.writeHead(answer.status, { "Content-Type": "application/json" }).end(await answer.text());
  });
  await new Promise<void>((r) => demo.listen(0, "127.0.0.1", r));
  process.env.APP_ORIGIN = `http://127.0.0.1:${(demo.address() as AddressInfo).port}`;
});
afterAll(() => { demo.close(); });

describe("running a flow", () => {
  let v: Visitor;
  beforeEach(async () => { v = await visitor(); });

  it("fails on purpose, retries by itself and finishes with the three results", async () => {
    const { id } = await (await start(v, v.order, order)).json();
    const run = await finished(v, id);
    expect(run.status).toBe("succeeded");
    const invoice = run.steps.find((s) => s.nodeId === "invoice")!;
    expect(invoice.attempts.map((a) => a.error?.code ?? "ok")).toEqual(["simulated", "simulated", "ok"]);
    const gap = Date.parse(invoice.attempts[2]!.startedAt) - Date.parse(invoice.attempts[1]!.startedAt);
    expect(gap).toBeGreaterThan(Date.parse(invoice.attempts[1]!.startedAt) - Date.parse(invoice.attempts[0]!.startedAt));

    const r = await (await call(results.GET, { cookie: v.cookie })).json();
    expect(r.rows).toMatchObject([{ table: "Orders", row: 1, data: { customer: "Ana", total: 148 } }]);
    expect(r.notices).toMatchObject([{ title: "New order from Ana", message: "Tea for $148" }]);
    const pdf = await call(documentRoute.GET, { cookie: v.cookie, params: { id: r.documents[0].id } });
    expect(pdf.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");

    const log = await db().select().from(events).where(eq(events.runId, id)).orderBy(events.id);
    expect(log.map((e) => `${e.nodeId ?? "run"}:${e.data.status}`)).toEqual([
      "run:queued", "order:running", "order:succeeded", "over100:running", "over100:succeeded", "invoice:running", "invoice:retrying", "invoice:running",
      "invoice:retrying", "invoice:running", "invoice:succeeded", "orders:running", "orders:succeeded", "team:running", "team:succeeded", "run:succeeded",
    ]);
  });

  it("skips the invoice for small orders", async () => {
    const { id } = await (await start(v, v.order, { ...order, total: "40" })).json();
    expect(statuses(await finished(v, id))).toEqual({ order: "succeeded", over100: "succeeded", invoice: "skipped", orders: "succeeded", team: "succeeded" });
  });

  it("calls the test API for real", async () => {
    const f = v.flows[2]!;
    const { id } = await (await start(v, f, { sku: "MIEL-500", sold: "2" })).json();
    const run = await finished(v, id);
    expect(run.steps.find((s) => s.nodeId === "check")!.output).toMatchObject({ status: 200, stock: 4, supplier: "Colmena Alta" });
    expect(run.status).toBe("succeeded");
  });

  it("runs again from the block that failed, without repeating the rest", async () => {
    await chaos(v, v.order, { node: "team", fails: 4 });
    const { id } = await (await start(v, v.order, order)).json();
    const failed = await finished(v, id, 25_000);
    expect(failed.status).toBe("failed");
    expect(statuses(failed)).toMatchObject({ invoice: "succeeded", orders: "succeeded", team: "failed" });
    expect(failed.steps.find((s) => s.nodeId === "team")!.input).toEqual({ title: "New order from Ana", message: "Tea for $148" });
    expect((await call(retryRoute.POST, { cookie: v.cookie, params: { id }, body: {} })).status).toBe(202);
    const done = await finished(v, id);
    expect(done.status).toBe("succeeded");
    expect(done.steps.find((s) => s.nodeId === "invoice")!.attempts).toHaveLength(1);
    for (const t of [documents, tableRows, notices]) expect(await db().select({ id: t.id }).from(t).where(eq(t.runId, id))).toHaveLength(1);
    expect((await call(retryRoute.POST, { cookie: v.cookie, params: { id }, body: {} })).status).toBe(409);
  });

  it("continues after the server stops half way, without doing anything twice", async () => {
    await chaos(v, v.order, null);
    const { id } = await (await start(v, v.order, order)).json();
    await finished(v, id);
    // Same state as a crash right after the invoice and the row were created, before the step was saved.
    await db().delete(steps).where(sql`${steps.runId} = ${id} and ${steps.nodeId} = 'team'`);
    await db().update(steps).set({ status: "running", output: null, attempt: 1 }).where(sql`${steps.runId} = ${id} and ${steps.nodeId} = 'orders'`);
    await db().update(steps).set({ status: "succeeded" }).where(sql`${steps.runId} = ${id} and ${steps.nodeId} = 'invoice'`);
    await db().update(runs).set({ status: "running", leaseOwner: randomUUID(), leaseUntil: new Date(Date.now() + 60_000) }).where(eq(runs.id, id));

    await drive(id);
    expect((await detail(v, id)).status).toBe("running"); // someone else still holds it
    await db().update(runs).set({ leaseUntil: new Date(Date.now() - 1) }).where(eq(runs.id, id));
    await Promise.all([drive(id), drive(id), drive(id)]);
    const run = await finished(v, id);
    expect(run.status).toBe("succeeded");
    expect(run.steps.find((s) => s.nodeId === "invoice")!.attempts).toHaveLength(1);
    expect(run.steps.find((s) => s.nodeId === "orders")!.output).toEqual({ row: 1, table: "Orders" });
    for (const t of [documents, tableRows, notices]) expect(await db().select({ id: t.id }).from(t).where(eq(t.runId, id))).toHaveLength(1);
  });

  it("hands over when time runs out and another worker finishes", async () => {
    await db().update(flows).set({ chaos: null }).where(eq(flows.id, v.order.id));
    const [row] = await db().insert(runs).values({ spaceId: (await db().select().from(flows).where(eq(flows.id, v.order.id)))[0]!.spaceId, flowId: v.order.id, graph: v.order.draft, source: "test", input: { customer: "Ana", item: "Tea", total: 148 } }).returning();
    await drive(row!.id, { budgetMs: 0 });
    expect((await detail(v, row!.id)).status).toBe("running");
    await drive(row!.id);
    expect((await detail(v, row!.id)).status).toBe("succeeded");
  });

  it("starts one run when the same request arrives twice", async () => {
    const key = randomUUID();
    const answers = await Promise.all([start(v, v.order, order, key), start(v, v.order, order, key)].map(async (r) => (await r).json()));
    expect(answers[0].id).toBe(answers[1].id);
    expect(await db().select().from(runs).where(eq(runs.flowId, v.order.id))).toHaveLength(1);
  });

  it("sends the events to the live view", async () => {
    await start(v, v.order, { ...order, total: "10" });
    const abort = new AbortController();
    const res = await (live.GET as unknown as RouteFn)(new Request(`${ORIGIN}/api/live?after=0`, { headers: { cookie: v.cookie }, signal: abort.signal }), { params: Promise.resolve({}) as Promise<never> });
    const reader = res.body!.getReader();
    let seen = "";
    while (!seen.includes('"kind":"run","data":{"status":"succeeded"}')) seen += new TextDecoder().decode((await reader.read()).value);
    abort.abort();
    await reader.cancel();
    expect(seen).toContain('"nodeId":"invoice","kind":"step","data":{"status":"skipped"}');
  });
});

describe("private spaces", () => {
  it("lets each visitor see only their own space", async () => {
    const [a, b] = [await visitor(), await visitor()];
    const { id } = await (await start(a, a.order, order)).json();
    await finished(a, id);
    const doc = (await (await call(results.GET, { cookie: a.cookie })).json()).documents[0].id;
    const f = { id: a.order.id };
    const as = { cookie: b.cookie };
    const attempts = await Promise.all([
      call(runDetailRoute.GET, { ...as, params: { id } }),
      call(documentRoute.GET, { ...as, params: { id: doc } }),
      call(retryRoute.POST, { ...as, params: { id }, body: {} }),
      call(publishRoute.POST, { ...as, params: f, body: {} }),
      call(versionsRoute.GET, { ...as, params: f }),
      call(versionsRoute.POST, { ...as, params: f, body: { number: 1 } }),
      saveGraph(b, a.order, a.order.draft),
      chaos(b, a.order, null),
      start(b, a.order, order),
    ]);
    expect(attempts.map((r) => r.status)).toEqual(Array(9).fill(404));
    expect(await (await call(runsRoute.GET, { ...as, path: `/api/runs?flow=${a.order.id}` })).json()).toEqual([]);
    expect(await (await call(results.GET, as)).json()).toEqual({ documents: [], rows: [], notices: [] });
  });

  it("needs a valid cookie and stores only its hash", async () => {
    const v = await visitor();
    expect(v.setCookie).toMatch(/HttpOnly; SameSite=Lax/);
    expect((await call(results.GET)).status).toBe(401);
    expect((await call(results.GET, { cookie: `relevo=${"A".repeat(43)}` })).status).toBe(401);
    const token = v.cookie.split("=")[1]!;
    expect(await db().select().from(spaces).where(eq(spaces.tokenHash, token))).toHaveLength(0);
  });

  it("closes after 24 hours, also for the public addresses", async () => {
    const v = await visitor();
    const [f] = await db().select().from(flows).where(eq(flows.id, v.order.id));
    await db().update(spaces).set({ expiresAt: new Date(Date.now() - 1) }).where(eq(spaces.id, f!.spaceId));
    expect((await call(results.GET, { cookie: v.cookie })).status).toBe(401);
    expect((await call(form.POST, { params: { token: v.order.formToken }, body: { key: randomUUID(), values: order } })).status).toBe(404);
    await visitor();
    await expect.poll(async () => (await db().select().from(spaces).where(eq(spaces.id, f!.spaceId))).length).toBe(0);
  });
});

it("changes the language of the templates, but not of edited flows", async () => {
  const v = await visitor();
  expect((await saveGraph(v, v.flows[1]!, v.flows[1]!.draft)).status).toBe(200);
  const s = (await (await call(session.POST, { cookie: v.cookie, body: { lang: "es" } })).json()) as SessionDto;
  expect(s.flows.map((f) => f.name)).toEqual(["Pedido a factura", "Client request", "Alerta de inventario", "Reporte diario"]);
  expect(s.flows[0]!.active!.nodes[0]!.name).toBe("Llega un pedido");
});

describe("what arrives at the server", () => {
  it("refuses changes from other sites", async () => {
    const v = await visitor();
    for (const origin of ["https://evil.example", "null", null])
      expect((await call(runRoute.POST, { cookie: v.cookie, params: { id: v.order.id }, body: { key: randomUUID(), values: order }, origin })).status).toBe(403);
  });

  it("refuses broken, oversized and invented flows", async () => {
    const v = await visitor();
    const g = v.order.draft;
    expect((await saveGraph(v, v.order, { ...g, nodes: [{ ...g.nodes[0]!, type: "shell" } as unknown as FlowNode] })).status).toBe(422);
    expect((await saveGraph(v, v.order, { nodes: Array.from({ length: 121 }, (_, i) => ({ ...g.nodes[4]!, id: `n${i}` })), edges: [] })).status).toBe(422);
    expect((await call(flow.PUT, { cookie: v.cookie, params: { id: v.order.id }, method: "PUT", raw: "x".repeat(300_000) })).status).toBe(413);
    expect((await call(flow.PUT, { cookie: v.cookie, params: { id: v.order.id }, method: "PUT", raw: "{" })).status).toBe(400);
  });

  it("does not publish or run a flow with a loop", async () => {
    const v = await visitor();
    const g = v.order.draft;
    expect((await saveGraph(v, v.order, { ...g, edges: [...g.edges, { id: edgeId("team", "out", "over100"), source: "team", target: "over100", port: "out" }] })).status).toBe(200);
    const res = await call(publishRoute.POST, { cookie: v.cookie, params: { id: v.order.id }, body: {} });
    expect(res.status).toBe(422);
    expect((await res.json()).issues.map((i: { code: string }) => i.code)).toContain("cycle");
    expect((await start(v, v.order, order)).status).toBe(422);
  });

  it("checks each form field", async () => {
    const v = await visitor();
    const res = await start(v, v.order, { customer: "Ana", item: "", total: "lots" });
    expect(await res.json()).toEqual({ error: "invalid", fields: ["item", "total"] });
  });

  it("warns when another tab saved first", async () => {
    const v = await visitor();
    expect((await saveGraph(v, v.order, v.order.draft)).status).toBe(200);
    expect((await saveGraph(v, v.order, v.order.draft)).status).toBe(409);
  });
});

describe("versions", () => {
  it("runs the active version from the public form until a new one is published", async () => {
    const v = await visitor();
    const params = { id: v.order.id };
    await chaos(v, v.order, null);
    const shorter: Graph = { nodes: v.order.draft.nodes.filter((n) => n.id !== "team"), edges: v.order.draft.edges.filter((e) => e.target !== "team") };
    await saveGraph(v, v.order, shorter);
    const send = async () => {
      expect((await call(form.POST, { params: { token: v.order.formToken }, body: { key: randomUUID(), values: order } })).status).toBe(202);
      const list = await (await call(runsRoute.GET, { cookie: v.cookie, path: `/api/runs?flow=${v.order.id}` })).json();
      const run = await finished(v, list[0].id);
      return [run.version, run.steps.length];
    };
    expect(await send()).toEqual([1, 5]);
    expect((await (await call(publishRoute.POST, { cookie: v.cookie, params, body: {} })).json()).number).toBe(2);
    expect(await send()).toEqual([2, 4]);
    expect((await call(versionsRoute.POST, { cookie: v.cookie, params, body: { number: 1 } })).status).toBe(200);
    expect(await send()).toEqual([1, 5]);
  });
});

describe("webhooks", () => {
  const send = (token: string, raw: string, headers = {}) => call(hook.POST, { params: { token }, raw, headers, origin: null });
  it("accepts the right address only, and repeats nothing", async () => {
    const f = (await visitor()).flows[2]!;
    const raw = JSON.stringify({ sku: "CAFE-250", sold: 1, extra: "ignored" });
    expect((await send("x".repeat(32), raw)).status).toBe(404);
    expect((await send(f.formToken, raw)).status).toBe(404);
    expect(await (await send(f.hookToken, raw, { "idempotency-key": "sale-1" })).json()).toEqual({ accepted: true, repeated: false });
    expect(await (await send(f.hookToken, raw, { "idempotency-key": "sale-1" })).json()).toEqual({ accepted: true, repeated: true });
    expect((await send(f.hookToken, JSON.stringify({ sku: "x".repeat(20_000) }))).status).toBe(413);
    expect((await send(f.hookToken, raw, { "user-agent": "Relevo-Demo/1.0" })).status).toBe(508);
  });
  it("checks the signature when it is turned on", async () => {
    const v = await visitor();
    const f = v.flows[2]!;
    const signed: Graph = { ...f.draft, nodes: f.draft.nodes.map((n) => (n.type === "webhook" ? { ...n, config: { ...n.config, signed: true } } : n)) };
    await saveGraph(v, f, signed);
    await call(publishRoute.POST, { cookie: v.cookie, params: { id: f.id }, body: {} });
    const raw = JSON.stringify({ sku: "CAFE-250", sold: 1 });
    const good = `sha256=${createHmac("sha256", f.hookSecret).update(raw).digest("hex")}`;
    expect((await send(f.hookToken, raw)).status).toBe(401);
    expect((await send(f.hookToken, `${raw} `, { "x-relevo-signature": good })).status).toBe(401);
    expect((await send(f.hookToken, raw, { "x-relevo-signature": good })).status).toBe(202);
  });
});

describe("limits", () => {
  it("limits flows and runs per visitor", async () => {
    const v = await visitor();
    const add = () => call(newFlow.POST, { cookie: v.cookie, body: { template: "order", lang: "en" } });
    expect((await Promise.all(Array.from({ length: 6 }, add))).map((r) => r.status).sort()).toEqual([201, 201, 201, 201, 429, 429]);
    const [f] = await db().select().from(flows).where(eq(flows.id, v.order.id));
    await db().execute(sql`insert into counters values (${`runs:${f!.spaceId}`}, 60, ${Date.now() + 60_000})`);
    const res = await start(v, v.order, order);
    expect([res.status, await res.json()]).toEqual([429, { error: "run_limit", max: 60 }]);
  });
});
