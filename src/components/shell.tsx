"use client";
import dynamic from "next/dynamic";
import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { sameGraph } from "@/engine/graph";
import { nodeTypes, isTrigger, type NodeType } from "@/engine/types";
import { templateKeys, template, type TemplateKey } from "@/lib/templates";
import { clock, type Lang } from "@/lib/i18n";
import {
  activate, addBlock, addFlow, app, boot, closeSheet, currentFlow, goBackTo, hush, loadVersions, openFlow, openTab, resume, triggerBlock, useApp, useT, watch,
} from "@/client/store";
import { Issues } from "./canvas-tools";
import { LineView } from "./line-view";
import { Glyph, Logo, Marker } from "./marks";
import { StaticMap } from "./static-map";

const Panel = dynamic(() => import("./panel").then((m) => m.Panel));
const Canvas = dynamic(() => import("./canvas"), { ssr: false });
const wide = "(min-width: 900px)";

/** Lets the page answer to touches first. Returns a way to cancel. */
function whenIdle(work: () => void): () => void {
  if (typeof requestIdleCallback === "function") { const id = requestIdleCallback(work, { timeout: 1200 }); return () => cancelIdleCallback(id); }
  const id = setTimeout(work, 200);
  return () => clearTimeout(id);
}

/**
 * Null means "not known yet": both layouts are in the page and CSS shows one.
 * A phone says so in its request, so it only gets the layout it needs.
 */
function useWide(phone: boolean): boolean | null {
  const [value, setValue] = useState<boolean | null>(phone ? false : null);
  useEffect(() => {
    const m = matchMedia(wide);
    const read = () => startTransition(() => setValue(m.matches));
    read();
    m.addEventListener("change", read);
    return () => m.removeEventListener("change", read);
  }, []);
  return value;
}

export default function Shell({ phone }: { phone: boolean }) {
  const t = useT();
  const isWide = useWide(phone);
  useEffect(() => {
    let stop: (() => void) | null = null;
    let gone = false;
    const wait = whenIdle(() => void boot().then(() => { if (!gone && app.getState().ready) stop = watch(); }));
    return () => { gone = true; wait(); stop?.(); };
  }, []);
  return (
    <div className="shell">
      <a className="skip" href="#flow">{t.skip}</a>
      <TopBar />
      <main id="flow" className="work" tabIndex={-1}>
        <h1 className="sr">{t.h1}</h1>
        {isWide !== false && <div className="desk"><Palette /><Stage /><aside className="panel" aria-label={t.tabs.try}><Panel prefix="side" /></aside></div>}
        {isWide !== true && <div className="pocket"><Issues /><LineView /></div>}
      </main>
      {isWide !== true && <BottomBar />}
      {isWide === false && <Sheet />}
      <StatusBar />
      <Toast />
    </div>
  );
}

/** The drawn map stays until the editor has painted in the same place. */
function Stage() {
  const graph = useApp((s) => s.graph);
  const [load, setLoad] = useState(false);
  const [ready, setReady] = useState(false);
  const done = useCallback(() => setReady(true), []);
  useEffect(() => whenIdle(() => setLoad(true)), []);
  return (
    <div className="stage" data-ready={ready}>
      {!ready && <StaticMap graph={graph} />}
      {load && <Canvas onReady={done} />}
      <Issues />
    </div>
  );
}

function TopBar() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const flows = useApp((s) => s.flows);
  const flowId = useApp((s) => s.flowId);
  const other = lang === "en" ? "es" : "en";
  return (
    <header className="topbar">
      <a className="brand" href={`/${lang}`}><Logo /><span>Relevo</span></a>
      <nav className="flows" aria-label={t.flows}>
        <span className="select flow-select"><select aria-label={t.flows} value={flowId} onChange={(e) => openFlow(e.target.value)}>{flows.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select><Glyph name="chevron" size={16} /></span>
        <ul>{flows.map((f) => <li key={f.id}><button type="button" aria-current={f.id === flowId ? "page" : undefined} onClick={() => openFlow(f.id)}>{f.name}</button></li>)}</ul>
        <NewFlow />
      </nav>
      <Versions />
      <a className="lang" href={`/${other}`} hrefLang={other} lang={other} onClick={() => { document.cookie = `lang=${other}; path=/; max-age=31536000; samesite=lax`; }}>{t.otherLang}</a>
    </header>
  );
}

/** A small menu that closes with Escape or a click outside, and gives the focus back. */
function useMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    addEventListener("pointerdown", out);
    addEventListener("keydown", esc);
    return () => { removeEventListener("pointerdown", out); removeEventListener("keydown", esc); };
  }, [open]);
  return { open, setOpen, root, button };
}

const choice = (lang: Lang) => Object.fromEntries(templateKeys.map((k) => { const x = template(k, lang); return [k, { name: x.name, type: triggerBlock(x.graph)!.type }]; })) as Record<TemplateKey, { name: string; type: NodeType }>;
const choices = { en: choice("en"), es: choice("es") };

function NewFlow() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const ready = useApp((s) => s.ready);
  const { open, setOpen, root, button } = useMenu();
  return (
    <div className="menu" ref={root}>
      <button ref={button} type="button" className="icon-button" aria-label={t.tools.newFlow} title={t.tools.newFlow} aria-expanded={open} disabled={!ready} onClick={() => setOpen(!open)}><Glyph name="plus" /></button>
      <div className="menu-body" data-open={open} inert={!open}>
        <h2>{t.tools.newFlow}</h2>
        <ul>{templateKeys.map((k) => { const x = choices[lang][k]; return <li key={k}><button type="button" onClick={() => { setOpen(false); void addFlow(k); }}><Marker type={x.type} />{x.name}</button></li>; })}</ul>
      </div>
    </div>
  );
}

function Versions() {
  const t = useT();
  const lang = useApp((s) => s.lang);
  const ready = useApp((s) => s.ready);
  const n = useApp((s) => currentFlow(s).activeVersion);
  const same = useApp((s) => sameGraph(currentFlow(s).active, s.graph));
  const broken = useApp((s) => s.issues.length > 0);
  const versions = useApp((s) => s.versions);
  const { open, setOpen, root, button } = useMenu();
  return (
    <div className="versions">
      <div className="menu" ref={root}>
        <button ref={button} type="button" className="version-button" aria-expanded={open} disabled={!ready} title={same ? t.version.same : t.version.changes} onClick={() => { setOpen(!open); if (!open) void loadVersions(); }}>
          <span className="version-dot" data-same={same} aria-hidden="true" /><span>{n === null ? t.version.none : t.version.active(n)}</span><Glyph name="chevron" size={16} />
        </button>
        <div className="menu-body menu-right" data-open={open} inert={!open}>
          <h2>{t.version.list}</h2>
          <p className="muted">{same ? t.version.same : t.version.changes}</p>
          <ul className="version-list">{(versions ?? []).map((v) => (
            <li key={v.number}><span><b>{t.version.number(v.number)}</b><span>{clock(v.createdAt, lang)}, {t.version.blocks(v.blocks)}</span></span>
              {v.number === n && same ? <span className="muted">{t.version.current}</span> : <button type="button" className="button button-quiet" onClick={() => { setOpen(false); void goBackTo(v.number); }}>{t.version.back}</button>}</li>
          ))}</ul>
        </div>
      </div>
      <button type="button" className="button button-ink" disabled={!ready || same || broken} onClick={activate}>{t.version.activate}</button>
    </div>
  );
}

function Palette() {
  const t = useT();
  const groups: [string, NodeType[]][] = [[t.groups.start, nodeTypes.filter(isTrigger)], [t.groups.logic, ["condition", "transform"]], [t.groups.action, ["pdf", "table", "http", "notify"]]];
  return (
    <section className="palette" aria-label={t.palette.title}>
      {groups.map(([name, list]) => (
        <div key={name}><h2>{name}</h2><ul>{list.map((x) => (
          <li key={x}><button type="button" draggable title={`${t.types[x][1]}. ${t.palette.hint}`} onClick={() => addBlock(x)} onDragStart={(e) => { e.dataTransfer.setData("application/x-relevo-block", x); e.dataTransfer.effectAllowed = "copy"; }}><Marker type={x} /><span>{t.types[x][0]}</span></button></li>
        ))}</ul></div>
      ))}
    </section>
  );
}

function BottomBar() {
  const t = useT();
  const kind = useApp((s) => triggerBlock(s.graph)?.type);
  const order = useApp((s) => currentFlow(s).template === "order");
  return (
    <div className="bottombar">
      <button type="button" className="button button-go" onClick={() => openTab("try")}><Glyph name="play" />{kind === "schedule" ? t.try.runNow : kind === "webhook" ? t.try.sendTest : order ? t.try.send : t.try.sendForm}</button>
      <button type="button" className="button button-quiet" onClick={() => openTab("runs")}>{t.tabs.runs}</button>
      <button type="button" className="button button-quiet" onClick={() => openTab("results")}>{t.tabs.results}</button>
    </div>
  );
}

/** On a phone the panel opens over the line. When a run starts it closes, so the line can be seen. */
function Sheet() {
  const open = useApp((s) => s.sheet);
  const runId = useApp((s) => s.view?.runId);
  const status = useApp((s) => s.view?.status);
  const ref = useRef<HTMLDialogElement>(null);
  const seen = useRef(runId);
  useEffect(() => {
    if (runId !== seen.current && status === "queued") closeSheet();
    seen.current = runId;
  }, [runId, status]);
  useEffect(() => {
    const el = ref.current!;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return <dialog ref={ref} className="sheet" onClose={closeSheet} onClick={(e) => { if (e.target === ref.current) closeSheet(); }}><div className="sheet-body panel">{open && <Panel prefix="sheet" />}</div></dialog>;
}

function StatusBar() {
  const t = useT();
  const live = useApp((s) => s.live);
  const save = useApp((s) => s.save);
  const ready = useApp((s) => s.ready);
  const error = useApp((s) => s.bootError);
  return (
    <footer className="statusbar">
      <p><b>{t.demoShort}.</b> <span>{t.demo}</span></p>
      {error ? <button type="button" className="status-warn" onClick={() => void boot().then(() => { if (app.getState().ready) watch(); })}><Glyph name="retry" size={14} />{t.api[error] ?? t.api.other}</button> : (
        <>
          <span className="save-state" data-state={save}>{ready ? t.save[save] : t.loading}</span>
          <span className="live" data-state={live} aria-live="polite">
            {live === "paused" ? <button type="button" onClick={resume}>{t.live.paused}. {t.live.resume}</button> : <><i aria-hidden="true" />{t.live[live]}</>}
          </span>
        </>
      )}
      {live === "offline" && <p className="offline" role="status">{t.offlineNote}</p>}
    </footer>
  );
}

function Toast() {
  const t = useT();
  const notice = useApp((s) => s.notice);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!notice || held) return;
    const timer = setTimeout(hush, notice.tone === "error" ? 7000 : 4000);
    return () => clearTimeout(timer);
  }, [notice, held]);
  return (
    <div className="toasts" aria-live="polite" role="status" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}>
      {notice && <div className="toast" data-tone={notice.tone} key={notice.id}><span>{notice.text}</span><button type="button" className="icon-button" aria-label={t.close} onClick={hush}><Glyph name="cross" size={16} /></button></div>}
    </div>
  );
}
