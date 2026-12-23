import { samples } from "./samples";
import { binaryTransforms } from "./values";
import { isTrigger, portsOf, type FlowEdge, type FlowNode, type Graph, type Part, type Port, type Value } from "./types";

export type IssueCode =
  | "no_trigger" | "many_triggers" | "unreachable" | "cycle" | "missing_port"
  | "empty_field" | "unknown_ref" | "duplicate_key" | "bad_path" | "empty_flow";
export type Issue = { code: IssueCode; node?: string; field?: string; detail?: string };

export const edgeId = (source: string, port: Port, target: string) => `${source}:${port}:${target}`;

export function indexGraph(graph: Graph) {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const out = new Map<string, FlowEdge[]>();
  const into = new Map<string, FlowEdge[]>();
  for (const e of graph.edges) {
    (out.get(e.source) ?? out.set(e.source, []).get(e.source)!).push(e);
    (into.get(e.target) ?? into.set(e.target, []).get(e.target)!).push(e);
  }
  return { nodes, out, into };
}

/** Every block that runs before `id`. These are the ones whose data it may use. */
export function ancestors(graph: Graph, id: string): Set<string> {
  const { into } = indexGraph(graph);
  const seen = new Set<string>();
  const stack = [id];
  while (stack.length) {
    for (const e of into.get(stack.pop()!) ?? [])
      if (!seen.has(e.source)) { seen.add(e.source); stack.push(e.source); }
  }
  return seen;
}

/** Stable topological order. Blocks on a cycle are left out and returned separately. */
export function topoOrder(graph: Graph): { order: string[]; cyclic: string[] } {
  const { out } = indexGraph(graph);
  const degree = new Map(graph.nodes.map((n) => [n.id, 0]));
  for (const e of graph.edges) degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  const rank = new Map(graph.nodes.map((n, i) => [n.id, i]));
  const ready = graph.nodes.filter((n) => degree.get(n.id) === 0).map((n) => n.id);
  const order: string[] = [];
  while (ready.length) {
    const id = ready.shift()!;
    order.push(id);
    const next = (out.get(id) ?? []).slice().sort((a, b) => (a.port === "no" ? 1 : 0) - (b.port === "no" ? 1 : 0) || rank.get(a.target)! - rank.get(b.target)!);
    for (const e of next) {
      const d = degree.get(e.target)! - 1;
      degree.set(e.target, d);
      if (d === 0) ready.push(e.target);
    }
  }
  const done = new Set(order);
  return { order, cyclic: graph.nodes.filter((n) => !done.has(n.id)).map((n) => n.id) };
}

export type ConnectionProblem = "self" | "into_trigger" | "duplicate" | "cycle" | "missing" | "port";

/** Why a connection is not allowed, or null when it is fine. */
export function connectionProblem(graph: Graph, source: string, port: Port, target: string): ConnectionProblem | null {
  const s = graph.nodes.find((n) => n.id === source);
  const t = graph.nodes.find((n) => n.id === target);
  if (!s || !t) return "missing";
  if (source === target) return "self";
  if (!portsOf(s.type).includes(port)) return "port";
  if (isTrigger(t.type)) return "into_trigger";
  if (graph.edges.some((e) => e.source === source && e.target === target)) return "duplicate";
  if (ancestors(graph, source).has(target)) return "cycle";
  return null;
}

const blank = (v: Value) => v.every((p) => p.t === "text" && p.v.trim() === "");

/** Named value fields of a block, used by validation and by the editor. */
export function valueFields(n: FlowNode): { field: string; value: Value; required: boolean }[] {
  const f = (field: string, value: Value, required = true) => ({ field, value, required });
  switch (n.type) {
    case "form": case "webhook": case "schedule": return [];
    case "condition":
      return n.config.rules.flatMap((r, i) => [
        f(`rules.${i}.left`, r.left),
        ...(r.op === "empty" || r.op === "not_empty" ? [] : [f(`rules.${i}.right`, r.right)]),
      ]);
    case "transform":
      return n.config.outputs.flatMap((o, i) => [
        f(`outputs.${i}.a`, o.a),
        ...(binaryTransforms.has(o.op) ? [f(`outputs.${i}.b`, o.b, o.op !== "round")] : []),
      ]);
    case "pdf":
      return [
        f("heading", n.config.heading), f("to", n.config.to), f("concept", n.config.concept),
        f("amount", n.config.amount), f("note", n.config.note, false),
      ];
    case "table": return n.config.columns.map((c, i) => f(`columns.${i}.value`, c.value));
    case "http":
      return [
        f("path", n.config.path),
        ...(n.config.method === "POST" ? n.config.body.map((c, i) => f(`body.${i}.value`, c.value)) : []),
      ];
    case "notify": return [f("title", n.config.title), f("message", n.config.message)];
  }
}

const keysOf = (n: FlowNode): string[] => {
  switch (n.type) {
    case "form": case "webhook": return n.config.fields.map((f) => f.key);
    case "transform": return n.config.outputs.map((o) => o.key);
    case "table": return n.config.columns.map((c) => c.key);
    case "http": return n.config.body.map((c) => c.key);
    default: return [];
  }
};

/** All the reasons a flow cannot be activated. An empty list means it can run. */
export function validate(graph: Graph): Issue[] {
  if (graph.nodes.length === 0) return [{ code: "empty_flow" }];
  const issues: Issue[] = [];
  const { nodes, out, into } = indexGraph(graph);
  const triggers = graph.nodes.filter((n) => isTrigger(n.type));
  if (triggers.length === 0) issues.push({ code: "no_trigger" });
  if (triggers.length > 1) for (const t of triggers.slice(1)) issues.push({ code: "many_triggers", node: t.id });

  const { cyclic } = topoOrder(graph);
  // Only the blocks on the loop itself, not everything that comes after it.
  for (const id of cyclic) if (ancestors(graph, id).has(id)) issues.push({ code: "cycle", node: id });

  const fields = samples(graph);
  for (const n of graph.nodes) {
    if (!isTrigger(n.type) && !(into.get(n.id)?.length)) issues.push({ code: "unreachable", node: n.id });
    if (n.type === "condition" && !out.get(n.id)?.length) issues.push({ code: "missing_port", node: n.id });
    const keys = keysOf(n);
    const repeated = keys.find((k, i) => keys.indexOf(k) !== i);
    if (repeated) issues.push({ code: "duplicate_key", node: n.id, detail: repeated });
    const before = ancestors(graph, n.id);
    for (const { field, value, required } of valueFields(n)) {
      if (required && blank(value)) issues.push({ code: "empty_field", node: n.id, field });
      const lost = value.find((p): p is Extract<Part, { t: "ref" }> =>
        p.t === "ref" && (!before.has(p.node) || !nodes.has(p.node) || !(p.key in (fields[p.node] ?? {}))));
      if (lost) issues.push({ code: "unknown_ref", node: n.id, field, detail: lost.key });
    }
    if (n.type === "http") {
      const first = n.config.path[0];
      if (!blank(n.config.path) && (first?.t !== "text" || !/^\/(?!\/)/.test(first.v)))
        issues.push({ code: "bad_path", node: n.id, field: "path" });
    }
  }
  return issues;
}

/** Compares two flows by content. The order of the keys does not matter. */
export function sameGraph(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && sameGraph(x[k], y[k]));
}
