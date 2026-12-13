// The maths behind the Board (no screen code, so it can be tested): the camera
// (zoom and pan), box selection, the guide lines things snap to, resizing,
// duplicating and stacking order.

import type { BoardCard } from "./types";

export interface Point {
  x: number;
  y: number;
}
export interface Box extends Point {
  w: number;
  h: number;
}
/** What you're looking at: screen = canvas × z + (x, y). */
export interface Camera extends Point {
  z: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export const toCanvas = (cam: Camera, p: Point): Point => ({ x: (p.x - cam.x) / cam.z, y: (p.y - cam.y) / cam.z });

/** Zoom while the spot under `at` (a screen point) stays put, like pinching in Figma. */
export function zoomAt(cam: Camera, at: Point, z: number): Camera {
  const next = clampZoom(z);
  const spot = toCanvas(cam, at);
  return { x: at.x - spot.x * next, y: at.y - spot.y * next, z: next };
}

export function union(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

/** A camera showing all the boxes in the middle of a view of this size (never bigger than `max`). */
export function fitCamera(boxes: Box[], view: { w: number; h: number }, max = 1): Camera {
  if (boxes.length === 0) return { x: 0, y: 0, z: 1 };
  const all = union(boxes);
  const z = clampZoom(Math.min(max, (view.w - 80) / Math.max(1, all.w), (view.h - 140) / Math.max(1, all.h)));
  return { x: view.w / 2 - (all.x + all.w / 2) * z, y: (view.h - 60) / 2 - (all.y + all.h / 2) * z, z };
}

/** The box between two corners, whichever way you dragged. */
export const boxFrom = (a: Point, b: Point): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

export const intersects = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const contains = (outer: Box, inner: Box) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
export const centreInside = (outer: Box, inner: Box) => contains(outer, { x: inner.x + inner.w / 2, y: inner.y + inner.h / 2, w: 0, h: 0 });

export interface Guide {
  /** "x": a vertical line at x = `at`; "y": a horizontal line at y = `at`. */
  axis: "x" | "y";
  at: number;
  from: number;
  to: number;
}

const lines = (b: Box, axis: "x" | "y") => (axis === "x" ? [b.x, b.x + b.w / 2, b.x + b.w] : [b.y, b.y + b.h / 2, b.y + b.h]);

/** The nearest of `others`' edges or middles to any of `mine`, if within `reach`. */
function nearest(mine: number[], others: Box[], axis: "x" | "y", reach: number): { shift: number; at: number } | undefined {
  let best: { shift: number; at: number } | undefined;
  for (const other of others) {
    for (const at of lines(other, axis)) {
      for (const m of mine) {
        const shift = at - m;
        if (Math.abs(shift) <= reach && (!best || Math.abs(shift) < Math.abs(best.shift))) best = { shift, at };
      }
    }
  }
  return best;
}

/** The guide line through `at`, long enough to reach everything that sits on it. */
function guide(axis: "x" | "y", at: number, me: Box, others: Box[]): Guide {
  const on = others.filter((o) => lines(o, axis).some((v) => Math.abs(v - at) < 0.5));
  const all = union([me, ...on]);
  return { axis, at, from: axis === "x" ? all.y : all.x, to: axis === "x" ? all.y + all.h : all.x + all.w };
}

/** While moving: how far to nudge `box` so it lines up with something, and the lines to draw. */
export function snapMove(box: Box, others: Box[], reach: number): { dx: number; dy: number; guides: Guide[] } {
  const sx = nearest(lines(box, "x"), others, "x", reach);
  const sy = nearest(lines(box, "y"), others, "y", reach);
  const dx = sx?.shift ?? 0;
  const dy = sy?.shift ?? 0;
  const moved = { ...box, x: box.x + dx, y: box.y + dy };
  const guides: Guide[] = [];
  if (sx) guides.push(guide("x", sx.at, moved, others));
  if (sy) guides.push(guide("y", sy.at, moved, others));
  return { dx, dy, guides };
}

/** Which side or corner is being dragged: n, s, e, w, ne, nw, se, sw. */
export type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/**
 * Resize `start` by dragging `handle` (dx, dy) in canvas units. The opposite side stays put.
 * `ratio` keeps the shape's proportions.
 */
export function resizeBox(start: Box, handle: Handle, dx: number, dy: number, opts: { minW?: number; minH?: number; ratio?: boolean } = {}): Box {
  const { minW = 20, minH = 20, ratio = false } = opts;
  const west = handle.includes("w");
  const north = handle.includes("n");
  const sideways = west || handle.includes("e");
  const upright = north || handle.includes("s");
  let w = sideways ? Math.max(minW, start.w + (west ? -dx : dx)) : start.w;
  let h = upright ? Math.max(minH, start.h + (north ? -dy : dy)) : start.h;
  if (ratio && start.w > 0 && start.h > 0) {
    const scale = sideways && upright ? Math.max(w / start.w, h / start.h) : sideways ? w / start.w : h / start.h;
    w = Math.max(minW, start.w * scale);
    h = Math.max(minH, start.h * scale);
  }
  return { x: west ? start.x + start.w - w : start.x, y: north ? start.y + start.h - h : start.y, w, h };
}

/** While resizing: pull the dragged edges onto nearby lines. */
export function snapResize(box: Box, handle: Handle, others: Box[], reach: number): { box: Box; guides: Guide[] } {
  let { x, y, w, h } = box;
  const sx = handle.includes("w") ? nearest([x], others, "x", reach) : handle.includes("e") ? nearest([x + w], others, "x", reach) : undefined;
  const sy = handle.includes("n") ? nearest([y], others, "y", reach) : handle.includes("s") ? nearest([y + h], others, "y", reach) : undefined;
  if (sx) {
    if (handle.includes("w")) [x, w] = [x + sx.shift, w - sx.shift];
    else w += sx.shift;
  }
  if (sy) {
    if (handle.includes("n")) [y, h] = [y + sy.shift, h - sy.shift];
    else h += sy.shift;
  }
  const next = { x, y, w, h };
  const guides: Guide[] = [];
  if (sx) guides.push(guide("x", sx.at, next, others));
  if (sy) guides.push(guide("y", sy.at, next, others));
  return { box: next, guides };
}

/**
 * Copies of the chosen cards, moved by `by`. Files and pages are left out (there is only ever
 * one of each); arrows come along when both their ends are copied.
 */
export function copyCards(cards: BoardCard[], ids: Set<string>, by: Point, makeId: () => string): BoardCard[] {
  const renamed = new Map<string, string>();
  const out: BoardCard[] = [];
  for (const c of cards) {
    if (!ids.has(c.id) || c.type === "file" || c.type === "page" || c.type === "arrow") continue;
    const id = makeId();
    renamed.set(c.id, id);
    const { source: _own, ...rest } = c; // a copy gets a file of its own
    out.push({ ...rest, id, x: Math.round(c.x + by.x), y: Math.round(c.y + by.y) });
  }
  for (const c of cards) {
    if (c.type !== "arrow") continue;
    const from = renamed.get(c.from ?? "");
    const to = renamed.get(c.to ?? "");
    if (from && to) out.push({ ...c, id: makeId(), from, to });
  }
  return out;
}

/** Bring the chosen cards to the front (drawn last) or send them to the back, keeping their order. */
export function restack(cards: BoardCard[], ids: Set<string>, to: "front" | "back"): BoardCard[] {
  const chosen = cards.filter((c) => ids.has(c.id));
  const rest = cards.filter((c) => !ids.has(c.id));
  return to === "front" ? [...rest, ...chosen] : [...chosen, ...rest];
}
