import { createContext, useContext, useSyncExternalStore } from "react";
import { createStore } from "zustand/vanilla";
import { arrange } from "@/engine/arrange";
import { connectionProblem, edgeId, validate, type Issue } from "@/engine/graph";
import { LIMITS, type FlowNode, type Graph, type NodeType, type Port } from "@/engine/types";
import type { EventDto, FlowDto, ResultsDto, RunDto, RunSummary, SessionDto, VersionDto } from "@/lib/api-types";
import { apiText, dict, type Dict, type Lang } from "@/lib/i18n";
import { template, templateKeys, type TemplateKey } from "@/lib/templates";
import { request, RequestError } from "./api";
import { createBlock, freeSpot, insertAfter, newId, snap, triggerBlock } from "./blocks";
import { Playback, viewOf, type RunView } from "./playback";

export type Tab = "try" | "runs" | "results";
export type LiveState = "connecting" | "on" | "paused" | "offline";
type SaveState = "saved" | "dirty" | "saving" | "error";
type Notice = { id: number; text: string; tone: "info" | "error" };

export type State = {
  lang: Lang; t: Dict;
  ready: boolean; bootError: string | null;
  flows: FlowDto[]; flowId: string;
  graph: Graph; issues: Issue[];
  past: Graph[]; future: Graph[]; lastEdit: { key: string; at: number } | null;
  selected: string[]; inspecting: string | null;
  /** Goes up when blocks move without being dragged, so the canvas can follow. */
  layout: number;
  save: SaveState; live: LiveState; cursor: number;
  tab: Tab; sheet: boolean;
  view: RunView | null; runs: RunSummary[] | null; openRun: RunDto | null; results: ResultsDto | null; versions: VersionDto[] | null;
  notice: Notice | null;
};

const initial = (lang: Lang): State => {
  const flows: FlowDto[] = templateKeys.map((key) => {
    const x = template(key, lang);
    return { id: key, name: x.name, template: key, draft: x.graph, rev: 0, activeVersion: 1, active: x.graph, chaos: x.chaos, formToken: "", hookToken: "", hookSecret: "" };
  });
  return {
    lang, t: dict[lang], ready: false, bootError: null, flows, flowId: flows[0]!.id, graph: flows[0]!.draft, issues: [], past: [], future: [], lastEdit: null,
    selected: [], inspecting: null, layout: 0, save: "saved", live: "connecting", cursor: 0, tab: "try", sheet: false,
    view: null, runs: null, openRun: null, results: null, versions: null, notice: null,
  };
};
/** What the server renders. The browser starts from the same object, so both agree. */
const initials: Record<Lang, State> = { en: initial("en"), es: initial("es") };

export const app = createStore<State>()(() => initials.en);
const { setState: set, getState: get } = app;
export const setLang = (lang: Lang) => { if (get().lang !== lang) set(initials[lang], true); };

export const LangContext = createContext<Lang>("en");
export function useApp<T>(select: (s: State) => T): T {
  const lang = useContext(LangContext);
  return useSyncExternalStore(app.subscribe, () => select(app.getState()), () => select(initials[lang]));
}
export const useT = () => useApp((s) => s.t);
export const currentFlow = (s: State): FlowDto => s.flows.find((f) => f.id === s.flowId)!;

let noticeId = 0;
export function say(text: string, tone: Notice["tone"] = "info") { set({ notice: { id: ++noticeId, text, tone } }); }
export const hush = () => set({ notice: null });
function report(e: unknown) {
  if (!(e instanceof RequestError)) throw e;
  say(apiText(get().t, e.code), "error");
}

/* ---------- Session ---------- */

export async function boot() {
  const wanted = get().flows.findIndex((f) => f.id === get().flowId);
  const early = get().graph;
  const edited = early !== get().flows[wanted]?.draft;
  try {
    const s = await request<SessionDto>("/api/session", "POST", { lang: get().lang });
    const flow = s.flows[Math.max(0, wanted)] ?? s.flows[0]!;
    // Work done while the space was opening is kept.
    const graph = edited ? early : flow.draft;
    set({ ready: true, bootError: null, flows: s.flows, flowId: flow.id, cursor: s.lastEvent, graph, issues: validate(graph), layout: get().layout + (edited ? 0 : 1) });
    if (edited) touch();
    const runs = await request<RunSummary[]>(`/api/runs?flow=${flow.id}`);
    set({ runs });
    if (runs[0]) await showRun(runs[0].id, false);
  } catch (e) {
    set({ bootError: e instanceof RequestError ? e.code : "other" });
  }
}

/* ---------- Editing ---------- */

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let saving: Promise<void> | null = null;

function touch() {
  set({ save: "dirty" });
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flushSave(), 700);
}

export async function flushSave(): Promise<boolean> {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  while (saving) await saving;
  const s = get();
  if (!s.ready || (s.save !== "dirty" && s.save !== "error")) return true;
  const flow = currentFlow(s);
  const { graph } = s;
  set({ save: "saving" });
  let ok = true;
  saving = (async () => {
    try {
      const { rev } = await request<{ rev: number }>(`/api/flows/${flow.id}`, "PUT", { rev: flow.rev, name: flow.name, graph });
      patchFlow(flow.id, { rev, draft: graph });
      if (get().flowId === flow.id) set({ save: get().graph === graph ? "saved" : "dirty" });
    } catch (e) {
      ok = false;
      if (e instanceof RequestError && e.code === "stale") {
        const draft = e.data.draft as Graph;
        patchFlow(flow.id, { rev: e.data.rev as number, draft });
        if (get().flowId === flow.id) set({ graph: draft, issues: validate(draft), past: [], future: [], save: "saved", layout: get().layout + 1, inspecting: null });
      } else set({ save: "error" });
      report(e);
    }
  })();
  await saving;
  saving = null;
  if (get().save === "dirty") touch();
  return ok;
}

const patchFlow = (id: string, patch: Partial<FlowDto>) => set((s) => ({ flows: s.flows.map((f) => (f.id === id ? { ...f, ...patch } : f)) }));

/** Every change goes through here. Quick edits to the same field count as one step for undo. */
export function edit(change: (g: Graph) => Graph, key?: string, moved = false) {
  const s = get();
  const graph = change(s.graph);
  if (graph === s.graph) return;
  if (graph.nodes.length > LIMITS.nodesPerFlow) { say(s.t.api.block_limit!, "error"); return; }
  const now = Date.now();
  const same = key !== undefined && s.lastEdit?.key === key && now - s.lastEdit.at < 900;
  set({
    graph, issues: validate(graph), past: same ? s.past : [...s.past.slice(-79), s.graph], future: [],
    lastEdit: key === undefined ? null : { key, at: now }, layout: s.layout + (moved ? 1 : 0),
  });
  touch();
}

function travelTo(from: "past" | "future") {
  const s = get();
  const stack = s[from];
  const graph = stack.at(-1);
  if (!graph) return;
  const ids = new Set(graph.nodes.map((n) => n.id));
  set({
    graph, issues: validate(graph), lastEdit: null, layout: s.layout + 1,
    past: from === "past" ? stack.slice(0, -1) : [...s.past, s.graph],
    future: from === "future" ? stack.slice(0, -1) : [...s.future, s.graph],
    selected: s.selected.filter((id) => ids.has(id)), inspecting: s.inspecting && ids.has(s.inspecting) ? s.inspecting : null,
  });
  touch();
}
export const undo = () => travelTo("past");
export const redo = () => travelTo("future");

export function updateBlock(id: string, change: (n: FlowNode) => FlowNode, key?: string) {
  edit((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? change(n) : n)) }), key ? `${id}.${key}` : undefined);
}

export function moveBlocks(positions: Map<string, { x: number; y: number }>) {
  edit((g) => {
    let changed = false;
    const nodes = g.nodes.map((n) => {
      const p = positions.get(n.id);
      if (!p || (p.x === n.x && p.y === n.y)) return n;
      changed = true;
      return { ...n, x: p.x, y: p.y };
    });
    return changed ? { ...g, nodes } : g;
  }, "move");
}

export function addBlock(type: NodeType, at?: { x: number; y: number }, after?: { id: string; port: Port }) {
  const { graph, selected, t } = get();
  const isStart = type === "form" || type === "webhook" || type === "schedule";
  const block = createBlock(type, t, 0, 0);
  if (at) edit((g) => ({ ...g, nodes: [...g.nodes, { ...block, ...freeSpot(g, at.x, at.y) }] }), undefined, true);
  else {
    const last = after?.id ?? selected[0] ?? leafOf(graph);
    const source = graph.nodes.find((n) => n.id === last);
    if (source && !isStart) {
      const free: Port = after?.port ?? (source.type === "condition" ? (graph.edges.some((e) => e.source === source.id && e.port === "yes") ? "no" : "yes") : "out");
      edit((g) => insertAfter(g, block, source.id, free), undefined, true);
    } else edit((g) => ({ ...g, nodes: [...g.nodes, { ...block, ...freeSpot(g, 0, 0) }] }), undefined, true);
  }
  if (get().graph.nodes.some((n) => n.id === block.id)) set({ selected: [block.id], inspecting: block.id, sheet: true });
}
/** End of the longest line, where new blocks go when nothing is selected. */
const leafOf = (g: Graph) => {
  const sources = new Set(g.edges.map((e) => e.source));
  return g.nodes.filter((n) => !sources.has(n.id)).sort((a, b) => b.x - a.x)[0]?.id;
};

export function removeBlocks(ids: string[]) {
  if (!ids.length) return;
  const gone = new Set(ids);
  edit((g) => ({ nodes: g.nodes.filter((n) => !gone.has(n.id)), edges: g.edges.filter((e) => !gone.has(e.source) && !gone.has(e.target)) }), undefined, true);
  set((s) => ({ selected: s.selected.filter((x) => !gone.has(x)), inspecting: s.inspecting && gone.has(s.inspecting) ? null : s.inspecting, sheet: s.inspecting && gone.has(s.inspecting) ? false : s.sheet }));
}

export function duplicateBlocks(ids: string[]) {
  const { graph } = get();
  const chosen = graph.nodes.filter((n) => ids.includes(n.id));
  if (!chosen.length) return;
  const names = new Map(chosen.map((n) => [n.id, newId()]));
  const nodes = chosen.map((n) => ({ ...rename(n, names), id: names.get(n.id)!, x: snap(n.x + 40), y: snap(n.y + 264) }) as FlowNode);
  const edges = graph.edges.filter((e) => names.has(e.source) && names.has(e.target)).map((e) => ({ ...e, source: names.get(e.source)!, target: names.get(e.target)!, id: edgeId(names.get(e.source)!, e.port, names.get(e.target)!) }));
  edit((g) => ({ nodes: [...g.nodes, ...nodes], edges: [...g.edges, ...edges] }), undefined, true);
  set({ selected: nodes.map((n) => n.id), inspecting: nodes.length === 1 ? nodes[0]!.id : null });
}
/** Copies keep pointing at each other, not at the originals. */
const rename = (n: FlowNode, names: Map<string, string>): FlowNode =>
  JSON.parse(JSON.stringify(n), (_, v: unknown) => {
    if (v && typeof v === "object" && "t" in v && v.t === "ref" && "node" in v && names.has(String(v.node))) return { ...v, node: names.get(String(v.node)) };
    return v;
  }) as FlowNode;

export function connect(source: string, port: Port, target: string): boolean {
  const problem = connectionProblem(get().graph, source, port, target);
  if (problem) { say(get().t.connect[problem], "error"); return false; }
  edit((g) => ({ ...g, edges: [...g.edges, { id: edgeId(source, port, target), source, target, port }] }));
  return true;
}
export const disconnect = (ids: string[]) => { if (ids.length) edit((g) => ({ ...g, edges: g.edges.filter((e) => !ids.includes(e.id)) })); };
export const tidy = () => edit(arrange, undefined, true);

export const select = (ids: string[]) => set({ selected: ids });
export const inspect = (id: string | null) => set((s) => ({ inspecting: id, selected: id ? [id] : s.selected, sheet: id !== null }));
export const openTab = (tab: Tab) => { set({ tab, sheet: true, inspecting: null, openRun: null }); };
export const closeSheet = () => set({ sheet: false, inspecting: null });

/* ---------- Flows and versions ---------- */

export async function openFlow(id: string) {
  const s = get();
  if (id === s.flowId) return;
  if (s.ready) await flushSave();
  playback.begin(null);
  const flow = get().flows.find((f) => f.id === id)!;
  set({ flowId: id, graph: flow.draft, issues: validate(flow.draft), past: [], future: [], selected: [], inspecting: null, sheet: false, view: null, runs: null, openRun: null, versions: null, tab: "try", save: "saved", layout: get().layout + 1 });
  if (!get().ready) return;
  try {
    const runs = await request<RunSummary[]>(`/api/runs?flow=${id}`);
    if (get().flowId !== id) return;
    set({ runs });
    if (runs[0]) await showRun(runs[0].id, false);
  } catch (e) { report(e); }
}

export async function addFlow(key: TemplateKey) {
  try {
    const { id, flows } = await request<{ id: string; flows: FlowDto[] }>("/api/flows", "POST", { template: key, lang: get().lang });
    const local = new Map(get().flows.map((f) => [f.id, f]));
    set({ flows: flows.map((f) => local.get(f.id) ?? f) });
    await openFlow(id);
  } catch (e) { report(e); }
}

export async function activate() {
  const { flowId, t } = get();
  if (!(await flushSave())) return;
  try {
    const v = await request<{ number: number; graph: Graph }>(`/api/flows/${flowId}/publish`, "POST", {});
    patchFlow(flowId, { activeVersion: v.number, active: v.graph });
    say(t.version.activated(v.number));
    void loadVersions();
  } catch (e) { report(e); }
}
export async function loadVersions() {
  const { flowId, ready } = get();
  if (!ready) return;
  try {
    const versions = await request<VersionDto[]>(`/api/flows/${flowId}/versions`);
    if (get().flowId === flowId) set({ versions });
  } catch (e) { report(e); }
}
export async function goBackTo(number: number) {
  const { flowId, t } = get();
  if (!(await flushSave())) return;
  try {
    const v = await request<{ number: number; graph: Graph; rev: number }>(`/api/flows/${flowId}/versions`, "POST", { number });
    patchFlow(flowId, { activeVersion: v.number, active: v.graph, draft: v.graph, rev: v.rev });
    set((s) => ({ graph: v.graph, issues: validate(v.graph), past: [...s.past, s.graph], future: [], inspecting: null, layout: s.layout + 1, save: "saved" }));
    say(t.version.restored(v.number));
  } catch (e) { report(e); }
}

export async function setChaos(chaos: FlowDto["chaos"]) {
  const { flowId, flows, ready } = get();
  const before = flows.find((f) => f.id === flowId)!.chaos;
  patchFlow(flowId, { chaos });
  if (!ready) return;
  try { await request(`/api/flows/${flowId}/chaos`, "PUT", { chaos }); } catch (e) { patchFlow(flowId, { chaos: before }); report(e); }
}

/* ---------- Runs ---------- */

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export const playback = new Playback({ get: () => get().view, set: (view) => set({ view }), graph: () => get().graph, reduced });

/** Returns the names of the fields that need attention, or null when the run started. */
export async function run(values: Record<string, string>): Promise<string[] | null> {
  const { flowId, issues, t } = get();
  if (issues.length) { say(t.try.fixFirst, "error"); return []; }
  if (!(await flushSave())) return [];
  try {
    resume();
    await request(`/api/flows/${flowId}/run`, "POST", { key: crypto.randomUUID(), values });
    return null;
  } catch (e) {
    if (e instanceof RequestError && e.code === "invalid" && Array.isArray(e.data.fields)) return e.data.fields as string[];
    report(e);
    return [];
  }
}

export async function showRun(id: string, open = true) {
  try {
    const run = await request<RunDto>(`/api/runs/${id}`);
    if (run.flowId !== get().flowId) return;
    if (get().view?.runId !== id || run.status === "failed" || run.status === "succeeded") playback.begin(viewOf(run));
    if (open) set({ openRun: run, tab: "runs", inspecting: null, sheet: true });
  } catch (e) { report(e); }
}
export const closeRun = () => set({ openRun: null });

export async function retryRun(id: string) {
  try { resume(); await request(`/api/runs/${id}/retry`, "POST", {}); set({ sheet: false }); } catch (e) { report(e); }
}

export async function loadResults() {
  if (!get().ready) return;
  try { set({ results: await request<ResultsDto>("/api/results") }); } catch (e) { report(e); }
}

export function onEvent(e: EventDto) {
  const s = get();
  if (e.id <= s.cursor) return;
  set({ cursor: e.id });
  if (e.kind === "run" && e.data.flowId) {
    if (e.data.flowId !== s.flowId) return;
    if (e.data.status === "queued") {
      playback.begin({ runId: e.runId, flowId: s.flowId, status: "queued", steps: {}, edges: {} });
      set({ runs: [{ id: e.runId, flowId: s.flowId, source: e.data.source ?? "test", status: "running" as const, version: e.data.version ?? null, input: e.data.input ?? {}, createdAt: new Date(e.at).toISOString(), finishedAt: null }, ...(s.runs ?? []).filter((r) => r.id !== e.runId)].slice(0, 30) });
      return;
    }
  }
  if (get().view?.runId === e.runId) playback.push(e);
  if (e.kind === "run" && (e.data.status === "succeeded" || e.data.status === "failed")) {
    const status = e.data.status;
    set((x) => ({ runs: x.runs?.map((r) => (r.id === e.runId ? { ...r, status, finishedAt: new Date(e.at).toISOString() } : r)) ?? null }));
    void loadResults();
    if (get().openRun?.id === e.runId) void request<RunDto>(`/api/runs/${e.runId}`).then((run) => { if (get().openRun?.id === run.id) set({ openRun: run }); }).catch(report);
  }
}

/* ---------- Live view ---------- */

/** With nobody around, the live view closes after this long. */
const IDLE_MS = 4 * 60_000;
let source: EventSource | null = null;
let lastSign = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;

function open() {
  if (source || !get().ready || document.hidden || !navigator.onLine) return;
  set({ live: "connecting" });
  const es = new EventSource(`/api/live?after=${get().cursor}`);
  source = es;
  es.onopen = () => { failures = 0; set({ live: "on" }); };
  es.onmessage = (m) => { lastSign = Date.now(); onEvent(JSON.parse(m.data as string) as EventDto); };
  const again = (ms: number) => { shut(); retryTimer = setTimeout(() => (Date.now() - lastSign > IDLE_MS ? set({ live: "paused" }) : open()), ms); };
  es.addEventListener("bye", () => again(50));
  es.onerror = () => { failures++; if (failures > 5) { shut(); set({ live: "paused" }); } else again(Math.min(15_000, 500 * 2 ** failures)); };
}
function shut() {
  source?.close();
  source = null;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
}
export function resume() { lastSign = Date.now(); failures = 0; if (!source) { shut(); open(); } }

/** Connects only while the page is visible and someone is there. Returns the clean-up. */
export function watch(): () => void {
  lastSign = Date.now();
  const visible = () => {
    if (document.hidden) { shut(); playback.flush(); set({ live: "paused" }); if (get().save === "dirty") void flushSave(); }
    else resume();
  };
  const online = () => { resume(); if (get().save !== "saved") { set({ save: "dirty" }); void flushSave(); } };
  const offline = () => { shut(); set({ live: "offline" }); };
  const sign = () => { lastSign = Date.now(); if (get().live === "paused" && !source) resume(); };
  document.addEventListener("visibilitychange", visible);
  addEventListener("online", online);
  addEventListener("offline", offline);
  addEventListener("pointerdown", sign, { passive: true });
  addEventListener("keydown", sign);
  if (navigator.onLine) resume(); else offline();
  return () => {
    shut();
    document.removeEventListener("visibilitychange", visible);
    removeEventListener("online", online);
    removeEventListener("offline", offline);
    removeEventListener("pointerdown", sign);
    removeEventListener("keydown", sign);
  };
}

export { triggerBlock };
