import type { Data, Graph } from "@/engine/types";
import type { Attempt, Chaos, EventData, RunStatus, StepError } from "@/server/schema";
import type { StepStatus } from "@/engine/runner";

export type FlowDto = {
  id: string; name: string; template: string; draft: Graph; rev: number;
  activeVersion: number | null; active: Graph | null; chaos: Chaos | null;
  formToken: string; hookToken: string; hookSecret: string;
};
export type StepDto = {
  nodeId: string; status: StepStatus; attempt: number; input: Data | null; output: Data | null;
  error: StepError | null; attempts: Attempt[]; until: number | null; ms: number | null;
};
export type RunSummary = {
  id: string; flowId: string; source: string; status: RunStatus; version: number | null; input: Data;
  createdAt: string; finishedAt: string | null;
};
export type RunDto = RunSummary & { graph: Graph; steps: StepDto[]; lastEvent: number };
export type EventDto = { id: number; runId: string; nodeId: string | null; kind: "run" | "step"; data: EventData; at: number };
export type ResultsDto = {
  documents: { id: string; runId: string; number: string; data: Data; createdAt: string }[];
  rows: { id: string; runId: string; table: string; row: number; data: Data; createdAt: string }[];
  notices: { id: string; runId: string; title: string; message: string; createdAt: string }[];
};
export type SessionDto = { flows: FlowDto[]; expiresAt: string; lastEvent: number };
export type VersionDto = { number: number; createdAt: string; blocks: number };
