"use client";
import { useId, useState, type FormEvent } from "react";
import type { InputField } from "@/engine/types";
import type { Dict } from "@/lib/i18n";
import { Glyph } from "./marks";

type Props = {
  t: Dict; fields: InputField[]; label: string; busyLabel: string; disabled?: boolean; prefill: boolean;
  /** Returns the keys of the fields to correct, or null when it was sent. */
  send: (values: Record<string, string>) => Promise<string[] | null>;
};

/** The same form in the editor and on the phone. */
export function RunForm({ t, fields, label, busyLabel, disabled, prefill, send }: Props) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState<Record<string, string>>({});
  const check = (values: Record<string, string>, keys?: string[]) =>
    Object.fromEntries(fields.flatMap((f) => {
      const v = values[f.key]?.trim() ?? "";
      if (!v) return f.required ? [[f.key, t.form.required]] : [];
      const wrong = keys ? keys.includes(f.key) : (f.type === "number" && !/^[+-]?[\d$,\s]*\.?\d+$/.test(v)) || (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
      return wrong ? [[f.key, t.form.bad[f.type]]] : [];
    }));
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v)]));
    const problems = check(values);
    setBad(problems);
    const first = Object.keys(problems)[0];
    if (first) { (form.elements.namedItem(first) as HTMLElement | null)?.focus(); return; }
    setBusy(true);
    try { const wrong = await send(values); if (wrong) setBad(check(values, wrong)); } finally { setBusy(false); }
  };
  return (
    <form className="run-form" onSubmit={submit} noValidate>
      {fields.map((f, i) => (
        <div className="field" key={f.key}>
          <label className="field-label" htmlFor={`${id}-${f.key}`}>{f.label}</label>
          <input id={`${id}-${f.key}`} className="input" name={f.key} maxLength={200} defaultValue={prefill ? f.sample : ""} placeholder={prefill ? undefined : f.sample}
            type={f.type === "email" ? "email" : "text"} inputMode={f.type === "number" ? "decimal" : f.type === "email" ? "email" : undefined} autoComplete="off"
            enterKeyHint={i === fields.length - 1 ? "send" : "next"} aria-invalid={bad[f.key] ? true : undefined} aria-describedby={bad[f.key] ? `${id}-${f.key}-e` : undefined} />
          {bad[f.key] && <p className="field-error" id={`${id}-${f.key}-e`}>{bad[f.key]}</p>}
        </div>
      ))}
      <button className="button button-go" disabled={disabled || busy} aria-busy={busy}><Glyph name="play" />{busy ? busyLabel : label}</button>
    </form>
  );
}
