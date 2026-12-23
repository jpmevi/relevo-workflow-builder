import type { Port } from "./types";

/** Track geometry: only horizontal, vertical and 45° pieces, with rounded corners. */
export type Point = { x: number; y: number };

/** Station box, in canvas units. Tracks run from marker centre to marker centre. */
export const STATION = { width: 176, height: 236, marker: 60, centerY: 80 } as const;
/** Length hidden under the marker plus a short straight exit. */
const STUB = 46;
/** Height of the lane that passes under the stations of the same row. */
const LANE = 84;

export const stationCenter = (p: Point): Point => ({ x: p.x + STATION.width / 2, y: p.y + STATION.centerY });

export function trackPoints(a: Point, b: Point, port: Port = "out"): Point[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (port === "no") {
    if (dy > 40 && dx >= STUB + 40) {
      const c = Math.min(40, dy / 2);
      return [a, { x: a.x, y: b.y - c }, { x: a.x + c, y: b.y }, b];
    }
    const lane = a.y + LANE;
    const rise = lane - b.y;
    if (dy <= 40 && dx >= STUB + rise + 24)
      return [a, { x: a.x, y: lane - 16 }, { x: a.x + 16, y: lane }, { x: b.x - STUB - rise, y: lane }, { x: b.x - STUB, y: b.y }, b];
  }
  const h = Math.abs(dy);
  const s = Math.sign(dy);
  if (h < 1 && dx >= 0) return [a, b];
  if (h >= 1 && dx >= h + STUB * 2) return [a, { x: a.x + STUB, y: a.y }, { x: a.x + STUB + h, y: b.y }, b];
  if (h >= 1 && dx >= STUB * 2 + 16) {
    const d = (dx - STUB * 2) / 2;
    return [a, { x: a.x + STUB, y: a.y }, { x: a.x + STUB + d, y: a.y + d * s }, { x: a.x + STUB + d, y: b.y - d * s }, { x: b.x - STUB, y: b.y }, b];
  }
  return detour(a, b);
}

/** The target is behind the source: go round between the two rows. */
function detour(a: Point, b: Point): Point[] {
  const c = 16;
  const far = Math.abs(b.y - a.y) > LANE * 2;
  const lane = far ? (a.y < b.y ? a.y : b.y) + LANE : Math.max(a.y, b.y) + LANE;
  const s1 = Math.sign(lane - a.y) || 1;
  const s2 = Math.sign(b.y - lane) || 1;
  const r = a.x + STUB + c;
  const l = b.x - STUB - c;
  return [
    a, { x: r - c, y: a.y }, { x: r, y: a.y + c * s1 }, { x: r, y: lane - c * s1 }, { x: r - c, y: lane },
    { x: l + c, y: lane }, { x: l, y: lane + c * s2 }, { x: l, y: b.y - c * s2 }, { x: l + c, y: b.y }, b,
  ];
}

const f = (n: number) => String(Math.round(n * 100) / 100);

export function roundedPath(points: Point[], radius = 14): string {
  const p = points.filter((q, i) => i === 0 || q.x !== points[i - 1]!.x || q.y !== points[i - 1]!.y);
  if (p.length < 2) return "";
  let d = `M${f(p[0]!.x)} ${f(p[0]!.y)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [prev, here, next] = [p[i - 1]!, p[i]!, p[i + 1]!];
    const l1 = Math.hypot(here.x - prev.x, here.y - prev.y);
    const l2 = Math.hypot(next.x - here.x, next.y - here.y);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const from = { x: here.x + ((prev.x - here.x) / l1) * r, y: here.y + ((prev.y - here.y) / l1) * r };
    const to = { x: here.x + ((next.x - here.x) / l2) * r, y: here.y + ((next.y - here.y) / l2) * r };
    d += `L${f(from.x)} ${f(from.y)}Q${f(here.x)} ${f(here.y)} ${f(to.x)} ${f(to.y)}`;
  }
  const last = p[p.length - 1]!;
  return `${d}L${f(last.x)} ${f(last.y)}`;
}

export const trackPath = (a: Point, b: Point, port: Port = "out") => roundedPath(trackPoints(a, b, port));

export type Bounds = { x: number; y: number; width: number; height: number };
export function boundsOf(nodes: readonly Point[]): Bounds {
  if (!nodes.length) return { x: 0, y: 0, width: STATION.width, height: STATION.height };
  const x = Math.min(...nodes.map((n) => n.x));
  const y = Math.min(...nodes.map((n) => n.y));
  return {
    x, y,
    width: Math.max(...nodes.map((n) => n.x)) + STATION.width - x,
    height: Math.max(...nodes.map((n) => n.y)) + STATION.height - y,
  };
}

export const FIT = { padding: 40, max: 1.1, min: 0.25 } as const;
/** Same sum as the style sheet does for the first paint, so nothing moves when the editor loads. */
export function fitViewport(b: Bounds, width: number, height: number) {
  const zoom = Math.max(FIT.min, Math.min(FIT.max, (width - FIT.padding * 2) / b.width, (height - FIT.padding * 2) / b.height));
  return { zoom, x: (width - b.width * zoom) / 2 - b.x * zoom, y: (height - b.height * zoom) / 2 - b.y * zoom };
}
