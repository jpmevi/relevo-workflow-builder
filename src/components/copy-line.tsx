"use client";
import { useEffect, useState } from "react";
import { useT } from "@/client/store";
import { Glyph } from "./marks";

export function CopyLine({ label, value }: { label: string; value: string }) {
  const t = useT();
  const [state, setState] = useState<"idle" | "copied" | "select">("idle");
  useEffect(() => { if (state === "copied") { const x = setTimeout(() => setState("idle"), 1800); return () => clearTimeout(x); } }, [state]);
  const copy = async () => { try { await navigator.clipboard.writeText(value); setState("copied"); } catch { setState("select"); } };
  return (
    <div className="field">
      <div className="field-head"><span className="field-label">{label}</span>
        <button type="button" className="link-button" onClick={copy}><Glyph name={state === "copied" ? "check" : "copy"} size={14} />{state === "copied" ? t.try.copied : t.try.copy}</button></div>
      <code className="code-line" data-select={state === "select" || undefined}>{value}</code>
    </div>
  );
}
