"use client";
import { useEffect, useRef, useState } from "react";
import type { InputField } from "@/engine/types";
import { request, RequestError } from "@/client/api";
import { apiText, dict, type Lang } from "@/lib/i18n";
import { Glyph, Logo, Marker } from "./marks";
import { RunForm } from "./run-form";

/** What opens on the phone after scanning the code. */
export function PublicForm({ lang, token, title, fields, order }: { lang: Lang; token: string; title: string; fields: InputField[]; order: boolean }) {
  const t = dict[lang];
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // One key per form, so tapping twice or losing the signal does not create two orders.
  const key = useRef("");
  useEffect(() => { if (sent) heading.current?.focus(); }, [sent]);

  const send = async (values: Record<string, string>) => {
    setError(null);
    key.current ||= crypto.randomUUID();
    try {
      await request(`/api/forms/${token}`, "POST", { key: key.current, values });
      key.current = "";
      setSent(true);
      return null;
    } catch (e) {
      const code = e instanceof RequestError ? e : new RequestError("other", 0);
      if (code.code === "invalid" && Array.isArray(code.data.fields)) return code.data.fields as string[];
      setError(code.status === 404 ? t.form.expired : apiText(t, code.code));
      return [];
    }
  };

  return (
    <main className="public" lang={lang}>
      <header><Logo /><span>Relevo</span></header>
      {sent ? (
        <div className="public-sent" data-status="succeeded">
          <span className="station-marker"><Marker type="form" /><span className="badge" aria-hidden="true"><Glyph name="check" size={14} /></span></span>
          <h1 ref={heading} tabIndex={-1}>{t.form.sent}</h1>
          <p>{t.form.sentHint}</p>
          <button type="button" className="button" onClick={() => setSent(false)}>{t.form.another}</button>
        </div>
      ) : (
        <>
          <h1>{title}</h1>
          <RunForm t={t} fields={fields} prefill label={order ? t.try.send : t.try.sendForm} busyLabel={t.try.sending} send={send} />
          {error && <p className="field-error" role="alert">{error}</p>}
        </>
      )}
      <p className="public-note">{t.form.demo}</p>
    </main>
  );
}
