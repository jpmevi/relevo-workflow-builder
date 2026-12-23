"use client";
import { useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import { encode } from "uqr";
import { LIMITS, type Data } from "@/engine/types";
import { show } from "@/engine/values";
import { labelOf, triggerBlock } from "@/client/blocks";
import { cargoOf } from "@/client/playback";
import { closeRun, currentFlow, loadResults, openTab, retryRun, run, setChaos, showRun, useApp, useT, closeSheet, type Tab } from "@/client/store";
import { duration, errorText } from "@/lib/i18n";
import type { RunDto, StepDto } from "@/lib/api-types";
import { CopyLine } from "./copy-line";
import { Inspector } from "./inspector";
import { Glyph, Marker } from "./marks";
import { RunForm } from "./run-form";
import { StatusChip } from "./station";

const tabs: Tab[] = ["try", "runs", "results"];

export function Panel({ prefix }: { prefix: string }) {
  const t = useT();
  const tab = useApp((s) => s.tab);
  const inspecting = useApp((s) => s.inspecting);
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  if (inspecting) return <Inspector id={inspecting} />;
  const keys = (e: KeyboardEvent) => {
    const move = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!move) return;
    e.preventDefault();
    const next = tabs[(tabs.indexOf(tab) + move + tabs.length) % tabs.length]!;
    openTab(next);
    refs.current[next]?.focus();
  };
  return (
    <>
      <div className="tabs" role="tablist" onKeyDown={keys}>
        {tabs.map((x) => (
          <button key={x} ref={(el) => { refs.current[x] = el; }} type="button" role="tab" id={`${prefix}-tab-${x}`} aria-selected={tab === x} aria-controls={`${prefix}-panel`} tabIndex={tab === x ? 0 : -1} onClick={() => openTab(x)}>{t.tabs[x]}</button>
        ))}
        <button type="button" className="icon-button sheet-close" aria-label={t.close} onClick={closeSheet}><Glyph name="cross" /></button>
      </div>
      <div className="panel-scroll" role="tabpanel" id={`${prefix}-panel`} aria-labelledby={`${prefix}-tab-${tab}`} tabIndex={0}>
        {tab === "try" ? <Try /> : tab === "runs" ? <Runs /> : <Results />}
      </div>
    </>
  );
}

/* ---------- Try it ---------- */

function Try() {
  const t = useT();
  const graph = useApp((s) => s.graph);
  const flow = useApp(currentFlow);
  const ready = useApp((s) => s.ready);
  const trigger = triggerBlock(graph);
  if (!trigger) return <p className="empty">{t.try.noTrigger}</p>;
  const active = flow.active && triggerBlock(flow.active);
  return (
    <div className="try">
      <section className="try-main">
        <h2>{trigger.type === "form" ? trigger.config.title : trigger.name}</h2>
        {trigger.type === "schedule" ? (
          <>
            <p className={`note${trigger.config.every === "daily" ? "" : " note-warn"}`}>{trigger.config.every === "daily" ? t.try.scheduleDaily : t.try.scheduleNo}</p>
            <RunForm key={flow.id} t={t} fields={[]} label={t.try.runNow} busyLabel={t.try.sending} disabled={!ready} prefill send={run} />
          </>
        ) : (
          <RunForm key={`${flow.id}-${trigger.config.fields.map((f) => f.key + f.type).join()}`} t={t} fields={trigger.config.fields} disabled={!ready} prefill send={run} busyLabel={t.try.sending}
            label={trigger.type === "webhook" ? t.try.sendTest : flow.template === "order" ? t.try.send : t.try.sendForm} />
        )}
      </section>
      <Chaos />
      {active?.type === "form" && <Phone token={flow.formToken} version={flow.activeVersion} />}
      {trigger.type === "webhook" && flow.hookToken && (
        <section className="hook">
          <CopyLine label={t.try.hook} value={`${location.origin}/api/hooks/${flow.hookToken}`} />
          <CopyLine label={t.try.example} value={`curl -X POST ${location.origin}/api/hooks/${flow.hookToken} -H 'Content-Type: application/json' -d '${JSON.stringify(Object.fromEntries(trigger.config.fields.map((f) => [f.key, f.sample])))}'`} />
        </section>
      )}
    </div>
  );
}

function Phone({ token, version }: { token: string; version: number | null }) {
  const t = useT();
  const url = token ? `${location.origin}/f/${token}` : "";
  const code = useMemo(() => {
    if (!url) return null;
    const { data, size } = encode(url, { ecc: "M", border: 0 });
    return { size, d: data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("") };
  }, [url]);
  return (
    <section className="phone">
      <div className="qr">
        {code && <svg viewBox={`-2 -2 ${code.size + 4} ${code.size + 4}`} role="img" aria-label={t.try.qrAlt} shapeRendering="crispEdges"><rect x="-2" y="-2" width="100%" height="100%" fill="#fff" /><path d={code.d} fill="#14202b" /></svg>}
      </div>
      <div><h3>{t.try.phone}</h3><p>{t.try.phoneHint(version)}</p>
        {url && <a className="text-link" href={url} target="_blank" rel="noreferrer">{t.try.openForm}<Glyph name="external" size={14} /></a>}</div>
    </section>
  );
}

function Chaos() {
  const t = useT();
  const chaos = useApp((s) => currentFlow(s).chaos);
  const graph = useApp((s) => s.graph);
  const steps = graph.nodes.filter((n) => n !== triggerBlock(graph));
  const node = steps.find((n) => n.id === chaos?.node);
  const on = Boolean(node);
  const pick = steps.find((n) => n.type === "http" || n.type === "pdf") ?? steps[0];
  return (
    <section className="chaos" data-on={on}>
      <button type="button" className="switch" role="switch" aria-checked={on} disabled={!pick} onClick={() => setChaos(on || !pick ? null : { node: pick.id, fails: 2 })}>
        <span className="switch-track" aria-hidden="true"><i /></span><span>{t.try.fail}</span>
      </button>
      {on && chaos && (
        <>
          <div className="pair">
            <span className="select"><select aria-label={t.try.failBlock} value={chaos.node} onChange={(e) => setChaos({ ...chaos, node: e.target.value })}>{steps.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select><Glyph name="chevron" size={16} /></span>
            <span className="select"><select aria-label={t.try.failTimes} value={chaos.fails} onChange={(e) => setChaos({ ...chaos, fails: Number(e.target.value) })}><option value={1}>{t.try.once}</option><option value={2}>{t.try.twice}</option><option value={LIMITS.maxAttempts}>{t.try.always}</option></select><Glyph name="chevron" size={16} /></span>
          </div>
          <p>{t.try.failHint(chaos.fails)}</p>
        </>
      )}
    </section>
  );
}

/* ---------- Runs ---------- */

const clock = (iso: string, lang: string) => new Intl.DateTimeFormat(lang, { hour: "numeric", minute: "2-digit", second: "2-digit" }).format(new Date(iso));

function Runs() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const runs = useApp((s) => s.runs);
  const open = useApp((s) => s.openRun);
  const bootError = useApp((s) => s.bootError);
  if (open) return <RunDetail key={open.id} run={open} />;
  if (runs === null) return bootError ? null : <p className="empty" aria-live="polite">{t.runs.loading}</p>;
  if (!runs.length) return <div className="empty"><h2>{t.runs.empty}</h2><p>{t.runs.emptyHint}</p><button type="button" className="button" onClick={() => openTab("try")}>{t.tabs.try}</button></div>;
  return (
    <ul className="run-list">
      {runs.map((r) => (
        <li key={r.id}><button type="button" onClick={() => showRun(r.id)}>
          <span className="run-mark" data-status={r.status}><Glyph name={r.status === "succeeded" ? "check" : r.status === "failed" ? "cross" : "play"} size={14} /></span>
          <span className="run-what"><b>{cargoOf(r.input) || t.runs.from[r.source]}</b><span>{t.runs.from[r.source]}</span></span>
          <span className="run-when"><span>{t.runs.summary[r.status]}</span><time dateTime={r.createdAt}>{clock(r.createdAt, lang)}</time></span>
        </button></li>
      ))}
    </ul>
  );
}

function Values({ title, data }: { title: string; data: Data | null }) {
  const t = useT();
  const entries = Object.entries(data ?? {}).filter(([k]) => k !== "document_id");
  return (
    <div className="values"><h4>{title}</h4>
      {entries.length ? <dl>{entries.map(([k, v]) => <div key={k}><dt>{k.replaceAll("_", " ")}</dt><dd>{show(v) || "—"}</dd></div>)}</dl> : <p>{t.runs.nothing}</p>}
    </div>
  );
}

function RunDetail({ run: r }: { run: RunDto }) {
  const t = useT();
  const failed = r.steps.find((s) => s.status === "failed");
  const order = r.graph.nodes.map((n) => n.id);
  const seen = [...r.steps].sort((a, b) => start(a) - start(b) || order.indexOf(a.nodeId) - order.indexOf(b.nodeId));
  const total = r.finishedAt ? Date.parse(r.finishedAt) - Date.parse(r.createdAt) : null;
  const failedName = r.graph.nodes.find((n) => n.id === failed?.nodeId)?.name;
  return (
    <div className="run-detail">
      <button type="button" className="link-button" onClick={closeRun}><Glyph name="back" size={16} />{t.runs.back}</button>
      <h2>{r.status === "failed" ? t.runs.stopped : total !== null ? t.runs.finished(duration(total)) : t.runs.summary[r.status]}</h2>
      <p className="muted">{t.runs.from[r.source]}{r.version ? `, ${t.version.number(r.version).toLowerCase()}` : ""}</p>
      {failed && failedName && <button type="button" className="button button-go" onClick={() => retryRun(r.id)}><Glyph name="retry" />{t.runs.again(failedName)}</button>}
      <ol className="step-list">
        {seen.map((s) => {
          const node = r.graph.nodes.find((n) => n.id === s.nodeId);
          if (!node) return null;
          const names = (d: Data | null) => d && Object.fromEntries(Object.entries(d).map(([k, v]) => [labelOf(node, k), v]));
          return (
            <li key={s.nodeId}>
              <details open={s.status === "failed"}>
                <summary><Marker type={node.type} /><span>{node.name}</span><StatusChip step={{ ...s, until: null }} /><Glyph name="chevron" size={16} /></summary>
                {s.attempts.length > 1 && <ol className="attempts">{s.attempts.map((a, i) => <li key={i}><Glyph name={a.error ? "cross" : "check"} size={14} /><span>{t.runs.attempt(i + 1)}</span><span>{a.error ? errorText(t, a.error) : t.status.succeeded}</span><span className="nums">{duration(a.ms)}</span></li>)}</ol>}
                {s.error && s.attempts.length <= 1 && <p className="field-error">{errorText(t, s.error)}</p>}
                {s.status !== "skipped" && <><Values title={t.runs.in} data={names(s.input)} /><Values title={t.runs.out} data={names(s.output)} /></>}
              </details>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
const start = (s: StepDto) => (s.attempts[0] ? Date.parse(s.attempts[0].startedAt) : Infinity);

/* ---------- Results ---------- */

function Results() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const results = useApp((s) => s.results);
  const ready = useApp((s) => s.ready);
  useEffect(() => { if (ready) void loadResults(); }, [ready]);
  if (!results) return <p className="empty" aria-live="polite">{t.loading}</p>;
  const tables = [...new Set(results.rows.map((r) => r.table))];
  return (
    <div className="results">
      <section><h2>{t.results.inbox}</h2>
        {results.notices.length ? <ul className="inbox">{results.notices.slice(0, 8).map((n) => <li key={n.id}><b>{n.title}</b><span>{n.message}</span><time dateTime={n.createdAt}>{clock(n.createdAt, lang)}</time></li>)}</ul> : <p className="muted">{t.results.noInbox}</p>}
      </section>
      <section><h2>{t.results.documents}</h2>
        {results.documents.length ? <ul className="docs">{results.documents.slice(0, 8).map((d) => <li key={d.id}><a href={`/api/documents/${d.id}`} download={`${d.number}.pdf`}><span className="mini-page" aria-hidden="true"><i /><b>{show(d.data.heading)}</b><i /><i /></span><span><b>{d.number}</b><span>{show(d.data.to)}</span></span><span className="nums">{cargoOf({ amount: d.data.amount ?? null })}</span><Glyph name="download" /></a></li>)}</ul> : <p className="muted">{t.results.noDocuments}</p>}
      </section>
      <section><h2>{t.results.tables}</h2>
        {tables.length ? tables.map((name) => {
          const rows = results.rows.filter((r) => r.table === name);
          const columns = [...new Set(rows.flatMap((r) => Object.keys(r.data)))].slice(0, 5);
          return (
            <div className="table-wrap" key={name} tabIndex={0} role="region" aria-label={name}>
              <table><caption>{name}</caption><thead><tr><th scope="col">{t.results.row}</th>{columns.map((c) => <th scope="col" key={c}>{c.replaceAll("_", " ")}</th>)}</tr></thead>
                <tbody>{rows.slice(0, 20).map((r) => <tr key={r.id}><th scope="row" className="nums">{r.row}</th>{columns.map((c) => <td key={c}>{show(r.data[c] ?? "") || "—"}</td>)}</tr>)}</tbody></table>
            </div>
          );
        }) : <p className="muted">{t.results.noTables}</p>}
      </section>
    </div>
  );
}
