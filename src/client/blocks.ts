import { COLUMN, GRID } from "@/engine/arrange";
import { ancestors, edgeId } from "@/engine/graph";
import { samples } from "@/engine/samples";
import { text, type Data, type FlowNode, type Graph, type NodeType, type Port, type Scalar } from "@/engine/types";
import type { Dict } from "@/lib/i18n";

export const newId = () => `b${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;

/** Turns "Fecha de envío" into "fecha_de_envio" and avoids repeated names. */
export function slug(label: string, taken: readonly string[]): string {
  const base = label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+|_+$/g, "").slice(0, 26) || "dato";
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}_${n}`;
  return key;
}

export function createBlock(type: NodeType, t: Dict, x: number, y: number): FlowNode {
  const base = { id: newId(), name: t.types[type][0], x: snap(x), y: snap(y) };
  const field = { key: "value", label: t.block.value, type: "text" as const, required: true, sample: "abc" };
  switch (type) {
    case "form": return { ...base, type, config: { title: t.types.form[0], fields: [field] } };
    case "webhook": return { ...base, type, config: { signed: false, fields: [field] } };
    case "schedule": return { ...base, type, config: { every: "daily" } };
    case "condition": return { ...base, type, config: { match: "all", rules: [{ left: [], op: "gt", right: [] }] } };
    case "transform": return { ...base, type, config: { outputs: [{ key: "result", op: "upper", a: [], b: [] }] } };
    case "pdf": return { ...base, type, config: { heading: text(t.types.pdf[0]), to: [], concept: [], amount: [], note: [] } };
    case "table": return { ...base, type, config: { table: t.block.table, columns: [{ key: "value", value: [] }] } };
    case "http": return { ...base, type, config: { destination: "demo", method: "GET", path: text("/sales"), body: [] } };
    case "notify": return { ...base, type, config: { title: text(t.types.notify[0]), message: [] } };
  }
}

export const snap = (n: number) => Math.round(n / GRID) * GRID;

/** A free place near (x, y). */
export function freeSpot(graph: Graph, x: number, y: number) {
  let spot = { x: snap(x), y: snap(y) };
  const hit = () => graph.nodes.some((n) => Math.abs(n.x - spot.x) < 150 && Math.abs(n.y - spot.y) < 180);
  for (let i = 0; i < 200 && hit(); i++) spot = { x: spot.x, y: spot.y + 264 };
  return spot;
}

/** Adds a block after another one. If that one had a next block, the new block goes in between. */
export function insertAfter(graph: Graph, block: FlowNode, after: string, port: Port): Graph {
  const source = graph.nodes.find((n) => n.id === after)!;
  const old = graph.edges.filter((e) => e.source === after && e.port === port);
  const inline = old.length === 1 && block.type !== "form" && block.type !== "webhook" && block.type !== "schedule";
  const edges = graph.edges.filter((e) => !inline || e !== old[0]);
  edges.push({ id: edgeId(after, port, block.id), source: after, target: block.id, port });
  let nodes = graph.nodes;
  let place = { x: source.x + COLUMN, y: source.y };
  if (inline) {
    const next = old[0]!.target;
    const nextPort: Port = block.type === "condition" ? "yes" : "out";
    edges.push({ id: edgeId(block.id, nextPort, next), source: block.id, target: next, port: nextPort });
    const moved = new Set([next, ...graph.nodes.filter((n) => ancestors(graph, n.id).has(next)).map((n) => n.id)]);
    const target = graph.nodes.find((n) => n.id === next)!;
    if (target.x < source.x + COLUMN * 2) nodes = nodes.map((n) => (moved.has(n.id) ? { ...n, x: n.x + COLUMN } : n));
  } else place = freeSpot(graph, place.x, place.y);
  return { nodes: [...nodes, { ...block, ...place }], edges };
}

export type DataOption = { node: string; nodeName: string; type: NodeType; key: string; label: string; sample: Scalar };

/** What a block may use, with the name and an example of each value. */
export function dataOptions(graph: Graph, id: string): DataOption[] {
  const before = ancestors(graph, id);
  const example = samples(graph);
  return graph.nodes.filter((n) => before.has(n.id) && n.type !== "condition").flatMap((n) => optionsOf(n, example[n.id] ?? {}));
}
function optionsOf(n: FlowNode, example: Data): DataOption[] {
  return Object.entries(example).map(([key, sample]) => ({ node: n.id, nodeName: n.name, type: n.type, key, label: labelOf(n, key), sample }));
}
export function labelOf(n: FlowNode, key: string): string {
  if (n.type === "form" || n.type === "webhook") return n.config.fields.find((f) => f.key === key)?.label ?? key;
  return key.replaceAll("_", " ");
}

export const triggerBlock = (graph: Graph) => graph.nodes.find((n) => n.type === "form" || n.type === "webhook" || n.type === "schedule");

/** One short line that says what the block does. */
export function summaryOf(n: FlowNode, graph: Graph, t: Dict): string {
  const words = (v: (typeof n & { type: "notify" })["config"]["title"]) => v.map((p) => {
    if (p.t === "text") return p.v;
    const source = graph.nodes.find((x) => x.id === p.node);
    return source ? labelOf(source, p.key) : t.block.lost;
  }).join("").trim();
  switch (n.type) {
    case "form": return n.config.title;
    case "webhook": return n.config.fields.map((f) => f.label).join(", ");
    case "schedule": return t.block.frequencies[n.config.every];
    case "condition": {
      const r = n.config.rules[0]!;
      const right = r.op === "empty" || r.op === "not_empty" ? "" : words(r.right);
      return `${words(r.left) || "…"} ${t.opSigns[r.op]} ${right}${n.config.rules.length > 1 ? " +" + (n.config.rules.length - 1) : ""}`.trim();
    }
    case "transform": return n.config.outputs.map((o) => o.key.replaceAll("_", " ")).join(", ");
    case "pdf": return words(n.config.heading) || t.types.pdf[0];
    case "table": return n.config.table;
    case "http": return `${n.config.method} ${words(n.config.path)}`;
    case "notify": return words(n.config.title);
  }
}
