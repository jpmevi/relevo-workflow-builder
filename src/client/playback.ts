import { indexGraph } from "@/engine/graph";
import { edgeActive, type StepStatus } from "@/engine/runner";
import type { Data, Graph, Scalar } from "@/engine/types";
import { money, toNumber } from "@/engine/values";
import type { EventDto, RunDto, StepDto } from "@/lib/api-types";
import type { StepError } from "@/server/schema";

export type StepView = {
  status: StepStatus; attempt: number; ms: number | null; until: number | null;
  output: Data | null; input: Data | null; error: StepError | null;
};
export type EdgeView = { phase: "moving" | "done"; ms: number; cargo: string };
export type RunView = {
  runId: string; flowId: string; status: "queued" | "running" | "succeeded" | "failed";
  steps: Record<string, StepView>; edges: Record<string, EdgeView>;
};

export const waiting: StepView = { status: "waiting", attempt: 0, ms: null, until: null, output: null, input: null, error: null };
const TRAVEL_MS = 520;
const DWELL_MS = 220;

/** The value the train carries: an amount when there is one, otherwise a short text. */
export function cargoOf(output: Data | null | undefined, fallback = ""): string {
  if (!output) return fallback;
  const pick = (k: string): Scalar => output[k] ?? null;
  if (typeof output.number === "string") return output.number;
  if (typeof output.row === "number") return `#${output.row}`;
  for (const k of ["total", "amount", "budget"]) {
    const v = pick(k);
    if (typeof v === "string" && v.startsWith("$")) return v;
    const n = toNumber(v);
    if (n !== null) return money(n);
  }
  const text = Object.entries(output).find(([k, v]) => k !== "status" && typeof v !== "boolean" && v !== null && String(v).length <= 16);
  return text ? String(text[1]) : fallback;
}

type Hooks = { get: () => RunView | null; set: (view: RunView | null) => void; graph: () => Graph; reduced: () => boolean };

/**
 * Shows server events in order, at a speed people can follow. Nothing is made
 * up: every change on screen comes from an event, with the time it really took.
 */
export class Playback {
  private queue: EventDto[] = [];
  private busy = false;
  private turn = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private wake: (() => void) | null = null;
  constructor(private hooks: Hooks) {}

  /** Drops what was playing. A new run never waits for the old one to finish. */
  begin(view: RunView | null) {
    this.turn++;
    this.queue = [];
    this.release();
    this.busy = false;
    this.hooks.set(view);
  }
  push(event: EventDto) {
    this.queue.push(event);
    if (!this.busy) void this.play();
  }
  /** Used when the page is hidden: jump to the real state at once. */
  flush() {
    const rest = this.queue;
    this.queue = [];
    this.turn++;
    this.release();
    this.busy = false;
    for (const e of rest) this.apply(e, 0);
    const v = this.hooks.get();
    if (v) this.hooks.set({ ...v, edges: Object.fromEntries(Object.entries(v.edges).map(([k, e]) => [k, { ...e, phase: "done" as const }])) });
  }
  private release() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.wake?.();
    this.wake = null;
  }
  private pause(ms: number) {
    return new Promise<void>((done) => { this.wake = done; this.timer = setTimeout(() => { this.wake = null; done(); }, ms); });
  }

  private async play() {
    const turn = this.turn;
    this.busy = true;
    while (this.queue.length && turn === this.turn) {
      const event = this.queue.shift()!;
      // Falls behind on long flows: go faster instead of getting late.
      const speed = this.hooks.reduced() ? 0 : this.queue.length > 60 ? 0 : this.queue.length > 24 ? 0.35 : 1;
      if (event.data.status === "running" && event.nodeId) {
        const moved = this.travel(event.nodeId, TRAVEL_MS * speed);
        if (moved && speed) await this.pause(TRAVEL_MS * speed);
        if (turn !== this.turn) return;
      }
      this.apply(event, speed);
      if (speed && event.kind === "step" && event.data.status !== "skipped") await this.pause(DWELL_MS * speed);
    }
    if (turn === this.turn) this.busy = false;
  }

  /** Sends a train along every connection that really brought data to this block. */
  private travel(nodeId: string, ms: number): boolean {
    const view = this.hooks.get();
    if (!view) return false;
    const edges = { ...view.edges };
    let moved = false;
    const start = Object.values(view.steps)[0]?.output;
    for (const e of indexGraph(this.hooks.graph()).into.get(nodeId) ?? []) {
      const source = view.steps[e.source];
      if (edges[e.id] || !source || !edgeActive(e.port, { ...source, nextAt: null })) continue;
      edges[e.id] = { phase: ms > 0 ? "moving" : "done", ms, cargo: cargoOf(source.output, cargoOf(start)) };
      moved = true;
    }
    if (moved) this.hooks.set({ ...view, edges });
    return moved;
  }

  private apply(event: EventDto, speed: number) {
    const view = this.hooks.get();
    if (!view || view.runId !== event.runId) return;
    const { data } = event;
    if (event.kind === "run") {
      if (data.status === "resumed") {
        const steps = Object.fromEntries(Object.entries(view.steps).filter(([, s]) => s.status === "succeeded" || s.status === "skipped"));
        this.hooks.set({ ...view, status: "running", steps });
      } else this.hooks.set({ ...view, status: data.status as RunView["status"] });
      return;
    }
    if (!event.nodeId) return;
    if (speed === 0 && data.status === "running") this.travel(event.nodeId, 0);
    const now = this.hooks.get()!;
    const before = now.steps[event.nodeId] ?? waiting;
    const edges = data.status === "running"
      ? Object.fromEntries(Object.entries(now.edges).map(([k, e]) => [k, e.phase === "moving" ? { ...e, phase: "done" as const } : e]))
      : now.edges;
    this.hooks.set({
      ...now, status: "running", edges,
      steps: {
        ...now.steps,
        [event.nodeId]: {
          ...before, status: data.status as StepStatus, attempt: data.attempt ?? before.attempt, ms: data.ms ?? before.ms, until: data.until ?? null,
          output: data.output ?? before.output, input: data.input ?? before.input, error: data.error ?? (data.status === "succeeded" ? null : before.error),
        },
      },
    });
  }
}

/** Builds the finished picture of a saved run, without playing it. */
export function viewOf(run: RunDto): RunView {
  const steps: Record<string, StepView> = {};
  for (const s of run.steps as StepDto[])
    steps[s.nodeId] = { status: s.status, attempt: s.attempt, ms: s.ms, until: s.until, output: s.output, input: s.input, error: s.error };
  const edges: Record<string, EdgeView> = {};
  for (const e of run.graph.edges) {
    const source = steps[e.source];
    const target = steps[e.target];
    if (source && target && target.status !== "waiting" && target.status !== "skipped" && edgeActive(e.port, { ...source, nextAt: null }))
      edges[e.id] = { phase: "done", ms: 0, cargo: cargoOf(source.output) };
  }
  return { runId: run.id, flowId: run.flowId, status: run.status, steps, edges };
}
