"use client";
import type { CSSProperties } from "react";
import { indexGraph } from "@/engine/graph";
import { boundsOf, FIT, stationCenter, trackPath } from "@/engine/track";
import type { Graph } from "@/engine/types";
import { summaryOf } from "@/client/blocks";
import { useT } from "@/client/store";
import { StationBody, stationSize, stationStyle } from "./station";
import { Track } from "./track";

/** The flow as plain HTML and SVG. It is in the first response, before any script runs. */
export function StaticMap({ graph }: { graph: Graph }) {
  const t = useT();
  const b = boundsOf(graph.nodes);
  const { nodes } = indexGraph(graph);
  const size = { "--w": `${b.width}px`, "--h": `${b.height}px`, "--fit-pad": `${FIT.padding * 2}px`, "--fit-max": FIT.max, "--fit-min": FIT.min, width: b.width, height: b.height } as CSSProperties;
  return (
    <div className="static-map">
      <div className="static-stage" style={size}>
        <svg className="static-tracks" width={b.width} height={b.height} aria-hidden="true">
          <g transform={`translate(${-b.x} ${-b.y})`}>
            {graph.edges.map((e) => <Track key={e.id} port={e.port} dim={false} d={trackPath(stationCenter(nodes.get(e.source)!), stationCenter(nodes.get(e.target)!), e.port)} />)}
          </g>
        </svg>
        {graph.nodes.map((n) => (
          <div key={n.id} className="station" style={{ ...stationSize, ...stationStyle({ x: n.x - b.x, y: n.y - b.y }), position: "absolute" }}>
            <StationBody node={n} step={undefined} issue={undefined} summary={summaryOf(n, graph, t)} />
          </div>
        ))}
        {graph.edges.filter((e) => e.port !== "out").map((e) => <PortTag key={e.id} graph={graph} source={e.source} port={e.port as "yes" | "no"} origin={b} />)}
      </div>
    </div>
  );
}

function PortTag({ graph, source, port, origin }: { graph: Graph; source: string; port: "yes" | "no"; origin: { x: number; y: number } }) {
  const t = useT();
  const n = graph.nodes.find((x) => x.id === source)!;
  const p = tagPosition(n, port);
  return <span className={`port-tag port-tag-${port}`} style={{ left: p.x - origin.x, top: p.y - origin.y }}>{t.ports[port]}</span>;
}

export const tagPosition = (n: { x: number; y: number }, port: "yes" | "no") => {
  const c = stationCenter(n);
  return port === "yes" ? { x: c.x + 58, y: c.y + 20 } : { x: c.x - 24, y: c.y + 52 };
};
