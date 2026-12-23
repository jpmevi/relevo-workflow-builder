import { z } from "zod";
import { destinations, fieldTypes, frequencies, LIMITS, operators, transforms } from "./types";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/);
const key = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);
const label = z.string().trim().min(1).max(60);

/** A field value: literal text mixed with references to data from earlier blocks. */
export const partSchema = z.discriminatedUnion("t", [
  z.strictObject({ t: z.literal("text"), v: z.string().max(LIMITS.textLength) }),
  z.strictObject({ t: z.literal("ref"), node: id, key }),
]);
export const valueSchema = z.array(partSchema).max(20);

export const inputFieldSchema = z.strictObject({
  key,
  label,
  type: z.enum(fieldTypes),
  required: z.boolean(),
  sample: z.string().max(120),
});
const inputFields = z.array(inputFieldSchema).min(1).max(8);

const configs = {
  form: z.strictObject({ title: label, fields: inputFields }),
  webhook: z.strictObject({ fields: inputFields, signed: z.boolean() }),
  schedule: z.strictObject({ every: z.enum(frequencies) }),
  condition: z.strictObject({
    match: z.enum(["all", "any"]),
    rules: z
      .array(z.strictObject({ left: valueSchema, op: z.enum(operators), right: valueSchema }))
      .min(1)
      .max(5),
  }),
  transform: z.strictObject({
    outputs: z
      .array(z.strictObject({ key, op: z.enum(transforms), a: valueSchema, b: valueSchema }))
      .min(1)
      .max(8),
  }),
  pdf: z.strictObject({
    heading: valueSchema,
    to: valueSchema,
    concept: valueSchema,
    amount: valueSchema,
    note: valueSchema,
  }),
  table: z.strictObject({
    table: label,
    columns: z.array(z.strictObject({ key, value: valueSchema })).min(1).max(8),
  }),
  http: z.strictObject({
    destination: z.enum(destinations),
    method: z.enum(["GET", "POST"]),
    path: valueSchema,
    body: z.array(z.strictObject({ key, value: valueSchema })).max(8),
  }),
  notify: z.strictObject({ title: valueSchema, message: valueSchema }),
} as const;

export type NodeType = keyof typeof configs;

const base = {
  id,
  name: label,
  x: z.number().min(-50_000).max(50_000),
  y: z.number().min(-50_000).max(50_000),
};

export const nodeSchema = z.discriminatedUnion("type", [
  z.strictObject({ ...base, type: z.literal("form"), config: configs.form }),
  z.strictObject({ ...base, type: z.literal("webhook"), config: configs.webhook }),
  z.strictObject({ ...base, type: z.literal("schedule"), config: configs.schedule }),
  z.strictObject({ ...base, type: z.literal("condition"), config: configs.condition }),
  z.strictObject({ ...base, type: z.literal("transform"), config: configs.transform }),
  z.strictObject({ ...base, type: z.literal("pdf"), config: configs.pdf }),
  z.strictObject({ ...base, type: z.literal("table"), config: configs.table }),
  z.strictObject({ ...base, type: z.literal("http"), config: configs.http }),
  z.strictObject({ ...base, type: z.literal("notify"), config: configs.notify }),
]);

export const edgeSchema = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9_:-]{1,90}$/),
  source: id,
  target: id,
  port: z.enum(["out", "yes", "no"]),
});

export const graphSchema = z
  .strictObject({
    nodes: z.array(nodeSchema).max(LIMITS.nodesPerFlow),
    edges: z.array(edgeSchema).max(LIMITS.edgesPerFlow),
  })
  .superRefine((graph, ctx) => {
    const ids = new Set(graph.nodes.map((n) => n.id));
    if (ids.size !== graph.nodes.length) ctx.addIssue({ code: "custom", message: "duplicate node id" });
    if (new Set(graph.edges.map((e) => e.id)).size !== graph.edges.length)
      ctx.addIssue({ code: "custom", message: "duplicate edge id" });
    for (const e of graph.edges)
      if (!ids.has(e.source) || !ids.has(e.target))
        ctx.addIssue({ code: "custom", message: "edge without a block" });
  });
