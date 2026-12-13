// A project's artboard, worked like Figma: an endless canvas you pan and zoom; click,
// shift-click or drag a box to select; move, resize (with snapping guides), duplicate,
// copy, undo; draw shapes, sticky notes, sections and arrows. The project's pages and
// other files are small desktop-style icons (double-click to open). The sidebar lists
// the same things (see ProjectView). Files dropped on the artboard are moved into the
// project's folder; the layout is saved in the project file (its `board:` list).
// The maths lives in core/canvas.ts.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { BoardCard, Item } from "../core/types";
import type { LifeIndex } from "../core/index";
import { dirName, extName, join } from "../core/paths";
import { ALL_PARTS, DOCS_KEY, MAIN_KEY, OVERVIEW_KEY, VENTURE_PART_KEYS, hasLeanCanvas, hasOverview } from "../core/projects";
import { inTauri } from "../core/storage";
import { newId } from "../core/ids";
import {
  HANDLES,
  boxFrom,
  centreInside,
  contains,
  copyCards,
  fitCamera,
  intersects,
  resizeBox,
  restack,
  snapMove,
  snapResize,
  toCanvas,
  union,
  zoomAt,
  type Box,
  type Camera,
  type Guide,
  type Handle,
  type Point,
} from "../core/canvas";
import { useStore, type Route } from "./hooks";
import { Modal } from "./Modal";
import { renderMarkdown } from "./markdown";

const IMAGE = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp"];
const VIDEO = [".mp4", ".mov", ".m4v", ".webm"];
const SAVE_DELAY = 700;

type Kind = "image" | "video" | "markdown" | "other";
function fileKind(name: string): Kind {
  const ext = extName(name).toLowerCase();
  if (IMAGE.includes(ext)) return "image";
  if (VIDEO.includes(ext)) return "video";
  if ([".md", ".markdown", ".txt"].includes(ext)) return "markdown";
  return "other";
}

/** Rough height of a card before it's on screen (pictures are tall, pages are short). */
function guessHeight(c: BoardCard): number {
  if (c.type === "page") return 100;
  if (c.type === "text") return 40;
  if (c.type === "section" || c.type === "shape" || c.type === "sticky") return c.h ?? 200;
  if (c.type === "embed") return 120;
  const k = fileKind(c.file ?? "");
  return k === "image" || k === "video" ? Math.round((c.w ?? 260) * 0.75) + 30 : 100;
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w + 16 && b.x < a.x + a.w + 16 && a.y < b.y + b.h + 16 && b.y < a.y + a.h + 16;

/** The first free spot (scanning right, then down) where a w×h card fits without covering another. */
function freeSpot(taken: Box[], w: number, h: number, start: { x: number; y: number }, maxX = 1300) {
  for (let y = start.y; y < start.y + 6000; y += 40) {
    for (let x = start.x; x < Math.max(start.x + w, maxX); x += 40) {
      const box = { x, y, w, h };
      if (!taken.some((t) => overlaps(box, t))) return { x, y };
    }
  }
  return start;
}

/** What a pasted web address is: a Claude artifact, a Claude chat, or any other link. */
export function embedKind(url: string): "artifact" | "chat" | "link" {
  try {
    const u = new URL(url);
    if (/(^|\.)claude\.ai$/.test(u.hostname)) return /\/artifacts?\//.test(u.pathname) ? "artifact" : "chat";
  } catch {
    /* not an address */
  }
  return "link";
}
const EMBED_ICON = {
  artifact: "M12 3v5 M12 16v5 M3 12h5 M16 12h5 M6 6l3 3 M15 15l3 3 M18 6l-3 3 M9 15l-3 3",
  chat: "M4 5h16v11H9l-5 4V5z",
  link: "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1 M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1",
} as const;
const EMBED_LABEL = { artifact: "Claude artifact", chat: "Claude chat", link: "Link" } as const;

/** The point on the edge of a box that faces another point (where an arrow starts or ends). */
function edgePoint(b: Box, toward: { x: number; y: number }) {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const t = Math.min(dx !== 0 ? b.w / 2 / Math.abs(dx) : Infinity, dy !== 0 ? b.h / 2 / Math.abs(dy) : Infinity);
  return { x: cx + dx * t, y: cy + dy * t };
}

const COLORS = ["yellow", "pink", "blue", "green", "violet", "gray"];

type Tool = "select" | "hand" | "text" | "sticky" | "rect" | "ellipse" | "section" | "arrow";
/** The tools you click or drag on the canvas to make something. */
const MAKERS: Tool[] = ["text", "sticky", "rect", "ellipse", "section"];
const TOOLS: { id: Tool; label: string; keys: string; d: string }[] = [
  { id: "select", label: "Select", keys: "V", d: "M5 3l14 8-6 2-2 6z" },
  { id: "hand", label: "Hand", keys: "H, or hold Space", d: "M8 12V6a1.5 1.5 0 013 0v5 M11 11V4.5a1.5 1.5 0 013 0V11 M14 11V6a1.5 1.5 0 013 0v7a6 6 0 01-6 6 5 5 0 01-4-2l-3-4a1.5 1.5 0 012.3-1.8L8 14" },
  { id: "text", label: "Text", keys: "T", d: "M5 6h14 M12 6v13 M9 19h6" },
  { id: "sticky", label: "Sticky note", keys: "S", d: "M5 5h14v9l-5 5H5z M19 14h-5v5" },
  { id: "rect", label: "Rectangle", keys: "R", d: "M4 6h16v12H4z" },
  { id: "ellipse", label: "Circle", keys: "O", d: "M12 4a8 8 0 100 16 8 8 0 000-16z" },
  { id: "section", label: "Section", keys: "Shift S", d: "M4 6h5 M4 6v12h16V6h-7 M4 6h16" },
  { id: "arrow", label: "Arrow", keys: "L", d: "M5 19L19 5 M10 5h9v9" },
];

/** Cards you copied, kept while LifeOS is open (so you can paste into another project). */
let clipboard: BoardCard[] = [];

function loadCamera(key: string): Camera {
  try {
    const c = JSON.parse(localStorage.getItem(key) ?? "");
    if ([c.x, c.y, c.z].every(Number.isFinite)) return c;
  } catch {
    /* nothing remembered */
  }
  return { x: 0, y: 0, z: 1 };
}

export interface PageInfo {
  key: string;
  title: string;
  open: Route;
}

/** The project's pages, in order: Main (its details file, main.md), its sections, then Documentation. */
export function projectPages(index: LifeIndex, project: Item): PageInfo[] {
  const parts = index.partsOf(project);
  const pages: PageInfo[] = [];
  if (parts.main) pages.push({ key: MAIN_KEY, title: "Main", open: { view: "item", id: parts.main.id } });
  // Only a project that has no main.md yet (it is made the first time the project opens) shows its own text as the Overview.
  else if (hasOverview(project.body)) pages.push({ key: OVERVIEW_KEY, title: "Overview", open: { view: "item", id: project.id, page: "details" } });
  for (const s of parts.sections) pages.push({ key: s.id, title: s.title, open: { view: "item", id: s.id } });
  if (parts.docs) pages.push({ key: parts.docs.id, title: "Documentation", open: { view: "item", id: parts.docs.id } });
  return pages;
}

/** Which card a sidebar entry or an icon stands for. */
export const cardKey = (c: BoardCard) => (c.type === "page" ? `p:${c.page}` : c.type === "file" ? `f:${c.file}` : `t:${c.id}`);

export function Board({ project, go }: { project: Item; go: (r: Route) => void }) {
  const store = useStore();
  const parts = store.index.partsOf(project);
  const dir = dirName(project.path);

  const pages = projectPages(store.index, project);
  const fresh = () => store.index.items.get(project.id) ?? project;

  // Saved cards, plus a card for any page or file that isn't on the Board yet.
  function withMissing(saved: BoardCard[]): BoardCard[] {
    const now = fresh();
    const out = saved.filter((c) => {
      if (c.type === "page") return pages.some((p) => p.key === c.page);
      if (c.type === "file") return now.files.includes(c.file ?? "");
      return true;
    });
    const onBoard = new Set(out.map((c) => (c.type === "page" ? `p:${c.page}` : c.type === "file" ? `f:${c.file}` : "")));
    const taken: Box[] = out.filter((c) => c.type !== "section" && c.type !== "arrow").map((c) => ({ x: c.x, y: c.y, w: c.w ?? 240, h: guessHeight(c) }));
    const place = (card: BoardCard) => {
      const at = freeSpot(taken, card.w ?? 240, guessHeight(card), { x: 24, y: 24 }, 600);
      const placed = { ...card, ...at };
      taken.push({ x: placed.x, y: placed.y, w: placed.w ?? 240, h: guessHeight(placed) });
      out.push(placed);
    };
    for (const p of pages) {
      if (!onBoard.has(`p:${p.key}`)) place({ id: `auto-p-${p.key}`, type: "page", page: p.key, x: 0, y: 0, w: 96 });
    }
    for (const f of now.files) {
      if (!onBoard.has(`f:${f}`)) {
        const media = fileKind(f) === "image" || fileKind(f) === "video";
        place({ id: `auto-f-${f}`, type: "file", file: f, x: 0, y: 0, w: media ? 260 : 96 });
      }
    }
    return out;
  }

  const savedKey = JSON.stringify(project.board ?? []) + project.files.join("|") + pages.map((p) => p.key).join("|");
  const [cards, setCards] = useState<BoardCard[]>(() => withMissing(project.board ?? []));
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  /** Change the cards on screen (and keep the ref in step, for the next event). */
  const put = (next: BoardCard[]) => {
    cardsRef.current = next;
    setCards(next);
  };
  const busy = useRef(false); // dragging or typing: don't replace local cards with the saved ones
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const boardEl = useRef<HTMLDivElement>(null);
  const past = useRef<BoardCard[][]>([]);
  const future = useRef<BoardCard[][]>([]);

  const camKey = `lifeos.board.${project.id}`;
  const [cam, setCam] = useState<Camera>(() => loadCamera(camKey));
  const camRef = useRef(cam);
  camRef.current = cam;
  const moveCamera = (next: Camera) => {
    camRef.current = next;
    setCam(next);
  };
  useEffect(() => localStorage.setItem(camKey, JSON.stringify(cam)), [camKey, cam]);

  const [tool, setTool] = useState<Tool>("select");
  const [space, setSpace] = useState(false); // holding Space = Hand
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const selRef = useRef(sel);
  selRef.current = sel;
  const select = (ids: Iterable<string>) => {
    const next = new Set(ids);
    selRef.current = next;
    setSel(next);
  };
  const [editing, setEditing] = useState(""); // the card whose words you're typing
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [drawing, setDrawing] = useState<{ box: Box; tool: Tool } | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [menu, setMenu] = useState<Point | null>(null);
  const [arrowFrom, setArrowFrom] = useState("");
  const [sizes, setSizes] = useState<Record<string, { w: number; h: number }>>({});
  const [adding, setAdding] = useState("");
  const [status, setStatus] = useState("");
  const [reading, setReading] = useState(""); // a Markdown file open in the reader
  const [linking, setLinking] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [naming, setNaming] = useState(false);
  const [newName, setNewName] = useState("");
  const lastClick = useRef({ id: "", at: 0 });

  /** Where a card is on the canvas, using its size on screen when we have it. */
  function boxOf(c: BoardCard): Box {
    const size = sizes[c.id];
    return { x: c.x, y: c.y, w: size?.w ?? c.w ?? 240, h: size?.h ?? guessHeight(c) };
  }
  const solid = (list = cardsRef.current) => list.filter((c) => c.type !== "arrow");

  // Measure the cards, for arrows, selecting and snapping.
  useLayoutEffect(() => {
    const el = boardEl.current;
    if (!el) return;
    const next: Record<string, { w: number; h: number }> = {};
    el.querySelectorAll<HTMLElement>("[data-card]").forEach((n) => {
      next[n.dataset.card!] = { w: n.offsetWidth, h: n.offsetHeight };
    });
    setSizes((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  });

  useEffect(() => {
    if (!busy.current) put(withMissing(project.board ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);

  // ---------- saving and undo ----------
  async function save(next: BoardCard[]) {
    clearTimeout(timer.current);
    busy.current = false;
    setStatus("Saving…");
    try {
      await store.saveBoard(project, next);
      setStatus("Saved");
    } catch (e) {
      setStatus(`Couldn't save: ${e}`);
    }
  }
  function saveSoon(next: BoardCard[]) {
    busy.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      save(cardsRef.current);
    }, SAVE_DELAY);
    put(next);
  }
  // Save anything pending when leaving the Board.
  useEffect(
    () => () => {
      if (busy.current) {
        clearTimeout(timer.current);
        store.saveBoard(project, cardsRef.current);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  function remember(before: BoardCard[]) {
    past.current = [...past.current.slice(-99), before];
    future.current = [];
  }
  /** One change you can undo. */
  function commit(next: BoardCard[]) {
    remember(cardsRef.current);
    put(next);
    return save(next);
  }
  function undo(redo = false) {
    const from = redo ? future : past;
    const to = redo ? past : future;
    const snapshot = from.current.pop();
    if (!snapshot) return setStatus(redo ? "Nothing to redo" : "Nothing to undo");
    to.current.push(cardsRef.current);
    const next = withMissing(snapshot);
    put(next);
    select([...selRef.current].filter((id) => next.some((c) => c.id === id)));
    save(next);
  }

  // ---------- the view ----------
  const viewSize = () => ({ w: boardEl.current?.clientWidth ?? 1000, h: boardEl.current?.clientHeight ?? 700 });
  /** A mouse position, measured from the Board's top left corner. */
  const local = (e: { clientX: number; clientY: number }): Point => {
    const r = boardEl.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const at = (e: { clientX: number; clientY: number }) => toCanvas(camRef.current, local(e));
  const middle = () => ({ x: viewSize().w / 2, y: viewSize().h / 2 });
  const zoomTo = (z: number) => moveCamera(zoomAt(camRef.current, middle(), z));
  const fit = (only?: Set<string>) => {
    const list = solid().filter((c) => !only?.size || only.has(c.id));
    moveCamera(fitCamera(list.map(boxOf), viewSize(), only?.size ? 2 : 1));
  };

  // Two fingers move around; pinching (or Ctrl/Cmd + scroll) zooms toward the pointer.
  useEffect(() => {
    const el = boardEl.current;
    if (!el) return;
    let pinch = 0; // the zoom when a Safari-style pinch began
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const c = camRef.current;
      if (e.ctrlKey || e.metaKey) {
        if (!pinch) moveCamera(zoomAt(c, local(e), c.z * Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01)));
      } else {
        const sideways = e.shiftKey && !e.deltaX;
        moveCamera({ ...c, x: c.x - (sideways ? e.deltaY : e.deltaX), y: c.y - (sideways ? 0 : e.deltaY) });
      }
    };
    // The Mac app's web view reports a trackpad pinch as these "gesture" events.
    type Gesture = Event & { scale: number; clientX: number; clientY: number };
    const onStart = (e: Event) => {
      e.preventDefault();
      pinch = camRef.current.z;
    };
    const onChange = (e: Event) => {
      e.preventDefault();
      const g = e as Gesture;
      if (pinch) moveCamera(zoomAt(camRef.current, local(g), pinch * g.scale));
    };
    const onEnd = (e: Event) => {
      e.preventDefault();
      pinch = 0;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onStart);
    el.addEventListener("gesturechange", onChange);
    el.addEventListener("gestureend", onEnd);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onStart);
      el.removeEventListener("gesturechange", onChange);
      el.removeEventListener("gestureend", onEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The sidebar can select something on the artboard (like picking a layer in Figma).
  const pickRef = useRef((_key: string) => {});
  pickRef.current = (key: string) => {
    const card = cardsRef.current.find((c) => cardKey(c) === key);
    if (!card) return;
    select([card.id]);
    const b = boxOf(card);
    const z = camRef.current.z;
    moveCamera({ z, x: viewSize().w / 2 - (b.x + b.w / 2) * z, y: viewSize().h / 2 - (b.y + b.h / 2) * z });
  };
  useEffect(() => {
    const onPick = (e: Event) => pickRef.current(String((e as CustomEvent).detail ?? ""));
    window.addEventListener("board-select", onPick);
    return () => window.removeEventListener("board-select", onPick);
  }, []);

  /** Follow the mouse until the button is let go. */
  function track(onMove: (e: PointerEvent) => void, onUp: (e: PointerEvent) => void) {
    const up = (e: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      onUp(e);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  function startPan(e: React.PointerEvent) {
    const c = camRef.current;
    const sx = e.clientX;
    const sy = e.clientY;
    track(
      (ev) => moveCamera({ ...c, x: c.x + ev.clientX - sx, y: c.y + ev.clientY - sy }),
      () => {},
    );
  }

  // ---------- drawing new things ----------
  function startMake(e: React.PointerEvent, what: Tool) {
    const from = at(e);
    let box: Box = { ...from, w: 0, h: 0 };
    track(
      (ev) => {
        let to = at(ev);
        if (ev.shiftKey) {
          const side = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
          to = { x: from.x + Math.sign(to.x - from.x) * side, y: from.y + Math.sign(to.y - from.y) * side };
        }
        box = boxFrom(from, to);
        if (what !== "text") setDrawing({ box, tool: what });
      },
      () => {
        setDrawing(null);
        create(what, box.w > 6 || box.h > 6 ? box : { ...from, w: 0, h: 0 });
      },
    );
  }

  function create(what: Tool, box: Box) {
    const sized = box.w > 0 || box.h > 0;
    const base = { id: newId(), x: Math.round(box.x), y: Math.round(box.y) };
    const size = (w: number, h: number, minW = 40, minH = 30) => ({ w: sized ? Math.max(minW, Math.round(box.w)) : w, h: sized ? Math.max(minH, Math.round(box.h)) : h });
    const card: BoardCard =
      what === "text"
        ? { ...base, type: "text", text: "", w: 240 }
        : what === "sticky"
          ? { ...base, type: "sticky", text: "", color: "yellow", ...size(200, 200, 100, 80) }
          : what === "section"
            ? { ...base, type: "section", text: "Section", ...size(420, 260, 160, 100) }
            : { ...base, type: "shape", shape: what === "ellipse" ? "ellipse" : "rect", text: "", color: "violet", ...size(what === "ellipse" ? 140 : 180, what === "ellipse" ? 140 : 120) };
    commit([...cardsRef.current, card]);
    select([card.id]);
    setTool("select");
    if (card.type === "text" || card.type === "sticky") setEditing(card.id);
  }

  // ---------- selecting and moving ----------
  function startMarquee(e: React.PointerEvent) {
    const from = at(e);
    const keep = e.shiftKey ? [...selRef.current] : [];
    select(keep);
    track(
      (ev) => {
        const box = boxFrom(from, at(ev));
        setMarquee(box);
        const hits = solid().filter((c) => (c.type === "section" ? contains(box, boxOf(c)) : intersects(box, boxOf(c))));
        select([...keep, ...hits.map((c) => c.id)]);
      },
      () => setMarquee(null),
    );
  }

  function startMove(e: React.PointerEvent, pressed: BoardCard, onClick: () => void) {
    const before = cardsRef.current;
    const moving = new Set(selRef.current);
    // Moving a section carries the cards that sit inside it.
    for (const s of before.filter((c) => c.type === "section" && moving.has(c.id))) {
      for (const c of solid(before)) if (c.type !== "section" && centreInside(boxOf(s), boxOf(c))) moving.add(c.id);
    }
    const list = solid(before).filter((c) => moving.has(c.id));
    if (!list.some((c) => c.id === pressed.id)) return;
    const start = union(list.map(boxOf));
    const others = solid(before).filter((c) => !moving.has(c.id)).map(boxOf);
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    track(
      (ev) => {
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 4) return;
        moved = true;
        busy.current = true;
        const z = camRef.current.z;
        let dx = (ev.clientX - sx) / z;
        let dy = (ev.clientY - sy) / z;
        if (ev.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0); // straight line
        // Cmd held = no snapping.
        const snap = ev.metaKey || ev.ctrlKey ? { dx: 0, dy: 0, guides: [] } : snapMove({ ...start, x: start.x + dx, y: start.y + dy }, others, 6 / z);
        setGuides(snap.guides);
        put(before.map((c) => (moving.has(c.id) && c.type !== "arrow" ? { ...c, x: Math.round(c.x + dx + snap.dx), y: Math.round(c.y + dy + snap.dy) } : c)));
      },
      () => {
        setGuides([]);
        if (moved) {
          remember(before);
          save(cardsRef.current);
        } else onClick();
      },
    );
  }

  function startResize(e: React.PointerEvent, card: BoardCard, handle: Handle) {
    e.preventDefault();
    e.stopPropagation();
    const before = cardsRef.current;
    const start = boxOf(card);
    const others = solid(before).filter((c) => c.id !== card.id).map(boxOf);
    const media = card.type === "file";
    const free = card.type === "shape" || card.type === "sticky" || card.type === "section"; // height is yours to set
    const [minW, minH] = card.type === "section" ? [160, 100] : free ? [40, 30] : [80, 20];
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    track(
      (ev) => {
        moved = true;
        busy.current = true;
        const z = camRef.current.z;
        const ratio = media || ev.shiftKey;
        let box = resizeBox(start, handle, (ev.clientX - sx) / z, (ev.clientY - sy) / z, { minW, minH, ratio });
        let lines: Guide[] = [];
        if (!ratio && !ev.metaKey && !ev.ctrlKey) ({ box, guides: lines } = snapResize(box, handle, others, 6 / z));
        setGuides(lines);
        const w = Math.round(Math.min(3000, Math.max(minW, box.w)));
        const next: BoardCard = { ...card, w, x: Math.round(box.x) };
        if (free) Object.assign(next, { y: Math.round(box.y), h: Math.round(Math.min(3000, Math.max(minH, box.h))) });
        // A picture's height follows its width, so dragging a top corner moves its top.
        else if (media && handle.includes("n")) next.y = Math.round(start.y + start.h - start.h * (w / start.w));
        put(before.map((c) => (c.id === card.id ? next : c)));
      },
      () => {
        setGuides([]);
        if (moved) {
          remember(before);
          save(cardsRef.current);
        } else busy.current = false;
      },
    );
  }

  // ---------- opening, editing ----------
  function openCard(c: BoardCard) {
    if (c.type === "text" || c.type === "sticky" || c.type === "shape" || c.type === "section") return beginEdit(c.id);
    if (c.type === "embed") return void (c.url && store.storage.openUrl(c.url));
    if (c.type === "page") {
      const page = pages.find((p) => p.key === c.page);
      if (page) go(page.open);
      return;
    }
    if (fileKind(c.file ?? "") === "markdown") setReading(c.file ?? "");
    else store.storage.open(join(dir, c.file ?? ""));
  }
  const editedFrom = useRef<BoardCard[]>([]);
  function beginEdit(id: string) {
    editedFrom.current = cardsRef.current;
    select([id]);
    setEditing(id);
  }
  function endEdit() {
    const id = editing;
    setEditing("");
    const card = cardsRef.current.find((c) => c.id === id);
    if (!card) return;
    // Like Figma: a text box left empty goes away.
    if (card.type === "text" && !card.text?.trim()) {
      const next = cardsRef.current.filter((c) => c.id !== id);
      put(next);
      select([]);
      save(next);
      return;
    }
    const before = editedFrom.current;
    if (before.length && before.find((c) => c.id === id)?.text !== card.text) remember(before);
    editedFrom.current = [];
    if (busy.current) save(cardsRef.current);
  }
  // A new text or sticky starts in editing without a double-click, so remember where it began.
  useEffect(() => {
    if (editing && !editedFrom.current.length) editedFrom.current = cardsRef.current;
  }, [editing]);
  const type = (id: string, text: string) => saveSoon(cardsRef.current.map((c) => (c.id === id ? { ...c, text } : c)));

  // ---------- pressing the mouse ----------
  /** Before anything under the pointer hears about it: panning and drawing win. */
  function pressCapture(e: React.PointerEvent) {
    const t = e.target as HTMLElement;
    if (menu && !t.closest(".board-menu")) setMenu(null);
    if (t.closest(".board-menu")) return;
    const typing = document.activeElement as HTMLElement | null;
    if (typing && typing !== t && (typing.tagName === "TEXTAREA" || typing.tagName === "INPUT" || typing.tagName === "SELECT")) typing.blur();
    if (e.button === 1 || (e.button === 0 && (tool === "hand" || space))) {
      e.preventDefault();
      e.stopPropagation();
      startPan(e);
    } else if (e.button === 0 && MAKERS.includes(tool)) {
      e.preventDefault();
      e.stopPropagation();
      startMake(e, tool);
    }
  }
  function pressEmpty(e: React.PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    setArrowFrom("");
    startMarquee(e);
  }
  function pressCard(e: React.PointerEvent, c: BoardCard) {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (editing === c.id) return;
    e.preventDefault();
    if (tool === "arrow") return pickForArrow(c);
    const was = selRef.current.has(c.id);
    const adding = e.shiftKey || e.metaKey;
    if (adding && was) return select([...selRef.current].filter((id) => id !== c.id));
    if (!was) select(adding ? [...selRef.current, c.id] : [c.id]);
    startMove(e, c, () => {
      const now = Date.now();
      const again = lastClick.current.id === c.id && now - lastClick.current.at < 450;
      lastClick.current = again ? { id: "", at: 0 } : { id: c.id, at: now };
      if (!adding) select([c.id]);
      if (again) openCard(c);
    });
  }
  function rightClick(e: React.MouseEvent) {
    const t = e.target as HTMLElement;
    if (t.tagName === "TEXTAREA" && !(t as HTMLTextAreaElement).readOnly) return; // the normal text menu
    e.preventDefault();
    const id = t.closest<HTMLElement>("[data-card]")?.dataset.card;
    if (id && !selRef.current.has(id)) select([id]);
    else if (!id && !t.closest(".board-selection")) select([]);
    setMenu(local(e));
  }

  // ---------- duplicate, copy, stack, delete ----------
  function duplicate() {
    const copies = copyCards(cardsRef.current, selRef.current, { x: 24, y: 24 }, newId);
    if (!copies.length) return setStatus("Files and pages can't be duplicated: there's only ever one of each");
    commit([...cardsRef.current, ...copies]);
    select(copies.map((c) => c.id));
  }
  function copy() {
    const ids = selRef.current;
    const out = copyCards(cardsRef.current, ids, { x: 0, y: 0 }, newId);
    if (!out.length) return setStatus(ids.size ? "Files and pages can't be copied: there's only ever one of each" : "");
    clipboard = out;
    setStatus(`Copied ${out.filter((c) => c.type !== "arrow").length}`);
  }
  function paste() {
    const real = clipboard.filter((c) => c.type !== "arrow");
    if (!real.length) return;
    const all = union(real.map((c) => ({ x: c.x, y: c.y, w: c.w ?? 240, h: guessHeight(c) })));
    const seen = boxFrom(toCanvas(camRef.current, { x: 0, y: 0 }), toCanvas(camRef.current, { x: viewSize().w, y: viewSize().h }));
    const centre = toCanvas(camRef.current, middle());
    // Next to the original if you can see it, otherwise in the middle of what you're looking at.
    const by = intersects(seen, all) ? { x: 24, y: 24 } : { x: centre.x - all.x - all.w / 2, y: centre.y - all.y - all.h / 2 };
    const copies = copyCards(clipboard, new Set(clipboard.map((c) => c.id)), by, newId);
    commit([...cardsRef.current, ...copies]);
    select(copies.map((c) => c.id));
    clipboard = copies;
  }
  const stack = (to: "front" | "back") => selRef.current.size && commit(restack(cardsRef.current, selRef.current, to));

  async function deleteSelected() {
    const ids = selRef.current;
    const chosen = cardsRef.current.filter((c) => ids.has(c.id));
    const files = chosen.filter((c) => c.type === "file");
    if (files.length) {
      const what = files.length === 1 ? `"${files[0].file}"` : `${files.length} files`;
      if (!window.confirm(`Move ${what} to the LifeOS trash? (You can get files back from the hidden .trash folder; Undo doesn't bring them back.)`)) return;
    }
    // A project's pages always stay on the Board.
    const gone = new Set(chosen.filter((c) => c.type !== "file" && c.type !== "page").map((c) => c.id));
    select([]);
    if (gone.size) await commit(cardsRef.current.filter((c) => !gone.has(c.id) && !(c.type === "arrow" && (gone.has(c.from ?? "") || gone.has(c.to ?? "")))));
    else if (files.length && busy.current) await save(cardsRef.current);
    for (const f of files) await store.removeBoardCard(fresh(), f);
    if (!files.length && !gone.size && chosen.length) setStatus("A project's pages stay on the Board");
  }

  const recolor = (color: string) => commit(cardsRef.current.map((c) => (selRef.current.has(c.id) && (c.type === "shape" || c.type === "sticky" || c.type === "section") ? { ...c, color } : c)));

  function nudge(dx: number, dy: number) {
    commit(cardsRef.current.map((c) => (selRef.current.has(c.id) && c.type !== "arrow" ? { ...c, x: c.x + dx, y: c.y + dy } : c)));
  }

  function chooseTool(t: Tool) {
    setTool(t);
    setArrowFrom("");
    setStatus(t === "arrow" ? "Click a card, then the card the arrow points to (Esc to stop)" : "");
  }

  // ---------- keyboard ----------
  const keyRef = useRef((_e: KeyboardEvent) => {});
  keyRef.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (naming || linking || reading) return;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") && !(t as HTMLTextAreaElement).readOnly) return;
    if (document.querySelector(".modal-backdrop")) return; // search or another window is open
    const cmd = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    const done = () => e.preventDefault();
    if (e.code === "Space" && !cmd) {
      done();
      setSpace(true);
    } else if (cmd) {
      if (k === "z") (done(), undo(e.shiftKey));
      else if (k === "a") (done(), select(solid().map((c) => c.id)));
      else if (k === "d") (done(), duplicate());
      else if (k === "c") (done(), copy());
      else if (k === "x") (done(), copy(), selRef.current.size && !cardsRef.current.some((c) => selRef.current.has(c.id) && c.type === "file") && deleteSelected());
      else if (k === "v") (done(), paste());
      else if (k === "0") (done(), zoomTo(1));
      else if (k === "=" || k === "+") (done(), zoomTo(camRef.current.z * 1.25));
      else if (k === "-") (done(), zoomTo(camRef.current.z / 1.25));
    } else if (e.altKey) return;
    else if (e.shiftKey && e.code === "Digit1") (done(), fit());
    else if (e.shiftKey && e.code === "Digit2") (done(), fit(selRef.current));
    else if (e.shiftKey && k === "s") chooseTool("section");
    else if (e.key === "Escape") {
      chooseTool("select");
      setMenu(null);
      select([]);
    } else if ((e.key === "Delete" || e.key === "Backspace") && selRef.current.size) (done(), deleteSelected());
    else if (e.key === "Enter" && selRef.current.size === 1) {
      const c = cardsRef.current.find((x) => selRef.current.has(x.id));
      if (c && c.type !== "arrow") (done(), openCard(c));
    } else if (e.key.startsWith("Arrow") && selRef.current.size) {
      done();
      const step = e.shiftKey ? 10 : 1;
      nudge(k === "arrowleft" ? -step : k === "arrowright" ? step : 0, k === "arrowup" ? -step : k === "arrowdown" ? step : 0);
    } else if (e.key === "]") stack("front");
    else if (e.key === "[") stack("back");
    else {
      const found = ({ v: "select", h: "hand", t: "text", s: "sticky", r: "rect", o: "ellipse", l: "arrow" } as Record<string, Tool>)[k];
      if (found) chooseTool(found);
    }
  };
  useEffect(() => {
    const down = (e: KeyboardEvent) => keyRef.current(e);
    const up = (e: KeyboardEvent) => e.code === "Space" && setSpace(false);
    const away = () => setSpace(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", away);
    };
  }, []);

  /** Where every card is on the canvas right now (measured, so tall pictures count). */
  function takenBoxes(): Box[] {
    return solid().filter((c) => c.type !== "section").map(boxOf);
  }

  /** A free spot in the part of the Board you can see. */
  function visibleSpot(w = 240, h = 140) {
    const c = camRef.current;
    const corner = toCanvas(c, { x: 24, y: 24 });
    const start = { x: Math.round(corner.x), y: Math.round(corner.y) };
    return freeSpot(takenBoxes(), w, h, start, start.x + Math.max(600, viewSize().w / c.z - w - 24));
  }

  async function addMarkdown() {
    const title = newName.trim();
    if (!title) return;
    setNaming(false);
    setNewName("");
    if (busy.current) await save(cardsRef.current);
    try {
      await store.createBoardMarkdown(fresh(), title, visibleSpot(300, 160));
      setStatus(`Created ${title}`);
    } catch (e) {
      setStatus(`Couldn't create: ${e}`);
    }
  }

  async function addFiles(paths: string[], spot = visibleSpot(260, 220)) {
    if (!paths.length) return;
    // Keep any unsaved moves/typing before the files land.
    if (busy.current) await save(cardsRef.current);
    setStatus("Adding files…");
    try {
      await store.addBoardFiles(fresh(), paths, spot);
      setStatus(`Moved ${paths.length} file${paths.length === 1 ? "" : "s"} into the project folder`);
    } catch (e) {
      setStatus(`Couldn't add: ${e}`);
    }
  }

  // Files dragged in from Finder (the Mac app only).
  const addFilesRef = useRef(addFiles);
  addFilesRef.current = addFiles;
  const [dropping, setDropping] = useState(false);
  useEffect(() => {
    if (!inTauri()) return;
    let un: (() => void) | undefined;
    let cancelled = false;
    import("@tauri-apps/api/webview").then(({ getCurrentWebview }) =>
      getCurrentWebview()
        .onDragDropEvent((e) => {
          const p = e.payload;
          if (p.type === "over" || p.type === "enter") setDropping(true);
          else if (p.type === "leave") setDropping(false);
          else if (p.type === "drop") {
            setDropping(false);
            if (!boardEl.current) return;
            const ratio = window.devicePixelRatio || 1;
            const spot = at({ clientX: p.position.x / ratio, clientY: p.position.y / ratio });
            addFilesRef.current(p.paths, { x: spot.x - 40, y: spot.y - 20 });
          }
        })
        .then((u) => {
          if (cancelled) u();
          else un = u;
        }),
    );
    return () => {
      cancelled = true;
      un?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- arrows ----------
  function pickForArrow(card: BoardCard) {
    if (!arrowFrom) {
      setArrowFrom(card.id);
      setStatus("Now click the card the arrow points to (Esc to stop)");
      return;
    }
    if (arrowFrom === card.id) return;
    commit([...cardsRef.current, { id: newId(), type: "arrow", x: 0, y: 0, from: arrowFrom, to: card.id }]);
    setArrowFrom("");
    setStatus("");
    setTool("select");
  }

  // ---------- link cards ----------
  function addEmbed() {
    const url = linkUrl.trim();
    if (!/^https?:\/\//i.test(url)) return;
    const kind = embedKind(url);
    const spot = visibleSpot(260, 130);
    const card: BoardCard = {
      id: newId(),
      type: "embed",
      embed: kind,
      url,
      text: linkTitle.trim() || (kind === "link" ? new URL(url).hostname : EMBED_LABEL[kind]),
      x: spot.x,
      y: spot.y,
      w: 260,
    };
    commit([...cardsRef.current, card]);
    select([card.id]);
    setLinking(false);
    setLinkUrl("");
    setLinkTitle("");
  }

  // ---------- adding a section ----------
  const haveSections = new Set(parts.sections.map((s) => s.path.split("/").pop()!.replace(/\.md$/, "")));
  const missingParts = ALL_PARTS.filter((p) =>
    p.key === OVERVIEW_KEY ? !hasLeanCanvas(parts.main ? parts.main.body : project.body) : p.key === DOCS_KEY ? !parts.docs : !haveSections.has(p.key),
  );

  // ---------- drawing the Board ----------
  const picked = cards.filter((c) => sel.has(c.id) && c.type !== "arrow");
  const selectionBox = picked.length ? union(picked.map(boxOf)) : null;
  const only = picked.length === 1 ? picked[0] : null;
  const handles: Handle[] =
    !only || editing || tool !== "select"
      ? []
      : only.type === "shape" || only.type === "sticky" || only.type === "section"
        ? HANDLES
        : only.type === "file" && (fileKind(only.file ?? "") === "image" || fileKind(only.file ?? "") === "video")
          ? ["nw", "ne", "e", "se", "sw", "w"]
          : only.type === "text" || only.type === "embed"
            ? ["e", "w"]
            : [];
  const colorable = picked.some((c) => c.type === "shape" || c.type === "sticky" || c.type === "section");
  const px = 1 / cam.z; // one screen pixel, in canvas units
  const dots = 22 * cam.z * (cam.z < 0.5 ? 4 : 1);
  const cardClass = (c: BoardCard) => `${sel.has(c.id) ? "selected" : ""} ${arrowFrom === c.id ? "arrow-from" : ""}`;
  const menuItem = (label: string, keys: string, run: () => void, off = false) => (
    <button
      disabled={off}
      onClick={() => {
        setMenu(null);
        run();
      }}
    >
      <span>{label}</span>
      <span className="muted">{keys}</span>
    </button>
  );

  return (
    <div className="board-wrap">
      <div className="board-bar">
        {missingParts.length > 0 && (
          <select
            value={adding}
            onChange={async (e) => {
              const key = e.target.value;
              if (!key) return;
              setAdding(key);
              const keys = key === "venture" ? missingParts.map((p) => p.key).filter((k) => VENTURE_PART_KEYS.includes(k)) : [key];
              for (const k of keys) await store.addPart(fresh(), k);
              setAdding("");
            }}
          >
            <option value="">+ Add a section…</option>
            {missingParts.filter((p) => VENTURE_PART_KEYS.includes(p.key)).length > 1 && (
              <option value="venture">The whole Venture Ideation System</option>
            )}
            {missingParts.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        )}
        <span className="muted small board-status">{status}</span>
        <span className="right">
          <button onClick={() => undo()} title="Undo (Cmd Z)" aria-label="Undo">
            ↶
          </button>
          <button onClick={() => undo(true)} title="Redo (Cmd Shift Z)" aria-label="Redo">
            ↷
          </button>
          <button onClick={() => store.storage.reveal(dir)}>Show in Finder</button>
        </span>
      </div>
      <div className="board-dock" role="toolbar" aria-label="Board tools">
        {TOOLS.map((t) => (
          <button key={t.id} className={`dock-btn ${tool === t.id ? "on" : ""}`} aria-pressed={tool === t.id} aria-label={t.label} title={`${t.label} (${t.keys})`} onClick={() => chooseTool(t.id)}>
            <DockIcon d={t.d} />
          </button>
        ))}
        <span className="dock-sep" />
        <button className="dock-btn" aria-label="Add files" title="Add files: pictures, videos, notes and files" onClick={async () => addFiles(await store.storage.pickFiles())}>
          <DockIcon d="M12 16V5 M7.5 9.5L12 5l4.5 4.5 M5 19h14" />
        </button>
        <button className="dock-btn" aria-label="Embed a link" title="Embed a Claude artifact, a Claude chat or any web link" onClick={() => setLinking(true)}>
          <DockIcon d="M9 7l-5 5 5 5 M15 7l5 5-5 5" />
        </button>
        <button className="dock-btn" aria-label="Add page" title="Add a Markdown page" onClick={() => setNaming(true)}>
          <DockIcon d="M7 3h7l5 5v13H7z M14 3v5h5 M12 12v6 M9 15h6" />
        </button>
      </div>
      <span className="zoom-control board-zoom" role="group" aria-label="Zoom">
        <button onClick={() => zoomTo(cam.z / 1.25)} aria-label="Zoom out" title="Zoom out (Cmd −)">
          −
        </button>
        <button className="zoom-value" onClick={() => zoomTo(1)} title="Actual size (Cmd 0)">
          {Math.round(cam.z * 100)}%
        </button>
        <button onClick={() => zoomTo(cam.z * 1.25)} aria-label="Zoom in" title="Zoom in (Cmd +)">
          +
        </button>
        <button onClick={() => fit()} title="Show everything (Shift 1)">
          Fit
        </button>
      </span>
      {store.storage.kind === "mac" && (
        <p className="muted small board-hint">Drag pictures, videos or files from Finder onto the Board. They're moved into this project's folder.</p>
      )}

      {naming && (
        <Modal close={() => setNaming(false)}>
          <h2>New Markdown page</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addMarkdown();
            }}
          >
            <label className="field">
              <span className="field-label">Name (it becomes the file name, ending in .md)</span>
              <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Ideas" />
            </label>
            <div className="modal-actions">
              <button type="button" onClick={() => setNaming(false)}>
                Cancel
              </button>
              <button className="primary" type="submit" disabled={!newName.trim()}>
                Create
              </button>
            </div>
          </form>
        </Modal>
      )}

      {linking && (
        <Modal close={() => setLinking(false)}>
          <h2>Link or Claude</h2>
          <p className="muted small">Paste the address of a Claude artifact, a Claude chat or any web page. The card opens it in your browser; only the address and title are saved.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addEmbed();
            }}
          >
            <div className="form-rows">
              <label className="field">
                <span className="field-label">Address</span>
                <input autoFocus value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://claude.ai/…" />
              </label>
              <label className="field">
                <span className="field-label">Title (optional)</span>
                <input value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} placeholder="e.g. Pricing ideas" />
              </label>
            </div>
            <div className="modal-actions">
              <button type="button" onClick={() => setLinking(false)}>
                Cancel
              </button>
              <button className="primary" type="submit" disabled={!/^https?:\/\//i.test(linkUrl.trim())}>
                Add
              </button>
            </div>
          </form>
        </Modal>
      )}

      <div
        className={`board tool-${space ? "hand" : tool} ${dropping ? "dropping" : ""}`}
        ref={boardEl}
        style={{ backgroundSize: `${dots}px ${dots}px`, backgroundPosition: `${cam.x}px ${cam.y}px` }}
        onPointerDownCapture={pressCapture}
        onPointerDown={pressEmpty}
        onContextMenu={rightClick}
      >
        <div className="board-canvas" style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})` }}>
          {cards.filter((c) => c.type === "section").map((c) => (
            <div
              key={c.id}
              data-card={c.id}
              className={`bsection ${c.color ? `tint-${c.color}` : ""} ${cardClass(c)}`}
              style={{ left: c.x, top: c.y, width: c.w ?? 420, height: c.h ?? 260 }}
            >
              <div className="bsection-bar" onPointerDown={(e) => pressCard(e, c)} title="Drag to move the section and its cards · double-click to rename">
                {editing === c.id ? (
                  <input
                    className="bsection-label"
                    autoFocus
                    value={c.text ?? ""}
                    placeholder="Section"
                    onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => type(c.id, e.target.value)}
                    onBlur={endEdit}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && e.currentTarget.blur()}
                  />
                ) : (
                  <span className="bsection-label">{c.text || "Section"}</span>
                )}
              </div>
            </div>
          ))}

          <svg className="board-arrows" width="1" height="1" aria-hidden="true">
            <defs>
              <marker id="board-arrowhead" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
                <path d="M1 1l7 4-7 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </marker>
            </defs>
            {cards
              .filter((c) => c.type === "arrow")
              .map((c) => {
                const a = cards.find((x) => x.id === c.from);
                const b = cards.find((x) => x.id === c.to);
                if (!a || !b) return null;
                const boxA = boxOf(a);
                const boxB = boxOf(b);
                const p1 = edgePoint(boxA, { x: boxB.x + boxB.w / 2, y: boxB.y + boxB.h / 2 });
                const p2 = edgePoint(boxB, { x: boxA.x + boxA.w / 2, y: boxA.y + boxA.h / 2 });
                return (
                  <g key={c.id} data-card-arrow={c.id} className={`board-arrow ${sel.has(c.id) ? "selected" : ""}`}>
                    <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} className="board-arrow-line" markerEnd="url(#board-arrowhead)" />
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      className="board-arrow-hit"
                      onPointerDown={(e) => {
                        if (e.button !== 0) return;
                        e.stopPropagation();
                        e.preventDefault();
                        select(e.shiftKey ? [...selRef.current, c.id] : [c.id]);
                      }}
                    />
                  </g>
                );
              })}
          </svg>

          {cards.filter((c) => c.type !== "section" && c.type !== "arrow").map((c) => {
            const key = cardKey(c);
            const media = c.type === "file" && (fileKind(c.file ?? "") === "image" || fileKind(c.file ?? "") === "video");

            // Pages and other files are desktop-style icons.
            if (c.type === "page" || (c.type === "file" && !media)) {
              const page = c.type === "page" ? pages.find((pp) => pp.key === c.page) : undefined;
              if (c.type === "page" && !page) return null;
              const name = c.type === "page" ? page!.title : c.file ?? "";
              return (
                <div key={c.id} data-card={c.id} data-key={key} className={`bicon ${cardClass(c)}`} style={{ left: c.x, top: c.y }} onPointerDown={(e) => pressCard(e, c)} title="Double-click to open · drag to move">
                  <div className="bicon-img">
                    <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M7 3h7l5 5v13H7z M14 3v5h5" />
                    </svg>
                  </div>
                  <div className="bicon-label">{name}</div>
                </div>
              );
            }

            if (c.type === "shape" || c.type === "sticky") {
              return (
                <div
                  key={c.id}
                  data-card={c.id}
                  data-key={key}
                  className={`${c.type === "shape" ? `bshape bshape-${c.shape ?? "rect"}` : "bsticky"} tint-${c.color ?? "yellow"} ${editing === c.id ? "editing" : ""} ${cardClass(c)}`}
                  style={c.type === "shape" ? { left: c.x, top: c.y, width: c.w ?? 180, height: c.h ?? 120 } : { left: c.x, top: c.y, width: c.w ?? 200, minHeight: c.h ?? 200 }}
                  onPointerDown={(e) => pressCard(e, c)}
                >
                  <AutoText value={c.text ?? ""} editing={editing === c.id} placeholder="Type something" onChange={(v) => type(c.id, v)} onDone={endEdit} />
                </div>
              );
            }

            return (
              <div
                key={c.id}
                data-card={c.id}
                data-key={key}
                className={`bcard bcard-type-${c.type} ${editing === c.id ? "editing" : ""} ${cardClass(c)}`}
                style={{ left: c.x, top: c.y, width: c.w ?? 240 }}
                onPointerDown={(e) => pressCard(e, c)}
              >
                {(c.type === "embed" || c.type === "file") && (
                  <div className="bcard-grip">
                    <span className="bcard-grip-label">
                      {c.type === "embed" && (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d={EMBED_ICON[c.embed ?? "link"]} />
                        </svg>
                      )}
                      {c.type === "file" ? c.file : EMBED_LABEL[c.embed ?? "link"]}
                    </span>
                  </div>
                )}
                {c.type === "embed" ? (
                  <div className={`bcard-embed bcard-embed-${c.embed ?? "link"}`} title="Double-click to open in your browser">
                    {c.embed === "artifact" && (
                      <div className="embed-preview" aria-hidden="true">
                        <span style={{ width: "60%" }} />
                        <span style={{ width: "90%" }} />
                        <span style={{ width: "75%" }} />
                        <span style={{ width: "40%" }} />
                      </div>
                    )}
                    <div className="bcard-embed-title">{c.text}</div>
                    <div className="muted small bcard-embed-url">
                      {c.embed === "link" ? (() => { try { return new URL(c.url ?? "").hostname; } catch { return c.url; } })() : "Opens in your browser"}
                    </div>
                  </div>
                ) : c.type === "text" ? (
                  <AutoText value={c.text ?? ""} editing={editing === c.id} placeholder="Type something" onChange={(v) => type(c.id, v)} onDone={endEdit} />
                ) : (
                  <FileBody path={join(dir, c.file ?? "")} name={c.file ?? ""} live={only?.id === c.id} />
                )}
              </div>
            );
          })}

          {drawing && (
            <div
              className={`board-ghost ${drawing.tool === "ellipse" ? "round" : ""}`}
              style={{ left: drawing.box.x, top: drawing.box.y, width: drawing.box.w, height: drawing.box.h, borderWidth: px }}
            />
          )}
          {marquee && <div className="board-marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h, borderWidth: px }} />}
          {guides.map((g, i) => (
            <div
              key={i}
              className="board-guide"
              style={g.axis === "x" ? { left: g.at - px / 2, top: g.from, width: px, height: g.to - g.from } : { left: g.from, top: g.at - px / 2, width: g.to - g.from, height: px }}
            />
          ))}
          {selectionBox && !marquee && (picked.length > 1 || handles.length > 0) && (
            <div className="board-selection" style={{ left: selectionBox.x, top: selectionBox.y, width: selectionBox.w, height: selectionBox.h, borderWidth: px }}>
              {only &&
                handles.map((h) => (
                  <span
                    key={h}
                    className={`board-handle ${h}`}
                    style={{ width: 9 * px, height: 9 * px, borderWidth: 1.5 * px, margin: -4.5 * px }}
                    onPointerDown={(e) => e.button === 0 && !space && startResize(e, only, h)}
                  />
                ))}
            </div>
          )}
        </div>
        {cards.length === 0 && (
          <div className="board-empty muted">
            Empty board. Press T for text, S for a sticky note, or {store.storage.kind === "mac" ? "drop" : "add"} pictures, videos and files.
          </div>
        )}
        {colorable && !editing && (
          <div className="board-colors" role="group" aria-label="Colour" onPointerDown={(e) => e.stopPropagation()}>
            {COLORS.map((color) => (
              <button key={color} className={`swatch tint-${color}`} aria-label={color} title={color} onClick={() => recolor(color)} />
            ))}
          </div>
        )}
        {menu && (
          <div className="board-menu" style={{ left: menu.x, top: menu.y }} onPointerDown={(e) => e.stopPropagation()}>
            {menuItem("Duplicate", "⌘D", duplicate, !sel.size)}
            {menuItem("Copy", "⌘C", copy, !sel.size)}
            {menuItem("Paste", "⌘V", paste, !clipboard.length)}
            {menuItem("Bring to front", "]", () => stack("front"), !sel.size)}
            {menuItem("Send to back", "[", () => stack("back"), !sel.size)}
            {menuItem("Delete", "⌫", deleteSelected, !sel.size)}
          </div>
        )}
      </div>
      {reading && <MarkdownReader path={join(dir, reading)} name={reading} close={() => setReading("")} />}
    </div>
  );
}

/** The words on a text card, sticky note or shape. Editable only after a double-click. */
function AutoText({ value, editing, placeholder, onChange, onDone }: { value: string; editing: boolean; placeholder: string; onChange: (v: string) => void; onDone: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  });
  useEffect(() => {
    const el = ref.current;
    if (!editing || !el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);
  return (
    <textarea
      ref={ref}
      className="bcard-input"
      value={value}
      placeholder={editing ? placeholder : ""}
      readOnly={!editing}
      tabIndex={editing ? 0 : -1}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => editing && onDone()}
      onKeyDown={(e) => e.key === "Escape" && e.currentTarget.blur()}
      rows={1}
    />
  );
}

/** A picture or video card on the artboard. */
function FileBody({ path, name, live }: { path: string; name: string; live: boolean }) {
  const store = useStore();
  const kind = fileKind(name);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    store.storage.fileUrl(path).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [path, store.storage]);

  if (kind === "image" && url) {
    return (
      <div className="media-frame">
        <img className="bcard-media" src={url} alt={name} draggable={false} title="Double-click to open" />
      </div>
    );
  }
  if (kind === "video" && url) {
    return (
      <div className="media-frame media-video">
        <video className="bcard-media" src={url} controls preload="metadata" />
        {/* until the video is the one thing selected, clicks and drags go to the card */}
        {!live && <div className="video-shield" />}
      </div>
    );
  }
  return (
    <button className="bcard-file" onClick={() => store.storage.open(path)} title="Open">
      <span className="bcard-file-icon">{kind === "image" ? "🖼️" : "🎬"}</span>
      <span>{name}</span>
    </button>
  );
}

/** A Markdown file opened from the artboard: read it in a big window, and edit it there. */
function MarkdownReader({ path, name, close }: { path: string; name: string; close: () => void }) {
  const store = useStore();
  const [text, setText] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const headRef = useRef(""); // fields at the top of the file, kept as they were
  useEffect(() => {
    let alive = true;
    store.storage.read(path).then((t) => {
      if (!alive) return;
      const raw = t ?? "";
      const head = raw.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/)?.[0] ?? "";
      headRef.current = head;
      setText(raw.slice(head.length));
    });
    return () => {
      alive = false;
    };
  }, [path, store.storage]);

  return (
    <Modal close={close}>
      <div className="md-reader">
        <h2>{name.replace(/\.[^.]+$/, "")}</h2>
        {editing ? (
          <textarea className="body-input" autoFocus value={text ?? ""} onChange={(e) => setText(e.target.value)} />
        ) : (
          <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(text === null ? "…" : text || "*Nothing written yet.*") }} />
        )}
        <div className="modal-actions">
          {editing ? (
            <button
              className="primary"
              onClick={async () => {
                await store.storage.write(path, headRef.current + (text ?? ""));
                setEditing(false);
              }}
            >
              Save
            </button>
          ) : (
            <>
              <button onClick={() => setEditing(true)}>Edit</button>
              <button className="primary" onClick={close}>
                Close
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

function DockIcon({ d }: { d: string }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.split(" M").map((seg, i) => (
        <path key={i} d={(i === 0 ? "" : "M") + seg} />
      ))}
    </svg>
  );
}
