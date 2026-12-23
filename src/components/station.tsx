"use client";
import { memo, useEffect, useState } from "react";
import { STATION, type Point } from "@/engine/track";
import type { FlowNode, Scalar } from "@/engine/types";
import { show } from "@/engine/values";
import { summaryOf } from "@/client/blocks";
import type { StepView } from "@/client/playback";
import { useApp, useT } from "@/client/store";
import { duration, errorText } from "@/lib/i18n";
import { Glyph, Marker, type GlyphName } from "./marks";

const statusGlyph: Record<StepView["status"], GlyphName> = { waiting: "clock", running: "play", succeeded: "check", failed: "cross", retrying: "retry", skipped: "skip" };

/** Seconds left until the next try, counted only while it matters. */
function useCountdown(until: number | null): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (until === null) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [until]);
  return until === null ? 0 : left;
}

export function StatusChip({ step }: { step: StepView }) {
  const t = useT();
  const left = useCountdown(step.status === "retrying" ? step.until : null);
  const label = step.status === "retrying" ? t.retryIn(step.attempt + 1, left)
    : step.status === "succeeded" && step.ms !== null ? duration(step.ms) : t.status[step.status];
  return (
    <span className="chip" data-status={step.status}>
      <Glyph name={statusGlyph[step.status]} size={14} />
      {step.status === "succeeded" && <span className="sr">{t.status.succeeded}, </span>}
      <span className="nums">{label}</span>
    </span>
  );
}

const cell = (v: Scalar | undefined) => show(v ?? "");

/** What the block produced, hanging from its station: the page, the row or the message. */
export function Ticket({ node, step }: { node: FlowNode; step: StepView }) {
  const t = useT();
  const { output, input } = step;
  if (step.status === "failed" || step.status === "retrying")
    return step.error ? <p className="ticket ticket-error">{errorText(t, step.error)}</p> : null;
  if (step.status !== "succeeded" || !output) return null;
  if (node.type === "pdf" && typeof output.document_id === "string")
    return (
      <a className="ticket ticket-pdf nodrag nopan" href={`/api/documents/${output.document_id}`} download={cell(output.file)} aria-label={t.results.download(cell(output.file))}>
        <span className="mini-page" aria-hidden="true"><i /><b>{cell(input?.heading)}</b><i /><i /></span>
        <span className="ticket-text"><b>{cell(output.number)}</b><span className="ticket-link"><Glyph name="download" size={14} />PDF</span></span>
      </a>
    );
  if (node.type === "table" && input)
    return (
      <div className="ticket ticket-row">
        <b>{cell(output.table)} <span className="nums">#{cell(output.row)}</span></b>
        <span className="ticket-cells">{Object.entries(input).filter(([, v]) => v !== null && v !== "").slice(0, 3).map(([k, v]) => <span key={k}>{cell(v)}</span>)}</span>
      </div>
    );
  if (node.type === "notify" && input)
    return <div className="ticket ticket-note"><b>{cell(input.title)}</b><span>{cell(input.message)}</span></div>;
  return null;
}

/** Everything drawn for a block. The first paint and the editor use this same piece. */
export const StationBody = memo(function StationBody({ node, step, issue, summary }: { node: FlowNode; step: StepView | undefined; issue: string | undefined; summary: string }) {
  return (
    <div className="station-body" data-status={step?.status ?? "idle"} data-type={node.type} data-issue={issue ? "" : undefined}>
      <div className="station-label">
        <span className="station-name">{node.name}</span>
        <span className="station-summary">{summary}</span>
      </div>
      <div className="station-marker">
        <Marker type={node.type} />
        {step?.status === "running" && <span className="ring" aria-hidden="true" />}
        {step && step.status !== "waiting" && step.status !== "running" && <span className="badge" aria-hidden="true"><Glyph name={statusGlyph[step.status]} size={14} /></span>}
        {!step && issue && <span className="badge badge-issue" aria-hidden="true"><Glyph name="alert" size={14} /></span>}
      </div>
      <div className="station-foot">
        {step ? <><StatusChip step={step} /><Ticket node={node} step={step} /></> : issue ? <p className="ticket ticket-issue">{issue}</p> : null}
      </div>
    </div>
  );
});

/** Reads one block from the store, so only the blocks that change are drawn again. */
export function useStation(id: string) {
  const t = useT();
  const node = useApp((s) => s.graph.nodes.find((n) => n.id === id));
  const step = useApp((s) => s.view?.steps[id]);
  const issue = useApp((s) => { const i = s.issues.find((x) => x.node === id); return i ? s.t.issues.codes[i.code] : undefined; });
  const summary = useApp((s) => { const n = s.graph.nodes.find((x) => x.id === id); return n ? summaryOf(n, s.graph, s.t) : ""; });
  return { t, node, step, issue, summary };
}

export const stationSize = { width: STATION.width, height: STATION.height };
export const stationStyle = (p: Point) => ({ transform: `translate(${p.x}px, ${p.y}px)` });
