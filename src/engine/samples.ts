import { resolve, toNumber, transform, type Outputs } from "./values";
import type { Data, FlowNode, Graph, InputField, NodeOf, Scalar } from "./types";
import { topoOrder } from "./graph";

export function readField(f: InputField, raw: string): Scalar {
  return f.type === "number" ? toNumber(raw) : raw;
}

/** Example output of every block, so data can be picked by looking at it. */
export function samples(graph: Graph): Outputs {
  const { order, cyclic } = topoOrder(graph);
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const result: Outputs = {};
  for (const id of [...order, ...cyclic]) result[id] = sampleOf(byId.get(id)!, result);
  return result;
}

function sampleOf(n: FlowNode, known: Outputs): Data {
  switch (n.type) {
    case "form":
    case "webhook":
      return Object.fromEntries(n.config.fields.map((f) => [f.key, readField(f, f.sample)]));
    case "schedule": return { date: "2026-01-15", time: "13:00" };
    case "condition": return { result: true };
    case "transform":
      return Object.fromEntries(n.config.outputs.map((o) => {
        try { return [o.key, transform(o.op, resolve(o.a, known), resolve(o.b, known))]; }
        catch { return [o.key, null]; }
      }));
    case "pdf": return { number: "R-0001", amount: resolve(n.config.amount, known), file: "R-0001.pdf" };
    case "table": return { row: 1, table: n.config.table };
    case "http": return httpSample(n);
    case "notify": return { sent: true };
  }
}

/** Example answers of the allowed destinations. */
export function httpSample(n: NodeOf<"http">): Data {
  if (n.config.destination === "rates")
    return { status: 200, amount: 1, base: "USD", date: "2026-01-15", rates_eur: 0.92 };
  const first = n.config.path[0];
  const path = first?.t === "text" ? first.v : "";
  if (path.startsWith("/stock")) return { status: 200, sku: "CAFE-250", stock: 7, supplier: "Finca La Loma", unit_cost: 6.5 };
  if (path.startsWith("/sales")) return { status: 200, orders: 18, total: 2340.5, best_seller: "CAFE-250" };
  if (path.startsWith("/reservations")) return { status: 201, id: "RSV-4821", eta_days: 2 };
  return { status: 200 };
}
