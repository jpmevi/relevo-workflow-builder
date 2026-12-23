"use client";
import "@xyflow/react/dist/base.css";
import {
  Background, BackgroundVariant, Handle, Position, ReactFlow, SelectionMode, useConnection, useNodesState, useReactFlow, ReactFlowProvider,
  type ConnectionLineComponentProps, type Edge, type EdgeProps, type Node, type NodeProps, type OnConnectEnd, type OnNodesChange,
} from "@xyflow/react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { COLUMN } from "@/engine/arrange";
import { connectionProblem } from "@/engine/graph";
import { boundsOf, FIT, fitViewport, STATION, trackPath } from "@/engine/track";
import { isTrigger, nodeTypes as blockTypes, type NodeType, type Port } from "@/engine/types";
import { snap } from "@/client/blocks";
import { addBlock, app, connect, disconnect, duplicateBlocks, inspect, moveBlocks, redo, removeBlocks, say, select, tidy, undo, useApp, useT } from "@/client/store";
import { StationBody, useStation } from "./station";
import { tagPosition } from "./static-map";
import { Track } from "./track";
import { CanvasTools } from "./canvas-tools";

type StationNode = Node<Record<string, never>, "station">;
type TrackEdge = Edge<Record<string, never>, "track">;
export const DRAG_TYPE = "application/x-relevo-block";
const half = STATION.marker / 2;
const CENTERED = "translate(-50%, -50%)";

/** Can the line being drawn end at this block? Null when no line is being drawn. */
function useTarget(id: string): "yes" | "no" | "near" | null {
  const from = useConnection((c) => (c.inProgress ? `${c.fromNode.id}|${c.fromHandle.id ?? "out"}` : null));
  const near = useConnection((c) => c.inProgress && c.toNode?.id === id);
  return useMemo(() => {
    if (!from) return null;
    const [source, port] = from.split("|") as [string, Port];
    if (source === id) return null;
    if (connectionProblem(app.getState().graph, source, port, id)) return "no";
    return near ? "near" : "yes";
  }, [from, near, id]);
}

const Station = memo(function Station({ id, selected }: NodeProps<StationNode>) {
  const { t, node, step, issue, summary } = useStation(id);
  const target = useTarget(id);
  if (!node) return null;
  const top = STATION.centerY;
  const middle = STATION.width / 2;
  return (
    <div className="station" data-selected={selected} data-target={target ?? undefined}>
      <StationBody node={node} step={step} issue={issue} summary={summary} />
      {!isTrigger(node.type) && <Handle type="target" id="in" position={Position.Left} className="port port-in" style={{ left: middle - half, top, transform: CENTERED }} />}
      {node.type === "condition"
        ? <>
            {(["yes", "no"] as const).map((port) => { const p = tagPosition({ x: 0, y: 0 }, port); return <span key={port} className={`port-tag port-tag-${port}`} style={{ left: p.x, top: p.y }}>{t.ports[port]}</span>; })}
            <Handle type="source" id="yes" position={Position.Right} className="port port-yes" style={{ left: middle + half, top, transform: CENTERED }} />
            <Handle type="source" id="no" position={Position.Bottom} className="port port-no" style={{ left: middle, top: top + half, transform: CENTERED }} />
          </>
        : <Handle type="source" id="out" position={Position.Right} className="port port-out" style={{ left: middle + half, top, transform: CENTERED }} />}
    </div>
  );
});

const TrackEdgeView = memo(function TrackEdgeView({ id, sourceX, sourceY, targetX, targetY, sourceHandleId, selected }: EdgeProps<TrackEdge>) {
  const port = (sourceHandleId ?? "out") as Port;
  const view = useApp((s) => s.view?.edges[id]);
  const dim = useApp((s) => s.view !== null);
  // Handles sit on the edge of the marker; the line runs to its centre, hidden underneath.
  const from = port === "no" ? { x: sourceX, y: sourceY - half - PORT / 2 } : { x: sourceX - half - PORT / 2, y: sourceY };
  const to = { x: targetX + half + PORT / 2, y: targetY };
  const d = trackPath(from, to, port);
  return <><Track d={d} port={port} view={view} dim={dim} selected={selected ?? false} /><path className="react-flow__edge-interaction" d={d} fill="none" strokeOpacity={0} strokeWidth={26} /></>;
});
const PORT = 20;

function ConnectionTrack({ fromX, fromY, toX, toY, fromHandle, connectionStatus }: ConnectionLineComponentProps<StationNode>) {
  const port = (fromHandle.id ?? "out") as Port;
  const snapped = connectionStatus === "valid";
  const from = port === "no" ? { x: fromX, y: fromY - half - PORT / 2 } : { x: fromX - half - PORT / 2, y: fromY };
  const to = snapped ? { x: toX + half + PORT / 2, y: toY } : { x: toX, y: toY };
  return (
    <g className="track-new" data-status={connectionStatus ?? "none"}>
      <path d={snapped ? trackPath(from, to, port) : `M${from.x} ${from.y}L${to.x} ${to.y}`} />
      <circle cx={toX} cy={toY} r={8} />
    </g>
  );
}

const nodeTypes = { station: Station };
const edgeTypes = { track: TrackEdgeView };

function Flow() {
  const t = useT();
  const graph = useApp((s) => s.graph);
  const layout = useApp((s) => s.layout);
  const selected = useApp((s) => s.selected);
  const flowId = useApp((s) => s.flowId);
  const box = useRef<HTMLDivElement>(null);
  const flow = useReactFlow<StationNode, TrackEdge>();
  const [nodes, setNodes] = useNodesState<StationNode>(toNodes(app.getState().graph.nodes, [], app.getState().selected));

  const viewport = useCallback(() => {
    const el = box.current!;
    return fitViewport(boundsOf(app.getState().graph.nodes), el.clientWidth, el.clientHeight);
  }, []);

  // The store owns the flow. Positions come back from here only when a drag ends.
  const names = graph.nodes;
  useEffect(() => { setNodes((old) => toNodes(names, old, app.getState().selected)); }, [names, layout, setNodes]);
  useEffect(() => {
    setNodes((old) => (old.every((n) => (n.selected ?? false) === selected.includes(n.id)) ? old : old.map((n) => ({ ...n, selected: selected.includes(n.id) }))));
  }, [selected, setNodes]);

  const [picked, setPicked] = useState<string[]>([]);
  const edges = useMemo<TrackEdge[]>(() => graph.edges.map((e) => ({
    id: e.id, type: "track", source: e.source, target: e.target, sourceHandle: e.port, targetHandle: "in", data: {}, selected: picked.includes(e.id),
    ariaLabel: `${graph.nodes.find((n) => n.id === e.source)?.name}, ${t.ports[e.port]}, ${graph.nodes.find((n) => n.id === e.target)?.name}`,
  })), [graph.edges, graph.nodes, picked, t]);

  const onNodesChange = useCallback<OnNodesChange<StationNode>>((changes) => {
    setNodes((old) => changes.applyTo(old));
    const picks = changes.getByType("select");
    if (picks.length) {
      const next = new Set(app.getState().selected);
      for (const c of picks) if (c.selected) next.add(c.id); else next.delete(c.id);
      select([...next]);
    }
    // Arrow keys move without a drag, so they are saved here.
    const moves = changes.getByType("position").filter((c) => c.position && c.dragging !== true);
    if (moves.length) moveBlocks(new Map(moves.map((c) => [c.id, { x: snap(c.position!.x), y: snap(c.position!.y) }])));
  }, [setNodes]);

  const fit = useCallback((ms = 280) => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    void flow.setViewport(viewport(), { duration: still ? 0 : ms });
  }, [flow, viewport]);

  useEffect(() => { fit(0); }, [flowId, fit]);
  // Keep the flow in view when the space around it changes, unless the person moved it.
  const moved = useRef(false);
  useEffect(() => {
    const el = box.current!;
    const watch = new ResizeObserver(() => { if (!moved.current) void flow.setViewport(viewport()); });
    watch.observe(el);
    return () => watch.disconnect();
  }, [flow, viewport]);
  useEffect(() => { moved.current = false; }, [flowId]);
  // A new block that landed outside the screen is brought into view.
  const count = graph.nodes.length;
  const before = useRef(count);
  useEffect(() => {
    if (count > before.current && !moved.current) fit();
    before.current = count;
  }, [count, fit]);

  const onConnectEnd = useCallback<OnConnectEnd>((_, c) => {
    if (c.isValid || !c.fromNode || !c.toNode) return;
    const problem = connectionProblem(app.getState().graph, c.fromNode.id, (c.fromHandle?.id ?? "out") as Port, c.toNode.id);
    if (problem) say(app.getState().t.connect[problem], "error");
  }, []);

  const drop = (e: DragEvent) => {
    const type = e.dataTransfer.getData(DRAG_TYPE) as NodeType;
    if (!blockTypes.includes(type)) return;
    e.preventDefault();
    const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    addBlock(type, { x: p.x - STATION.width / 2, y: p.y - STATION.centerY });
  };

  const keys = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, select, [contenteditable], a, button")) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const ids = app.getState().selected;
    if (mod && key === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (mod && key === "y") { e.preventDefault(); redo(); }
    else if (mod && key === "a") { e.preventDefault(); select(app.getState().graph.nodes.map((n) => n.id)); }
    else if (mod && key === "d") { e.preventDefault(); duplicateBlocks(ids); }
    else if (key === "delete" || key === "backspace") {
      e.preventDefault();
      if (picked.length) { disconnect(picked); setPicked([]); }
      removeBlocks(ids);
    } else if (!mod && key === "l") { tidy(); requestAnimationFrame(() => fit()); }
    else if (!mod && key === "0") fit();
    else if (key === "enter") {
      const id = el.closest<HTMLElement>(".react-flow__node")?.dataset.id;
      if (id) { e.preventDefault(); inspect(id); }
    }
  };

  return (
    <div ref={box} className="flow-box" onKeyDown={keys} onDrop={drop} onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}>
      <ReactFlow<StationNode, TrackEdge>
        nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={(changes) => {
          const picks = changes.getByType("select");
          if (picks.length) setPicked((old) => { const next = new Set(old); for (const c of picks) if (c.selected) next.add(c.id); else next.delete(c.id); return [...next]; });
        }}
        onNodeDragStop={(_, __, all) => moveBlocks(new Map(all.map((n) => [n.id, { x: snap(n.position.x), y: snap(n.position.y) }])))}
        onSelectionDragStop={(_, all) => moveBlocks(new Map(all.map((n) => [n.id, { x: snap(n.position.x), y: snap(n.position.y) }])))}
        onNodeClick={(e, n) => { if (!e.shiftKey && !e.ctrlKey && !e.metaKey && !(e.target as HTMLElement).closest("a")) inspect(n.id); }}
        onPaneClick={() => inspect(null)}
        onConnect={(c) => connect(c.source, (c.sourceHandle ?? "out") as Port, c.target)}
        onConnectEnd={onConnectEnd}
        isValidConnection={(c) => connectionProblem(app.getState().graph, c.source, (c.sourceHandle ?? "out") as Port, c.target) === null}
        onMoveStart={(e) => { if (e) moved.current = true; }}
        connectionLineComponent={ConnectionTrack} connectionRadius={56}
        snapToGrid snapGrid={[8, 8]} nodeDragThreshold={3} minZoom={FIT.min} maxZoom={2}
        selectionMode={SelectionMode.Partial} multiSelectionKeyCode={["Shift", "Meta", "Control"]} deleteKeyCode={null}
        elevateNodesOnSelect={false} elevateEdgesOnSelect={false} zoomOnDoubleClick={false} forceColorMode="light"
        aria-label={t.tools.canvas}
      >
        <Background variant={BackgroundVariant.Lines} gap={COLUMN / 4} lineWidth={2} color="var(--map-line)" />
      </ReactFlow>
      <CanvasTools fit={() => { moved.current = false; fit(); }} zoom={(by) => { moved.current = true; void (by > 0 ? flow.zoomIn({ duration: 160 }) : flow.zoomOut({ duration: 160 })); }} />
    </div>
  );
}

/** Keeps the old objects when nothing changed, so 100 blocks do not all draw again. */
function toNodes(blocks: { id: string; x: number; y: number; name: string }[], old: StationNode[], selected: string[]): StationNode[] {
  const known = new Map(old.map((n) => [n.id, n]));
  return blocks.map((b) => {
    const n = known.get(b.id);
    if (n && n.position.x === b.x && n.position.y === b.y && n.ariaLabel === b.name) return n;
    return { ...(n ?? {}), id: b.id, type: "station" as const, position: { x: b.x, y: b.y }, data: {}, ariaLabel: b.name, width: STATION.width, height: STATION.height, selected: selected.includes(b.id) };
  });
}

export default function Canvas({ onReady }: { onReady: () => void }) {
  useEffect(() => { const f = requestAnimationFrame(() => requestAnimationFrame(onReady)); return () => cancelAnimationFrame(f); }, [onReady]);
  return <ReactFlowProvider><Flow /></ReactFlowProvider>;
}
