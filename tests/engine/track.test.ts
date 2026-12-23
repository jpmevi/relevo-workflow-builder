import { describe, expect, it } from "vitest";
import { trackPoints, type Point } from "@/engine/track";
import type { Port } from "@/engine/types";

const octilinear = (p: Point[]) => p.slice(1).every((q, i) => {
  const dx = Math.abs(q.x - p[i]!.x);
  const dy = Math.abs(q.y - p[i]!.y);
  return dx < 0.01 || dy < 0.01 || Math.abs(dx - dy) < 0.01;
});

describe("tracks", () => {
  const targets = [-900, -208, -40, 0, 60, 120, 208, 300, 624, 900].flatMap((x) => [-528, -264, -30, 0, 20, 41, 90, 264, 528].map((y) => ({ x, y })));
  for (const port of ["out", "yes", "no"] as Port[])
    it(`only turn 45° (${port})`, () => {
      for (const to of targets) {
        const points = trackPoints({ x: 0, y: 0 }, to, port);
        expect(points[0]).toEqual({ x: 0, y: 0 });
        expect(points.at(-1)).toEqual(to);
        expect(octilinear(points), JSON.stringify(to)).toBe(true);
      }
    });
});
