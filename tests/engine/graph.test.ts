import { describe, expect, it } from "vitest";
import { arrange, COLUMN } from "@/engine/arrange";
import { ancestors, connectionProblem, edgeId, topoOrder, validate } from "@/engine/graph";
import { samples } from "@/engine/samples";
import { graphSchema } from "@/engine/schema";
import { ref, text, type FlowNode, type Graph, type Port } from "@/engine/types";
import { template, templateKeys } from "@/lib/templates";

const step = (id: string): FlowNode => ({ id, type: "notify", name: id, x: 0, y: 0, config: { title: text("a"), message: text("b") } });
const start: FlowNode = { id: "s", type: "schedule", name: "s", x: 0, y: 0, config: { every: "daily" } };
const link = (source: string, target: string, port: Port = "out") => ({ id: edgeId(source, port, target), source, target, port });
const codes = (g: Graph) => validate(g).map((i) => i.code);

describe("templates", () => {
  for (const lang of ["en", "es"] as const) for (const key of templateKeys)
    it(`${key} (${lang}) is ready to run`, () => {
      const { graph } = template(key, lang);
      expect(graphSchema.safeParse(graph).success).toBe(true);
      expect(validate(graph)).toEqual([]);
    });
});

describe("order and connections", () => {
  const graph: Graph = { nodes: [step("c"), step("b"), start, step("a")], edges: [link("s", "a"), link("a", "b"), link("b", "c")] };

  it("runs blocks after everything they depend on", () => {
    expect(topoOrder(graph)).toEqual({ order: ["s", "a", "b", "c"], cyclic: [] });
    expect([...ancestors(graph, "c")].sort()).toEqual(["a", "b", "s"]);
  });
  it("explains why a connection is not possible", () => {
    expect(connectionProblem(graph, "c", "out", "a")).toBe("cycle");
    expect(connectionProblem(graph, "a", "out", "a")).toBe("self");
    expect(connectionProblem(graph, "a", "out", "s")).toBe("into_trigger");
    expect(connectionProblem(graph, "a", "out", "b")).toBe("duplicate");
    expect(connectionProblem(graph, "a", "yes", "c")).toBe("port");
    expect(connectionProblem(graph, "a", "out", "c")).toBeNull();
  });
});

describe("validation", () => {
  it("finds loops and marks only the blocks inside them", () => {
    const issues = validate({ nodes: [start, step("a"), step("b"), step("after")], edges: [link("s", "a"), link("a", "b"), link("b", "a"), link("b", "after")] });
    expect(issues.filter((i) => i.code === "cycle").map((i) => i.node)).toEqual(["a", "b"]);
  });
  it("finds loose blocks, empty fields and missing starts", () => {
    expect(codes({ nodes: [], edges: [] })).toEqual(["empty_flow"]);
    expect(codes({ nodes: [step("a")], edges: [] })).toEqual(["no_trigger", "unreachable"]);
    const blank: FlowNode = { id: "a", type: "notify", name: "a", x: 0, y: 0, config: { title: text("  "), message: text("ok") } };
    expect(validate({ nodes: [start, blank], edges: [link("s", "a")] })).toEqual([{ code: "empty_field", node: "a", field: "title" }]);
    expect(codes({ nodes: [start, { ...start, id: "s2" }], edges: [] })).toEqual(["many_triggers"]);
  });
  it("rejects data from a block that does not run before", () => {
    const late: FlowNode = { id: "a", type: "notify", name: "a", x: 0, y: 0, config: { title: [ref("b", "sent")], message: [ref("s", "nope")] } };
    expect(codes({ nodes: [start, late, step("b")], edges: [link("s", "a"), link("a", "b")] })).toEqual(["unknown_ref", "unknown_ref"]);
  });
  it("requires API paths to start with fixed text", () => {
    const http = (path: FlowNode & { type: "http" }) => codes({ nodes: [start, path], edges: [link("s", "h")] });
    const make = (path: ReturnType<typeof text>): FlowNode & { type: "http" } => ({ id: "h", type: "http", name: "h", x: 0, y: 0, config: { destination: "demo", method: "GET", path, body: [] } });
    expect(http(make([ref("s", "date")]))).toEqual(["bad_path"]);
    expect(http(make(text("//evil.example")))).toEqual(["bad_path"]);
    expect(http(make(text("/sales")))).toEqual([]);
  });
  it("does not accept unknown fields or duplicate ids", () => {
    expect(graphSchema.safeParse({ nodes: [{ ...start, extra: 1 }], edges: [] }).success).toBe(false);
    expect(graphSchema.safeParse({ nodes: [start, start], edges: [] }).success).toBe(false);
    expect(graphSchema.safeParse({ nodes: [start], edges: [link("s", "ghost")] }).success).toBe(false);
  });
});

it("shows example data for every block", () => {
  const { graph } = template("lead", "en");
  const s = samples(graph);
  expect(s.tidy).toEqual({ email: "marco@example.com", budget: "$4,500.00" });
});

it("arranges blocks without overlaps, left to right", () => {
  for (const key of templateKeys) {
    const g = arrange(template(key, "en").graph);
    expect(new Set(g.nodes.map((n) => `${n.x},${n.y}`)).size).toBe(g.nodes.length);
    const x = new Map(g.nodes.map((n) => [n.id, n.x]));
    for (const e of g.edges) expect(x.get(e.target)! - x.get(e.source)!).toBeGreaterThanOrEqual(COLUMN);
  }
});
