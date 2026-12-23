import type { Data, NodeOf } from "./types";
import { compare, resolve, transform, type Outputs } from "./values";

/** Uses a fixed set of operations. Nothing a visitor writes is ever run as code. */
export function runCondition(node: NodeOf<"condition">, outputs: Outputs): { input: Data; output: Data } {
  const input: Data = {};
  const results = node.config.rules.map((r, i) => {
    const left = resolve(r.left, outputs);
    const right = resolve(r.right, outputs);
    input[`left_${i + 1}`] = left;
    if (r.op !== "empty" && r.op !== "not_empty") input[`right_${i + 1}`] = right;
    return compare(left, r.op, right);
  });
  return { input, output: { result: node.config.match === "all" ? results.every(Boolean) : results.some(Boolean) } };
}

export function runTransform(node: NodeOf<"transform">, outputs: Outputs): { input: Data; output: Data } {
  const input: Data = {};
  const output: Data = {};
  for (const o of node.config.outputs) {
    const a = resolve(o.a, outputs);
    const b = resolve(o.b, outputs);
    input[`${o.key}_a`] = a;
    if (b !== "") input[`${o.key}_b`] = b;
    output[o.key] = transform(o.op, a, b);
  }
  return { input, output };
}
