import { indexGraph, topoOrder } from "./graph";
import type { Graph } from "./types";

export const GRID = 8;
export const COLUMN = 208;
export const ROW = 264;

/** Columns by longest distance from the start, rows by branch. Keeps the main line straight. */
export function arrange(graph: Graph): Graph {
  const { out, into } = indexGraph(graph);
  const { order, cyclic } = topoOrder(graph);
  const ids = [...order, ...cyclic];
  const column = new Map<string, number>();
  for (const id of ids)
    column.set(id, Math.max(0, ...(into.get(id) ?? []).map((e) => (column.get(e.source) ?? -1) + 1)));

  const row = new Map<string, number>();
  const taken = new Set<string>();
  const place = (id: string, wanted: number) => {
    const c = column.get(id)!;
    let r = wanted;
    while (taken.has(`${c}:${r}`)) r++;
    taken.add(`${c}:${r}`);
    row.set(id, r);
  };
  let nextRoot = 0;
  for (const id of ids) {
    if (!row.has(id)) {
      place(id, nextRoot);
    }
    const here = row.get(id)!;
    const next = (out.get(id) ?? []).filter((e) => !row.has(e.target) && column.get(e.target) === column.get(id)! + 1);
    next.sort((a, b) => (a.port === "no" ? 1 : 0) - (b.port === "no" ? 1 : 0));
    next.forEach((e, i) => place(e.target, here + (e.port === "no" ? Math.max(1, i) : i)));
    nextRoot = Math.max(nextRoot, here);
  }
  return {
    ...graph,
    nodes: graph.nodes.map((n) => ({ ...n, x: column.get(n.id)! * COLUMN, y: row.get(n.id)! * ROW })),
  };
}
