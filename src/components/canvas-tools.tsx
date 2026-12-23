"use client";
import { useEffect, useRef } from "react";
import { inspect, redo, tidy, undo, useApp, useT } from "@/client/store";
import { Glyph, type GlyphName } from "./marks";

function Tool({ icon, label, onClick, disabled }: { icon: GlyphName; label: string; onClick: () => void; disabled?: boolean }) {
  return <button type="button" className="tool" aria-label={label} title={label} onClick={onClick} disabled={disabled}><Glyph name={icon} /></button>;
}

export function CanvasTools({ fit, zoom }: { fit: () => void; zoom: (by: number) => void }) {
  const t = useT();
  const canUndo = useApp((s) => s.past.length > 0);
  const canRedo = useApp((s) => s.future.length > 0);
  const help = useRef<HTMLDialogElement>(null);
  return (
    <>
      <div className="tools" role="toolbar" aria-label={t.tools.canvas}>
        <Tool icon="undo" label={t.tools.undo} onClick={undo} disabled={!canUndo} />
        <Tool icon="redo" label={t.tools.redo} onClick={redo} disabled={!canRedo} />
        <i />
        <Tool icon="arrange" label={t.tools.arrange} onClick={() => { tidy(); requestAnimationFrame(fit); }} />
        <Tool icon="fit" label={t.tools.fit} onClick={fit} />
        <Tool icon="minus" label={t.tools.zoomOut} onClick={() => zoom(-1)} />
        <Tool icon="plus" label={t.tools.zoomIn} onClick={() => zoom(1)} />
        <i />
        <Tool icon="keys" label={t.tools.keys} onClick={() => help.current?.showModal()} />
      </div>
      <dialog ref={help} className="modal" aria-labelledby="keys-title" onClick={(e) => { if (e.target === help.current) help.current?.close(); }}>
        <div className="modal-body">
          <h2 id="keys-title">{t.tools.keys}</h2>
          <dl className="keys">{t.keys.map(([k, what]) => <div key={k}><dt>{k}</dt><dd>{what}</dd></div>)}</dl>
          <p>{t.keysConnect}</p>
          <form method="dialog"><button className="button">{t.close}</button></form>
        </div>
      </dialog>
    </>
  );
}

/** Says how many things block the flow and goes to the first one. */
export function Issues() {
  const t = useT();
  const issues = useApp((s) => s.issues);
  const first = issues.find((i) => i.node);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!issues.length && document.activeElement === button.current) button.current?.blur(); }, [issues.length]);
  if (!issues.length) return null;
  const general = issues.find((i) => !i.node);
  return (
    <button ref={button} type="button" className="issues" onClick={() => first?.node && inspect(first.node)}>
      <Glyph name="alert" /> <b>{t.issues.title(issues.length)}</b>{general && <span>{t.issues.codes[general.code]}</span>}
    </button>
  );
}
