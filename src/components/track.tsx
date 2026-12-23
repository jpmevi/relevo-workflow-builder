"use client";
import { memo, useEffect, useRef } from "react";
import type { Port } from "@/engine/types";
import type { EdgeView } from "@/client/playback";

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** A piece of line. While data travels, the train paints it and carries the value. */
export const Track = memo(function Track({ d, port, view, dim, selected, beside }: { d: string; port: Port; view?: EdgeView | undefined; dim: boolean; selected?: boolean; /** Puts the value to the right of the line, where there is room on a phone. */ beside?: boolean }) {
  const painted = useRef<SVGPathElement>(null);
  const train = useRef<SVGGElement>(null);
  const phase = view?.phase;
  const ms = view?.ms ?? 0;

  useEffect(() => {
    const path = painted.current;
    const cab = train.current;
    if (!path || !cab) return;
    if (phase !== "moving") { path.style.strokeDashoffset = ""; return; }
    const total = path.getTotalLength();
    let frame = 0;
    let begin = 0;
    const move = (now: number) => {
      begin ||= now;
      const t = Math.min(1, (now - begin) / ms);
      const p = path.getPointAtLength(total * ease(t));
      cab.setAttribute("transform", `translate(${p.x} ${p.y})`);
      path.style.strokeDashoffset = String(1 - ease(t));
      if (t < 1) frame = requestAnimationFrame(move);
    };
    move(performance.now());
    frame = requestAnimationFrame(move);
    return () => cancelAnimationFrame(frame);
  }, [phase, ms, d]);

  const width = Math.max(44, (view?.cargo.length ?? 0) * 8.6 + 24);
  const left = beside ? -12 : -width / 2;
  return (
    <g className={`track track-${port}${dim ? " is-dim" : ""}${selected ? " is-selected" : ""}`}>
      <path className="track-base" d={d} />
      <path ref={painted} className="track-paint" d={d} pathLength={1} data-phase={phase ?? "none"} />
      <g ref={train} className="train" data-on={phase === "moving"}>
        {phase === "moving" && <><rect x={left} y={-15} width={width} height={30} rx={6} /><text textAnchor="middle" x={left + width / 2} y={5}>{view!.cargo}</text></>}
      </g>
    </g>
  );
});
