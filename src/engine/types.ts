import type { z } from "zod";
import type { edgeSchema, graphSchema, inputFieldSchema, NodeType, nodeSchema, partSchema } from "./schema";

/** Limits shared by the editor, the API and the engine. */
export const LIMITS = {
  nodesPerFlow: 120,
  edgesPerFlow: 240,
  flowsPerSpace: 8,
  versionsPerFlow: 20,
  runsPerHour: 60,
  stepsPerRun: 120,
  maxAttempts: 4,
  payloadBytes: 16 * 1024,
  textLength: 600,
  hops: 3,
} as const;

export const fieldTypes = ["text", "email", "number"] as const;
export const operators = ["gt", "gte", "lt", "lte", "eq", "neq", "contains", "empty", "not_empty"] as const;
export const transforms = [
  "join", "upper", "lower", "trim", "add", "subtract", "multiply", "divide", "round", "money",
] as const;
export const frequencies = ["daily", "hourly", "quarter"] as const;
export const destinations = ["demo", "rates"] as const;
export const nodeTypes = ["form", "webhook", "schedule", "condition", "transform", "pdf", "table", "http", "notify"] as const satisfies readonly NodeType[];

export type { NodeType };
export type Part = z.infer<typeof partSchema>;
export type Value = Part[];
export type InputField = z.infer<typeof inputFieldSchema>;
export type FlowNode = z.infer<typeof nodeSchema>;
export type NodeOf<T extends NodeType> = Extract<FlowNode, { type: T }>;
export type FlowEdge = z.infer<typeof edgeSchema>;
export type Port = FlowEdge["port"];
export type Graph = z.infer<typeof graphSchema>;
export type Operator = (typeof operators)[number];
export type TransformOp = (typeof transforms)[number];

export type Scalar = string | number | boolean | null;
export type Data = Record<string, Scalar>;

export const isTrigger = (type: NodeType) => type === "form" || type === "webhook" || type === "schedule";
export const portsOf = (type: NodeType): Port[] => (type === "condition" ? ["yes", "no"] : ["out"]);

export const text = (v: string): Value => [{ t: "text", v }];
export const ref = (node: string, k: string): Part => ({ t: "ref", node, key: k });
