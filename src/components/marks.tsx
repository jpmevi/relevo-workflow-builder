import type { ReactNode } from "react";
import type { NodeType } from "@/engine/types";

/** Outline of each kind of block, in a 60 × 60 box. The shape alone tells them apart. */
const shapes: Record<NodeType, string> = {
  // Starts: end of the line, flat on the left and round on the right.
  form: "M8 6H32A24 24 0 0 1 32 54H8Z",
  webhook: "M8 6H32A24 24 0 0 1 32 54H8Z",
  schedule: "M8 6H32A24 24 0 0 1 32 54H8Z",
  condition: "M27.2 4.2A4 4 0 0 1 32.8 4.2L55.8 27.2A4 4 0 0 1 55.8 32.8L32.8 55.8A4 4 0 0 1 27.2 55.8L4.2 32.8A4 4 0 0 1 4.2 27.2Z",
  transform: "M17 5H43L57 30L43 55H17L3 30Z",
  pdf: "M10 4H38L52 18V56H10Z",
  table: "M5 8H55V52H5Z",
  http: "M30 3A27 27 0 1 1 30 57A27 27 0 1 1 30 3Z",
  notify: "M10 5H50A6 6 0 0 1 56 11V41A6 6 0 0 1 50 47H31L20 58V47H10A6 6 0 0 1 4 41V11A6 6 0 0 1 10 5Z",
};

const icons: Record<NodeType, ReactNode> = {
  form: <path d="M18 20H34M18 30H40M18 40H29" />,
  webhook: <path d="M16 30H38M30 21L39 30L30 39" />,
  schedule: <><circle cx="29" cy="30" r="13" /><path d="M29 22V30L35 34" /></>,
  condition: <path d="M18 30H27L37 21M31 20H38V27M27 30L37 39M38 33V40H31" />,
  transform: <path d="M18 23H42M18 37H42M26 18V28M35 32V42" />,
  pdf: <path d="M38 5V18H51M19 30H42M19 38H42M19 46H32" />,
  table: <path d="M6 21H54M6 36H54M24 21V51" />,
  http: <path d="M17 24H41L34 17M43 36H19L26 43" />,
  notify: <path d="M17 19H43M17 28H43M17 37H31" />,
};

export function Marker({ type, className = "" }: { type: NodeType; className?: string }) {
  return (
    <svg className={`marker ${className}`} viewBox="0 0 60 60" aria-hidden="true" focusable="false">
      <path className="marker-shape" d={shapes[type]} />
      <g className="marker-icon">{icons[type]}</g>
    </svg>
  );
}

const glyphs = {
  check: <path d="M5 12.5L10 17.5L19 7.5" />,
  cross: <path d="M6.5 6.5L17.5 17.5M17.5 6.5L6.5 17.5" />,
  retry: <path d="M19 12A7 7 0 1 1 16.5 6.6M17 3V7.5H12.5" />,
  skip: <path d="M6 12H18" />,
  play: <path d="M8 5.5L18 12L8 18.5Z" />,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12L15 14" /></>,
  undo: <path d="M8 5L4 9L8 13M4 9H14A5 5 0 0 1 14 19H9" />,
  redo: <path d="M16 5L20 9L16 13M20 9H10A5 5 0 0 0 10 19H15" />,
  arrange: <path d="M4 7H10L14 17H20M14 7H20" />,
  plus: <path d="M12 5V19M5 12H19" />,
  minus: <path d="M5 12H19" />,
  fit: <path d="M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15" />,
  keys: <><path d="M3 6.5H21V17.5H3Z" /><path d="M7 10.5H7.01M11 10.5H11.01M15 10.5H15.01M8 14H16" /></>,
  download: <path d="M12 4V15M7 10.5L12 15.5L17 10.5M5 20H19" />,
  copy: <><path d="M9 9H20V20H9Z" /><path d="M15 9V4H4V15H9" /></>,
  trash: <path d="M5 7H19M9.5 7V4.5H14.5V7M7 7L8 20H16L17 7" />,
  chevron: <path d="M7 10L12 15L17 10" />,
  back: <path d="M14 6L8 12L14 18" />,
  alert: <path d="M12 4L21 20H3ZM12 10V14.5M12 17.2V17.3" />,
  phone: <><path d="M7 3H17V21H7Z" /><path d="M11 18H13" /></>,
  external: <path d="M10 5H5V19H19V14M14 5H19V10M19 5L11 13" />,
} as const;
export type GlyphName = keyof typeof glyphs;

export function Glyph({ name, size = 18 }: { name: GlyphName; size?: number }) {
  return <svg className={`glyph glyph-${name}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">{glyphs[name]}</svg>;
}

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 34 24" width="34" height="24" aria-hidden="true" focusable="false">
      <path d="M7 6H13L21 18H27" fill="none" stroke="var(--line)" strokeWidth="5" strokeLinejoin="round" />
      <circle cx="6" cy="6" r="4" fill="#fff" stroke="var(--ink)" strokeWidth="3" />
      <circle cx="28" cy="18" r="4" fill="#fff" stroke="var(--ink)" strokeWidth="3" />
    </svg>
  );
}
