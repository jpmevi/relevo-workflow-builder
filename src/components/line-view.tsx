"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { indexGraph, topoOrder } from "@/engine/graph";
import { roundedPath, type Point } from "@/engine/track";
import { isTrigger, nodeTypes, portsOf, type FlowNode, type Graph, type Port } from "@/engine/types";
import { summaryOf } from "@/client/blocks";
import { addBlock, inspect, useApp, useT } from "@/client/store";
import { Glyph, Marker } from "./marks";
import { StatusChip, Ticket } from "./station";
import { Track } from "./track";

const ROW = 106;
const LANE = 44;
const LEFT = 36;
const MARK = 46;

/** One row per block in running order. A block that only hangs from “No” moves to the next lane. */
function place(graph: Graph): Map<string, { row: number; lane: number }> {
  const { order, cyclic } = topoOrder(graph);
  const { into } = indexGraph(graph);
  const at = new Map<string, { row: number; lane: number }>();
  [...order, ...cyclic].forEach((id, row) => {
    const incoming = into.get(id) ?? [];
    const lanes = incoming.map((e) => (at.get(e.source)?.lane ?? 0) + (e.port === "no" ? 1 : 0));
    at.set(id, { row, lane: Math.min(2, lanes.length ? Math.min(...lanes) : 0) });
  });
  return at;
}

/** Vertical tracks with 45° changes. A track that skips rows uses the free lane beside them. */
function path(a: { row: number; lane: number }, b: { row: number; lane: number }, busy: (row: number, lane: number) => boolean): string {
  const x = (lane: number) => LEFT + lane * LANE;
  const y = (row: number) => row * ROW + ROW / 2;
  const [p, q]: [Point, Point] = [{ x: x(a.lane), y: y(a.row) }, { x: x(b.lane), y: y(b.row) }];
  let lane = Math.max(a.lane, b.lane);
  for (let r = a.row + 1; r < b.row; r++) while (busy(r, lane)) { lane++; r = a.row + 1; }
  if (b.row - a.row <= 1 && lane === b.lane && a.lane === b.lane) return roundedPath([p, q]);
  const d1 = Math.abs(x(lane) - p.x);
  const d2 = Math.abs(x(lane) - q.x);
  const out = MARK / 2 + 6;
  return roundedPath([p, { x: p.x, y: p.y + out }, { x: x(lane), y: p.y + out + d1 }, { x: x(lane), y: q.y - out - d2 }, { x: q.x, y: q.y - out }, q], 12);
}

function Stop({ node, lane, row, gutter }: { node: FlowNode; lane: number; row: number; gutter: number }) {
  const t = useT();
  const step = useApp((s) => s.view?.steps[node.id]);
  const issue = useApp((s) => { const i = s.issues.find((x) => x.node === node.id); return i ? s.t.issues.codes[i.code] : undefined; });
  const summary = useApp((s) => summaryOf(node, s.graph, s.t));
  const ticket = step && (step.status === "succeeded" && node.type === "pdf");
  const item = useRef<HTMLLIElement>(null);
  const running = step?.status === "running";
  // Follow the train when it leaves the screen.
  useEffect(() => { if (running) item.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [running]);
  return (
    <li ref={item} className="stop" style={{ height: ROW, paddingLeft: gutter }} data-status={step?.status ?? "idle"} data-type={node.type} data-issue={issue ? "" : undefined}>
      <span className="stop-marker" style={{ left: LEFT + lane * LANE - MARK / 2, top: ROW / 2 - MARK / 2 }}>
        <Marker type={node.type} />
        {step?.status === "running" && <span className="ring" aria-hidden="true" />}
        {step?.status === "succeeded" && <span className="badge" aria-hidden="true"><Glyph name="check" size={12} /></span>}
        {step?.status === "failed" && <span className="badge" aria-hidden="true"><Glyph name="cross" size={12} /></span>}
        {step?.status === "retrying" && <span className="badge" aria-hidden="true"><Glyph name="retry" size={12} /></span>}
        {!step && issue && <span className="badge badge-issue" aria-hidden="true"><Glyph name="alert" size={12} /></span>}
      </span>
      {node.type === "condition" && (["yes", "no"] as const).map((p) => <span key={p} className={`port-tag port-tag-${p}`} style={{ left: LEFT + lane * LANE + (p === "yes" ? -20 : 50), top: ROW / 2 + 40 }}>{t.ports[p]}</span>)}
      <button type="button" className="stop-button" onClick={() => inspect(node.id)} data-row={row}>
        <span className="station-name">{node.name}</span>
        <span className="station-summary">{!step && issue ? issue : step?.error && step.status !== "succeeded" ? "" : summary}</span>
        {step && <StatusChip step={step} />}
      </button>
      {step?.error && step.status !== "succeeded" && <Ticket node={node} step={step} />}
      {ticket && <Ticket node={node} step={step} />}
      {portsOf(node.type).length > 0 && <AddAfter node={node} label={t.block.addAfter(node.name)} />}
    </li>
  );
}

/** Adds a block between two stops, without dragging anything. */
function AddAfter({ node, label }: { node: FlowNode; label: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [port, setPort] = useState<Port>(node.type === "condition" ? "yes" : "out");
  const ports = portsOf(node.type);
  return (
    <>
      <button type="button" className="add-after" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)}><Glyph name={open ? "cross" : "plus"} size={16} /></button>
      {open && (
        <div className="add-menu">
          {ports.length > 1 && <div className="segments" role="group" aria-label={t.block.goesTo}>{ports.map((p) => <button type="button" key={p} aria-pressed={p === port} onClick={() => setPort(p)}>{t.ports[p]}</button>)}</div>}
          <ul>{nodeTypes.filter((x) => !isTrigger(x)).map((x) => <li key={x}><button type="button" onClick={() => { setOpen(false); addBlock(x, undefined, { id: node.id, port }); }}><Marker type={x} />{t.types[x][0]}</button></li>)}</ul>
        </div>
      )}
    </>
  );
}

/** The flow on a phone: a vertical line with one stop per block. Same data, same live state. */
export function LineView() {
  const t = useT();
  const graph = useApp((s) => s.graph);
  const view = useApp((s) => s.view);
  const { at, lanes, tracks } = useMemo(() => {
    const at = place(graph);
    const cells = new Set([...at.values()].map((p) => `${p.row}:${p.lane}`));
    const busy = (row: number, lane: number) => cells.has(`${row}:${lane}`);
    const tracks = graph.edges.filter((e) => at.get(e.target)!.row > at.get(e.source)!.row).map((e) => ({ e, d: path(at.get(e.source)!, at.get(e.target)!, busy) }));
    const widest = Math.max(0, ...tracks.map(({ d }) => Math.max(...[...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[1])))), LEFT);
    return { at, tracks, lanes: Math.round((widest - LEFT) / LANE) + 1 };
  }, [graph]);
  const rows = [...at].sort((a, b) => a[1].row - b[1].row).map(([id, p]) => ({ node: graph.nodes.find((n) => n.id === id)!, ...p }));
  const gutter = LEFT + (lanes - 1) * LANE + 40;
  const height = rows.length * ROW;
  return (
    <div className="line" style={{ minHeight: height }}>
      <svg className="line-tracks" width={gutter} height={height} aria-hidden="true">
        {tracks.map(({ e, d }) => <Track key={e.id} d={d} port={e.port} view={view?.edges[e.id]} dim={view !== null} beside />)}
      </svg>
      <ol className="stops" aria-label={t.tools.canvas}>{rows.map((r) => <Stop key={r.node.id} {...r} gutter={gutter} />)}</ol>
    </div>
  );
}
