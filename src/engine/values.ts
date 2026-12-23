import type { Data, Operator, Scalar, TransformOp, Value } from "./types";

export type Outputs = Record<string, Data | undefined>;

const own = (o: Data | undefined, k: string): Scalar =>
  o && Object.prototype.hasOwnProperty.call(o, k) ? (o[k] ?? null) : null;

/** A lone reference keeps its type; mixed content becomes text. */
export function resolve(value: Value, outputs: Outputs): Scalar {
  const parts = value.filter((p) => p.t === "ref" || p.v !== "");
  const only = parts[0];
  if (parts.length === 0) return "";
  if (parts.length === 1 && only) return only.t === "text" ? only.v : own(outputs[only.node], only.key);
  return parts.map((p) => (p.t === "text" ? p.v : show(own(outputs[p.node], p.key)))).join("");
}

export const show = (v: Scalar | undefined): string => (v === null || v === undefined ? "" : String(v));

/** Accepts "1,250.50", "$99" and plain numbers. Returns null when it is not a number. */
export function toNumber(v: Scalar): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.replace(/[\s$,]/g, "");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function compare(left: Scalar, op: Operator, right: Scalar): boolean {
  if (op === "empty") return show(left).trim() === "";
  if (op === "not_empty") return show(left).trim() !== "";
  const a = toNumber(left);
  const b = toNumber(right);
  const l = show(left).trim().toLowerCase();
  const r = show(right).trim().toLowerCase();
  const numeric = a !== null && b !== null;
  switch (op) {
    case "eq": return numeric ? a === b : l === r;
    case "neq": return numeric ? a !== b : l !== r;
    case "contains": return r !== "" && l.includes(r);
    case "gt": return numeric && a > b;
    case "gte": return numeric && a >= b;
    case "lt": return numeric && a < b;
    case "lte": return numeric && a <= b;
  }
}

export class ValueError extends Error {
  constructor(public code: "not_a_number" | "divide_by_zero", public detail = "") {
    super(code);
  }
}

const num = (v: Scalar): number => {
  const n = toNumber(v);
  if (n === null) throw new ValueError("not_a_number", show(v).slice(0, 60));
  return n;
};
/** Removes binary floating point noise without changing the visible value. */
const clean = (n: number) => Number(n.toPrecision(12));

export const binaryTransforms: ReadonlySet<TransformOp> = new Set([
  "join", "add", "subtract", "multiply", "divide", "round",
]);

export function transform(op: TransformOp, a: Scalar, b: Scalar): Scalar {
  switch (op) {
    case "join": return show(a) + show(b);
    case "upper": return show(a).toUpperCase();
    case "lower": return show(a).toLowerCase();
    case "trim": return show(a).trim();
    case "add": return clean(num(a) + num(b));
    case "subtract": return clean(num(a) - num(b));
    case "multiply": return clean(num(a) * num(b));
    case "divide": {
      const d = num(b);
      if (d === 0) throw new ValueError("divide_by_zero");
      return clean(num(a) / d);
    }
    case "round": {
      const places = Math.min(6, Math.max(0, Math.trunc(show(b).trim() === "" ? 0 : num(b))));
      return Number(num(a).toFixed(places));
    }
    case "money": return money(num(a));
  }
}

export const money = (n: number): string =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
