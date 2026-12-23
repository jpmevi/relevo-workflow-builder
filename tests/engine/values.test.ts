import { describe, expect, it } from "vitest";
import { compare, resolve, toNumber, transform, ValueError } from "@/engine/values";
import { ref, text } from "@/engine/types";

describe("values", () => {
  it("keeps the type of a single reference and joins mixed content", () => {
    const out = { a: { n: 148, s: "Ana" } };
    expect(resolve([ref("a", "n")], out)).toBe(148);
    expect(resolve([...text("Hi "), ref("a", "s")], out)).toBe("Hi Ana");
    expect(resolve([ref("gone", "x")], out)).toBeNull();
  });
  it("never reads inherited properties", () => {
    expect(resolve([ref("a", "constructor")], { a: {} })).toBeNull();
  });
  it("reads numbers the way people write them", () => {
    expect(toNumber("$1,250.50")).toBe(1250.5);
    expect(toNumber("12abc")).toBeNull();
    expect(toNumber("0x10")).toBeNull();
    expect(toNumber("1e9")).toBeNull();
    expect(toNumber("")).toBeNull();
  });
});

describe("conditions", () => {
  it("compares numbers as numbers and text without case", () => {
    expect(compare("99", "gt", "100")).toBe(false);
    expect(compare(100, "gt", "100")).toBe(false);
    expect(compare("1,000", "gt", 100)).toBe(true);
    expect(compare("Ana", "eq", "ana ")).toBe(true);
    expect(compare("abc", "gt", "1")).toBe(false);
    expect(compare(null, "empty", "")).toBe(true);
    expect(compare("hola", "contains", "")).toBe(false);
  });
});

describe("transforms", () => {
  it("calculates without floating point noise", () => {
    expect(transform("add", 0.1, 0.2)).toBe(0.3);
    expect(transform("money", "1234.5", "")).toBe("$1,234.50");
    expect(transform("round", 2.345, "1")).toBe(2.3);
    expect(transform("join", "a", 1)).toBe("a1");
  });
  it("explains impossible operations", () => {
    expect(() => transform("divide", 1, 0)).toThrow(ValueError);
    expect(() => transform("add", "x", 1)).toThrow("not_a_number");
  });
  it("treats code as plain text", () => {
    expect(transform("upper", "process.exit(1)", "")).toBe("PROCESS.EXIT(1)");
  });
});
