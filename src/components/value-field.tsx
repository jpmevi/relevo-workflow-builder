"use client";
import { useId, useRef, useState } from "react";
import type { Part, Value } from "@/engine/types";
import { show } from "@/engine/values";
import { labelOf, type DataOption } from "@/client/blocks";
import { useApp, useT } from "@/client/store";
import { Glyph, Marker } from "./marks";

/** Always text, data, text, data, text: there is a place to type on both sides of each piece of data. */
function spaced(value: Value): Value {
  const out: Value = [];
  for (const p of value) {
    const last = out.at(-1);
    if (p.t === "text") { if (last?.t === "text") out[out.length - 1] = { t: "text", v: last.v + p.v }; else out.push(p); }
    else { if (last?.t !== "text") out.push({ t: "text", v: "" }); out.push(p); }
  }
  if (out.at(-1)?.t !== "text") out.push({ t: "text", v: "" });
  return out;
}
const packed = (v: Value): Value => v.filter((p) => p.t === "ref" || p.v !== "");

type Props = { label: string; value: Value; onChange: (v: Value) => void; options: DataOption[]; hint?: string | undefined; bad?: boolean | undefined };

/** A field that mixes typed text with data picked from earlier blocks. */
export function ValueField({ label, value, onChange, options, hint, bad }: Props) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const caret = useRef<{ part: number; at: number } | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const nodes = useApp((s) => s.graph.nodes);
  const parts = spaced(value);
  const example = parts.map((p) => (p.t === "text" ? p.v : show(options.find((o) => o.node === p.node && o.key === p.key)?.sample))).join("");

  const insert = (o: DataOption) => {
    const spot = caret.current ?? { part: parts.length - 1, at: Infinity };
    const target = parts[spot.part];
    const data: Part = { t: "ref", node: o.node, key: o.key };
    const next = target?.t === "text"
      ? [...parts.slice(0, spot.part), { t: "text" as const, v: target.v.slice(0, spot.at) }, data, { t: "text" as const, v: target.v.slice(spot.at) }, ...parts.slice(spot.part + 1)]
      : [...parts, data];
    onChange(packed(next));
    caret.current = null;
    setOpen(false);
    toggle.current?.focus();
  };

  return (
    <div className="field" role="group" aria-labelledby={`${id}-l`}>
      <div className="field-head">
        <span className="field-label" id={`${id}-l`}>{label}</span>
        <button ref={toggle} type="button" className="link-button" aria-expanded={open} aria-controls={`${id}-data`} onClick={() => setOpen(!open)}><Glyph name="plus" size={14} />{t.block.insert}</button>
      </div>
      <div className="value-box" data-bad={bad || undefined}>
        {parts.map((p, i) => {
          if (p.t === "text")
            return (
              <input key={`t${i}`} className="value-text" aria-label={label} aria-invalid={bad || undefined} value={p.v} maxLength={600} data-only={parts.length === 1 || undefined}
                size={Math.max(1, p.v.length)}
                onChange={(e) => onChange(packed(parts.map((q, j) => (j === i ? { t: "text", v: e.target.value } : q))))}
                onSelect={(e) => { caret.current = { part: i, at: e.currentTarget.selectionStart ?? p.v.length }; }}
                onKeyDown={(e) => { if (e.key === "Backspace" && e.currentTarget.selectionStart === 0 && e.currentTarget.selectionEnd === 0 && i > 0) { e.preventDefault(); onChange(packed(parts.filter((_, j) => j !== i - 1))); } }}
              />
            );
          const source = nodes.find((n) => n.id === p.node);
          const known = options.some((o) => o.node === p.node && o.key === p.key);
          const name = source ? `${source.name}: ${labelOf(source, p.key)}` : t.block.lost;
          return (
            <span key={`r${i}`} className="data-pill" data-lost={!known || undefined}>
              {source && <Marker type={source.type} />}<span>{source ? labelOf(source, p.key) : t.block.lost}</span>
              <button type="button" aria-label={t.block.removeData(name)} onClick={() => onChange(packed(parts.filter((_, j) => j !== i)))}><Glyph name="cross" size={12} /></button>
            </span>
          );
        })}
      </div>
      {parts.some((p) => p.t === "ref") && example.trim() !== "" && <p className="field-example">{t.block.example}: <span>{example}</span></p>}
      {hint && <p className="field-hint">{hint}</p>}
      {open && (
        <div className="data-list" id={`${id}-data`}>
          {options.length === 0 ? <p>{t.block.noData}</p> : (
            <ul aria-label={t.block.pick}>
              {options.map((o, i) => (
                <li key={`${o.node}.${o.key}`}>
                  {options[i - 1]?.node !== o.node && <span className="data-source"><Marker type={o.type} />{o.nodeName}</span>}
                  <button type="button" onClick={() => insert(o)}><span>{o.label}</span><span className="data-sample">{show(o.sample) || "…"}</span></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
