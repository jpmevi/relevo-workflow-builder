import { indexGraph, topoOrder } from "./graph";
import { LIMITS, type Data, type Graph } from "./types";

export type StepStatus = "waiting" | "running" | "succeeded" | "failed" | "retrying" | "skipped";
export type StepState = {
  status: StepStatus;
  attempt: number;
  output: Data | null;
  /** When a retry is due, in milliseconds. */
  nextAt: number | null;
};
export type Steps = Record<string, StepState | undefined>;

export type Decision =
  | { do: "run"; node: string; attempt: number }
  | { do: "skip"; nodes: string[] }
  | { do: "wait"; until: number }
  | { do: "finish"; status: "succeeded" | "failed" };

const settled = (s: StepState | undefined) => s?.status === "succeeded" || s?.status === "skipped";

/** Did data actually travel along this connection? */
export function edgeActive(port: string, source: StepState | undefined): boolean {
  if (source?.status !== "succeeded") return false;
  if (port === "out") return true;
  return source.output?.result === (port === "yes");
}

/**
 * Decides the next thing to do from saved state alone. It has no memory, so
 * after a crash the same saved steps always lead to the same decision.
 */
export function decide(graph: Graph, steps: Steps, now: number): Decision {
  const { into } = indexGraph(graph);
  const { order, cyclic } = topoOrder(graph);
  if (cyclic.length || order.length > LIMITS.stepsPerRun) return { do: "finish", status: "failed" };
  if (order.some((id) => steps[id]?.status === "failed")) return { do: "finish", status: "failed" };

  const skip: string[] = [];
  let until = Infinity;
  for (const id of order) {
    const step = steps[id];
    if (settled(step)) continue;
    const incoming = into.get(id) ?? [];
    if (!incoming.every((e) => settled(steps[e.source]))) continue;
    if (incoming.length && !incoming.some((e) => edgeActive(e.port, steps[e.source]))) { skip.push(id); continue; }
    if (step?.status === "retrying" && step.nextAt !== null && step.nextAt > now) {
      until = Math.min(until, step.nextAt);
      continue;
    }
    // A step still marked "running" here belongs to a worker that disappeared, so it starts a new attempt.
    if (skip.length === 0) return { do: "run", node: id, attempt: (step?.attempt ?? 0) + 1 };
  }
  if (skip.length) return { do: "skip", nodes: skip };
  if (until !== Infinity) return { do: "wait", until };
  return { do: "finish", status: "succeeded" };
}

/** 1s, 2s, 4s… with up to 20% jitter so retries do not arrive together. */
export function backoff(attempt: number, random = Math.random()): number {
  return Math.round(Math.min(8000, 1000 * 2 ** (attempt - 1)) * (1 + random * 0.2));
}

/** Blocks to clear before running again from the one that failed. Finished work is kept. */
export function rerunSet(graph: Graph, steps: Steps): string[] {
  return graph.nodes.filter((n) => !settled(steps[n.id])).map((n) => n.id);
}
