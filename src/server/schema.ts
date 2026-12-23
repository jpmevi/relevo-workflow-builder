import {
  bigint, bigserial, customType, index, integer, json, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import type { Data, Graph } from "@/engine/types";
import type { StepStatus } from "@/engine/runner";

/* Values use json, not jsonb, because people expect to see their fields in the order they wrote them. */
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const at = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export type Chaos = { node: string; fails: number };
export type StepError = { code: string; detail?: string };
export type Attempt = { n: number; startedAt: string; ms: number; error: StepError | null };
export type RunStatus = "queued" | "running" | "succeeded" | "failed";
export type Lang = "en" | "es";

/** One private workspace per visitor. Only a hash of its cookie is stored. */
export const spaces = pgTable("spaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: text("token_hash").notNull().unique(),
  lang: text("lang").$type<Lang>().notNull(),
  documentCount: integer("document_count").notNull().default(0),
  createdAt: at("created_at").notNull().defaultNow(),
  expiresAt: at("expires_at").notNull(),
}, (t) => [index("spaces_expires").on(t.expiresAt)]);

const space = () => uuid("space_id").notNull().references(() => spaces.id, { onDelete: "cascade" });

export const flows = pgTable("flows", {
  id: uuid("id").primaryKey().defaultRandom(),
  spaceId: space(),
  name: text("name").notNull(),
  template: text("template").notNull(),
  position: integer("position").notNull(),
  draft: jsonb("draft").$type<Graph>().notNull(),
  rev: integer("rev").notNull().default(1),
  activeVersion: integer("active_version"),
  chaos: jsonb("chaos").$type<Chaos>(),
  formToken: text("form_token").notNull().unique(),
  hookToken: text("hook_token").notNull().unique(),
  hookSecret: text("hook_secret").notNull(),
  updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index("flows_space").on(t.spaceId)]);

export const versions = pgTable("versions", {
  flowId: uuid("flow_id").notNull().references(() => flows.id, { onDelete: "cascade" }),
  number: integer("number").notNull(),
  graph: jsonb("graph").$type<Graph>().notNull(),
  createdAt: at("created_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.flowId, t.number] })]);

export const runs = pgTable("runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  spaceId: space(),
  flowId: uuid("flow_id").notNull().references(() => flows.id, { onDelete: "cascade" }),
  /** The flow exactly as it was when the run started. */
  graph: jsonb("graph").$type<Graph>().notNull(),
  version: integer("version"),
  source: text("source").$type<"form" | "test" | "webhook" | "schedule" | "manual">().notNull(),
  input: json("input").$type<Data>().notNull(),
  status: text("status").$type<RunStatus>().notNull().default("queued"),
  chaos: jsonb("chaos").$type<Chaos>(),
  dedupeKey: text("dedupe_key"),
  /** Only the worker holding a live lease may write steps. */
  leaseOwner: uuid("lease_owner"),
  leaseUntil: at("lease_until"),
  createdAt: at("created_at").notNull().defaultNow(),
  finishedAt: at("finished_at"),
}, (t) => [
  index("runs_flow").on(t.flowId, t.createdAt),
  index("runs_open").on(t.spaceId, t.status),
  uniqueIndex("runs_dedupe").on(t.flowId, t.dedupeKey),
]);

export const steps = pgTable("steps", {
  runId: uuid("run_id").notNull().references(() => runs.id, { onDelete: "cascade" }),
  nodeId: text("node_id").notNull(),
  status: text("status").$type<StepStatus>().notNull(),
  attempt: integer("attempt").notNull().default(0),
  input: json("input").$type<Data>(),
  output: json("output").$type<Data>(),
  error: jsonb("error").$type<StepError>(),
  attempts: jsonb("attempts").$type<Attempt[]>().notNull().default([]),
  nextAt: at("next_at"),
  startedAt: at("started_at"),
  finishedAt: at("finished_at"),
  ms: integer("ms"),
}, (t) => [primaryKey({ columns: [t.runId, t.nodeId] })]);

export type EventData = {
  status?: string; attempt?: number; ms?: number; until?: number; output?: Data | null;
  input?: Data | null; error?: StepError; source?: string; flowId?: string; version?: number | null;
};
/** Ordered log of what really happened. The live view replays it. */
export const events = pgTable("events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  spaceId: space(),
  runId: uuid("run_id").notNull().references(() => runs.id, { onDelete: "cascade" }),
  nodeId: text("node_id"),
  kind: text("kind").$type<"run" | "step">().notNull(),
  data: json("data").$type<EventData>().notNull(),
  at: at("at").notNull().defaultNow(),
}, (t) => [index("events_space").on(t.spaceId, t.id)]);

/* Results. `effectKey` is unique, so doing the same step twice changes nothing. */
const effect = () => ({
  id: uuid("id").primaryKey().defaultRandom(),
  spaceId: space(),
  runId: uuid("run_id").notNull().references(() => runs.id, { onDelete: "cascade" }),
  effectKey: text("effect_key").notNull().unique(),
  createdAt: at("created_at").notNull().defaultNow(),
});

export const documents = pgTable("documents", {
  ...effect(),
  number: text("number").notNull(),
  data: json("data").$type<Data>().notNull(),
  pdf: bytea("pdf").notNull(),
}, (t) => [index("documents_space").on(t.spaceId, t.createdAt)]);

export const tableRows = pgTable("table_rows", {
  ...effect(),
  table: text("table_name").notNull(),
  row: integer("row").notNull(),
  data: json("data").$type<Data>().notNull(),
}, (t) => [index("rows_space").on(t.spaceId, t.table, t.row)]);

export const notices = pgTable("notices", {
  ...effect(),
  title: text("title").notNull(),
  message: text("message").notNull(),
}, (t) => [index("notices_space").on(t.spaceId, t.createdAt)]);

export const counters = pgTable("counters", {
  bucket: text("bucket").primaryKey(),
  hits: integer("hits").notNull(),
  resetsAt: bigint("resets_at", { mode: "number" }).notNull(),
});
