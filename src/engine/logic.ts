import type { Data, NodeOf } from "./types";
import { binaryTransforms, compare, resolve, transform, type Outputs } from "./values";

/* These two blocks use a fixed set of operations. Nothing a visitor writes is ever run as code. */

export function conditionInput(node: NodeOf<"condition">, outputs: Outputs): Data {
  return Object.fromEntries(node.config.rules.flatMap((r, i) => [
    [`left_${i + 1}`, resolve(r.left, outputs)],
    ...(r.op === "empty" || r.op === "not_empty" ? [] : [[`right_${i + 1}`, resolve(r.right, outputs)]]),
  ]));
}

export function runCondition(node: NodeOf<"condition">, outputs: Outputs): Data {
  const results = node.config.rules.map((r) => compare(resolve(r.left, outputs), r.op, resolve(r.right, outputs)));
  return { result: node.config.match === "all" ? results.every(Boolean) : results.some(Boolean) };
}

export function transformInput(node: NodeOf<"transform">, outputs: Outputs): Data {
  return Object.fromEntries(node.config.outputs.flatMap((o) => [
    [`${o.key}_a`, resolve(o.a, outputs)],
    ...(binaryTransforms.has(o.op) ? [[`${o.key}_b`, resolve(o.b, outputs)]] : []),
  ]));
}

export function runTransform(node: NodeOf<"transform">, outputs: Outputs): Data {
  return Object.fromEntries(node.config.outputs.map((o) => [o.key, transform(o.op, resolve(o.a, outputs), resolve(o.b, outputs))]));
}
