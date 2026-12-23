import { describe, expect, it } from "vitest";
import { backoff, decide, rerunSet, type StepState, type Steps } from "@/engine/runner";
import { template } from "@/lib/templates";

const { graph } = template("order", "en");
const ok = (output: StepState["output"] = {}): StepState => ({ status: "succeeded", attempt: 1, output, nextAt: null });
const upToCondition = (result: boolean): Steps => ({ order: ok(), over100: ok({ result }) });

describe("deciding the next step", () => {
  it("starts with the trigger and follows the order", () => {
    expect(decide(graph, {}, 0)).toEqual({ do: "run", node: "order", attempt: 1 });
    expect(decide(graph, { order: ok() }, 0)).toEqual({ do: "run", node: "over100", attempt: 1 });
  });
  it("takes only the branch the condition chose", () => {
    expect(decide(graph, upToCondition(true), 0)).toEqual({ do: "run", node: "invoice", attempt: 1 });
    expect(decide(graph, upToCondition(false), 0)).toEqual({ do: "skip", nodes: ["invoice"] });
    const skipped: Steps = { ...upToCondition(false), invoice: { status: "skipped", attempt: 0, output: null, nextAt: null } };
    expect(decide(graph, skipped, 0)).toEqual({ do: "run", node: "orders", attempt: 1 });
  });
  it("waits for a retry and then tries again", () => {
    const steps: Steps = { ...upToCondition(true), invoice: { status: "retrying", attempt: 2, output: null, nextAt: 500 } };
    expect(decide(graph, steps, 100)).toEqual({ do: "wait", until: 500 });
    expect(decide(graph, steps, 500)).toEqual({ do: "run", node: "invoice", attempt: 3 });
  });
  it("continues after a cut without repeating finished steps", () => {
    const steps: Steps = { ...upToCondition(true), invoice: { status: "running", attempt: 1, output: null, nextAt: null } };
    expect(decide(graph, steps, 0)).toEqual({ do: "run", node: "invoice", attempt: 2 });
  });
  it("stops at a failure and keeps finished work for the next try", () => {
    const steps: Steps = { ...upToCondition(true), invoice: { status: "failed", attempt: 4, output: null, nextAt: null } };
    expect(decide(graph, steps, 0)).toEqual({ do: "finish", status: "failed" });
    expect(rerunSet(graph, steps)).toEqual(["invoice", "orders", "team"]);
  });
  it("finishes once every block is settled", () => {
    expect(decide(graph, { ...upToCondition(true), invoice: ok(), orders: ok(), team: ok() }, 0)).toEqual({ do: "finish", status: "succeeded" });
  });
  it("never runs a loop", () => {
    const loop = { ...graph, edges: [...graph.edges, { id: "x", source: "team", target: "over100", port: "out" as const }] };
    expect(decide(loop, {}, 0)).toEqual({ do: "finish", status: "failed" });
  });
});

it("waits longer each time, up to a maximum", () => {
  expect([1, 2, 3, 4, 9].map((n) => backoff(n, 0))).toEqual([1000, 2000, 4000, 8000, 8000]);
  expect(backoff(1, 1)).toBe(1200);
});
