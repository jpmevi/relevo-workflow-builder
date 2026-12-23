"use client";
import { useId, useState, type ReactNode } from "react";
import { connectionProblem } from "@/engine/graph";
import { destinations, fieldTypes, frequencies, isTrigger, operators, portsOf, text, transforms, type FlowNode, type InputField, type NodeOf } from "@/engine/types";
import { binaryTransforms } from "@/engine/values";
import { dataOptions, slug } from "@/client/blocks";
import { closeSheet, connect, currentFlow, disconnect, duplicateBlocks, removeBlocks, updateBlock, useApp, useT } from "@/client/store";
import type { Dict } from "@/lib/i18n";
import { CopyLine } from "./copy-line";
import { Glyph, Marker } from "./marks";
import { ValueField } from "./value-field";

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className="field"><label className="field-label" htmlFor={id}>{label}</label>{children(id)}</div>;
}
function Text({ label, value, onChange, max = 60 }: { label: string; value: string; onChange: (v: string) => void; max?: number }) {
  // An empty name is not valid, so the last good one is kept until something is written.
  const [draft, setDraft] = useState<string | null>(null);
  return <Field label={label}>{(id) => <input id={id} className="input" value={draft ?? value} maxLength={max} onBlur={() => setDraft(null)} onChange={(e) => { const v = e.target.value; if (v.trim()) { setDraft(null); onChange(v); } else setDraft(v); }} />}</Field>;
}
function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return <Field label={label}>{(id) => <span className="select"><select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select><Glyph name="chevron" size={16} /></span>}</Field>;
}
function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>;
}
function Group({ title, remove, onRemove, children }: { title: string; remove: string; onRemove: (() => void) | null; children: ReactNode }) {
  return (
    <fieldset className="group">
      <legend>{title}</legend>
      {onRemove && <button type="button" className="icon-button group-remove" aria-label={remove} title={remove} onClick={onRemove}><Glyph name="trash" size={16} /></button>}
      {children}
    </fieldset>
  );
}
const Add = ({ label, onClick, disabled }: { label: string; onClick: () => void; disabled: boolean }) =>
  <button type="button" className="button button-quiet" onClick={onClick} disabled={disabled}><Glyph name="plus" size={16} />{label}</button>;

const swap = <T,>(list: readonly T[], i: number, patch: Partial<T>): T[] => list.map((x, j) => (j === i ? { ...x, ...patch } : x));
const without = <T,>(list: readonly T[], i: number): T[] => list.filter((_, j) => j !== i);

export function Inspector({ id }: { id: string }) {
  const t = useT();
  const node = useApp((s) => s.graph.nodes.find((n) => n.id === id));
  const issues = useApp((s) => s.issues);
  if (!node) return null;
  const mine = issues.filter((i) => i.node === id);
  return (
    <div className="inspector" key={id}>
      <header className="panel-head">
        <Marker type={node.type} />
        <div><h2>{t.types[node.type][0]}</h2><p>{t.types[node.type][1]}</p></div>
        <button type="button" className="button" onClick={closeSheet}>{t.done}</button>
      </header>
      <div className="panel-scroll">
        {mine.length > 0 && <ul className="issue-list">{[...new Set(mine.map((i) => i.code))].map((c) => <li key={c}><Glyph name="alert" size={16} />{t.issues.codes[c]}</li>)}</ul>}
        <Text label={t.block.name} value={node.name} onChange={(name) => updateBlock(id, (n) => ({ ...n, name }), "name")} />
        <Config node={node} bad={(f) => mine.some((i) => i.field === f)} t={t} />
        <Connections node={node} />
        <div className="actions">
          <button type="button" className="button button-quiet" onClick={() => duplicateBlocks([id])}><Glyph name="copy" size={16} />{t.block.duplicate}</button>
          <button type="button" className="button button-quiet button-danger" onClick={() => removeBlocks([id])}><Glyph name="trash" size={16} />{t.block.remove}</button>
        </div>
      </div>
    </div>
  );
}

/** Connect and disconnect with a list. Works the same with a keyboard, a finger or a screen reader. */
function Connections({ node }: { node: FlowNode }) {
  const t = useT();
  const graph = useApp((s) => s.graph);
  return (
    <section className="connections">
      <h3>{t.block.goesTo}</h3>
      {portsOf(node.type).map((port) => {
        const out = graph.edges.filter((e) => e.source === node.id && e.port === port);
        const possible = graph.nodes.filter((n) => connectionProblem(graph, node.id, port, n.id) === null);
        return (
          <div key={port} className="connection" data-port={port}>
            {port !== "out" && <span className={`port-tag port-tag-${port}`}>{t.ports[port]}</span>}
            <ul>
              {out.map((e) => { const n = graph.nodes.find((x) => x.id === e.target)!; return <li key={e.id}><Marker type={n.type} /><span>{n.name}</span><button type="button" className="icon-button" aria-label={t.block.unlink(n.name)} title={t.block.unlink(n.name)} onClick={() => disconnect([e.id])}><Glyph name="cross" size={14} /></button></li>; })}
              {possible.length > 0 && (
                <li><span className="select"><select aria-label={`${t.block.goesTo} ${port === "out" ? "" : t.ports[port]}`.trim()} value="" onChange={(e) => connect(node.id, port, e.target.value)}><option value="" disabled>{t.block.choose}</option>{possible.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</select><Glyph name="chevron" size={16} /></span></li>
              )}
              {out.length === 0 && possible.length === 0 && <li className="muted">{t.block.nowhere}</li>}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

function Config({ node, bad, t }: { node: FlowNode; bad: (field: string) => boolean; t: Dict }) {
  const graph = useApp((s) => s.graph);
  const options = isTrigger(node.type) ? [] : dataOptions(graph, node.id);
  const save = <T extends FlowNode>(n: T, patch: Partial<T["config"]>, key?: string) => updateBlock(node.id, () => ({ ...n, config: { ...n.config, ...patch } }) as FlowNode, key);
  const b = t.block;

  switch (node.type) {
    case "form": return <><Text label={b.formTitle} value={node.config.title} onChange={(title) => save(node, { title }, "title")} /><Fields node={node} t={t} /></>;
    case "webhook": return <><Hook t={t} /><Fields node={node} t={t} /><Check label={b.signed} checked={node.config.signed} onChange={(signed) => save(node, { signed })} />{node.config.signed && <Secret t={t} />}</>;
    case "schedule": return <><Select label={b.every} value={node.config.every} options={frequencies.map((f) => [f, b.frequencies[f]] as const)} onChange={(every) => save(node, { every })} />
      <p className={`note${node.config.every === "daily" ? "" : " note-warn"}`}>{node.config.every === "daily" ? t.try.scheduleDaily : t.try.scheduleNo}</p></>;
    case "condition": {
      const { rules, match } = node.config;
      return <>
        {rules.length > 1 && <Select label={b.match} value={match} options={[["all", b.all], ["any", b.any]]} onChange={(m) => save(node, { match: m })} />}
        {rules.map((r, i) => (
          <Group key={i} title={b.rule(i + 1)} remove={b.removeRule(i + 1)} onRemove={rules.length > 1 ? () => save(node, { rules: without(rules, i) }) : null}>
            <ValueField label={b.left} value={r.left} options={options} bad={bad(`rules.${i}.left`)} onChange={(left) => save(node, { rules: swap(rules, i, { left }) }, `r${i}l`)} />
            <Select label={b.op} value={r.op} options={operators.map((o) => [o, t.ops[o]] as const)} onChange={(op) => save(node, { rules: swap(rules, i, { op }) })} />
            {r.op !== "empty" && r.op !== "not_empty" && <ValueField label={b.right} value={r.right} options={options} bad={bad(`rules.${i}.right`)} onChange={(right) => save(node, { rules: swap(rules, i, { right }) }, `r${i}r`)} />}
          </Group>
        ))}
        <Add label={b.addRule} disabled={rules.length >= 5} onClick={() => save(node, { rules: [...rules, { left: [], op: "eq", right: [] }] })} />
      </>;
    }
    case "transform": {
      const { outputs } = node.config;
      return <>
        {outputs.map((o, i) => (
          <Group key={i} title={b.output(i + 1)} remove={b.removeOutput(o.key)} onRemove={outputs.length > 1 ? () => save(node, { outputs: without(outputs, i) }) : null}>
            <Name label={b.outName} value={o.key} taken={outputs.map((x) => x.key)} onChange={(key) => save(node, { outputs: swap(outputs, i, { key }) })} />
            <Select label={b.operation} value={o.op} options={transforms.map((x) => [x, t.transforms[x]] as const)} onChange={(op) => save(node, { outputs: swap(outputs, i, { op }) })} />
            <ValueField label={b.a} value={o.a} options={options} bad={bad(`outputs.${i}.a`)} onChange={(a) => save(node, { outputs: swap(outputs, i, { a }) }, `o${i}a`)} />
            {binaryTransforms.has(o.op) && <ValueField label={b.b} value={o.b} options={options} bad={bad(`outputs.${i}.b`)} onChange={(v) => save(node, { outputs: swap(outputs, i, { b: v }) }, `o${i}b`)} />}
          </Group>
        ))}
        <Add label={b.addOutput} disabled={outputs.length >= 8} onClick={() => save(node, { outputs: [...outputs, { key: slug("result", outputs.map((o) => o.key)), op: "join", a: [], b: [] }] })} />
      </>;
    }
    case "pdf":
      return <>{(["heading", "to", "concept", "amount", "note"] as const).map((f) => <ValueField key={f} label={b[f]} value={node.config[f]} options={options} bad={bad(f)} onChange={(v) => save(node, { [f]: v }, f)} />)}</>;
    case "table": {
      const { columns } = node.config;
      return <>
        <Text label={b.table} value={node.config.table} onChange={(table) => save(node, { table }, "table")} />
        {columns.map((c, i) => (
          <Group key={i} title={`${b.column} ${i + 1}`} remove={b.removeColumn(c.key)} onRemove={columns.length > 1 ? () => save(node, { columns: without(columns, i) }) : null}>
            <Name label={b.column} value={c.key} taken={columns.map((x) => x.key)} onChange={(key) => save(node, { columns: swap(columns, i, { key }) })} />
            <ValueField label={b.value} value={c.value} options={options} bad={bad(`columns.${i}.value`)} onChange={(value) => save(node, { columns: swap(columns, i, { value }) }, `c${i}`)} />
          </Group>
        ))}
        <Add label={b.addColumn} disabled={columns.length >= 8} onClick={() => save(node, { columns: [...columns, { key: slug(b.column, columns.map((c) => c.key)), value: [] }] })} />
      </>;
    }
    case "http": {
      const c = node.config;
      return <>
        <Select label={b.destination} value={c.destination} options={destinations.map((d) => [d, b.destinations[d]] as const)} onChange={(destination) => save(node, { destination, path: text(destination === "demo" ? "/sales" : "/latest?base=USD&symbols=EUR"), method: "GET" })} />
        <p className="note">{b.destinationHint}</p>
        <Select label={b.method} value={c.method} options={[["GET", "GET"], ["POST", "POST"]]} onChange={(method) => save(node, { method, ...(method === "POST" && c.destination === "demo" ? { path: text("/reservations") } : {}) })} />
        <ValueField label={b.path} value={c.path} options={options} bad={bad("path")} hint={b.pathHints[c.destination]} onChange={(path) => save(node, { path }, "path")} />
        {c.method === "POST" && <>
          {c.body.map((x, i) => (
            <Group key={i} title={`${b.value} ${i + 1}`} remove={b.removeColumn(x.key)} onRemove={() => save(node, { body: without(c.body, i) })}>
              <Name label={b.outName} value={x.key} taken={c.body.map((y) => y.key)} onChange={(key) => save(node, { body: swap(c.body, i, { key }) })} />
              <ValueField label={b.value} value={x.value} options={options} bad={bad(`body.${i}.value`)} onChange={(value) => save(node, { body: swap(c.body, i, { value }) }, `b${i}`)} />
            </Group>
          ))}
          <Add label={b.addBody} disabled={c.body.length >= 8} onClick={() => save(node, { body: [...c.body, { key: slug("value", c.body.map((x) => x.key)), value: [] }] })} />
        </>}
      </>;
    }
    case "notify": return <>
      <ValueField label={b.messageTitle} value={node.config.title} options={options} bad={bad("title")} onChange={(title) => save(node, { title }, "title")} />
      <ValueField label={b.message} value={node.config.message} options={options} bad={bad("message")} onChange={(message) => save(node, { message }, "message")} />
    </>;
  }
}

/** Names used as data keys. They are cleaned when the person leaves the field. */
function Name({ label, value, taken, onChange }: { label: string; value: string; taken: string[]; onChange: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <Field label={label}>{(id) => <input id={id} className="input" maxLength={32} value={draft ?? value.replaceAll("_", " ")} onChange={(e) => setDraft(e.target.value)}
    onBlur={() => { if (draft?.trim()) { const next = slug(draft, taken.filter((k) => k !== value)); if (next !== value) onChange(next); } setDraft(null); }} />}</Field>;
}

function Fields({ node, t }: { node: NodeOf<"form"> | NodeOf<"webhook">; t: Dict }) {
  const { fields } = node.config;
  const b = t.block;
  const save = (next: InputField[], key?: string) => updateBlock(node.id, (n) => (n.type === "form" || n.type === "webhook" ? ({ ...n, config: { ...n.config, fields: next } } as FlowNode) : n), key);
  return (
    <>
      <h3>{node.type === "form" ? b.fields : b.data}</h3>
      {fields.map((f, i) => (
        <Group key={f.key} title={f.label} remove={b.removeField(f.label)} onRemove={fields.length > 1 ? () => save(without(fields, i)) : null}>
          <Text label={b.field} value={f.label} onChange={(label) => save(swap(fields, i, { label }), `f${i}l`)} />
          <div className="pair">
            <Select label={b.type} value={f.type} options={fieldTypes.map((x) => [x, b.fieldTypes[x]] as const)} onChange={(type) => save(swap(fields, i, { type }))} />
            <Field label={b.sample}>{(id) => <input id={id} className="input" value={f.sample} maxLength={120} onChange={(e) => save(swap(fields, i, { sample: e.target.value }), `f${i}s`)} />}</Field>
          </div>
          <Check label={b.required} checked={f.required} onChange={(required) => save(swap(fields, i, { required }))} />
        </Group>
      ))}
      <Add label={node.type === "form" ? b.addField : b.addData} disabled={fields.length >= 8} onClick={() => save([...fields, { key: slug(b.field, fields.map((f) => f.key)), label: `${b.field} ${fields.length + 1}`, type: "text", required: false, sample: "" }])} />
    </>
  );
}

function Hook({ t }: { t: Dict }) {
  const token = useApp((s) => currentFlow(s).hookToken);
  return token ? <CopyLine label={t.try.hook} value={`${location.origin}/api/hooks/${token}`} /> : null;
}
function Secret({ t }: { t: Dict }) {
  const secret = useApp((s) => currentFlow(s).hookSecret);
  return <><CopyLine label={t.block.secret} value={secret} /><p className="note">{t.block.signedHint}</p></>;
}
