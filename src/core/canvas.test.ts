import { describe, expect, it } from "vitest";
import { boxFrom, copyCards, fitCamera, resizeBox, restack, snapMove, snapResize, toCanvas, zoomAt } from "./canvas";
import type { BoardCard } from "./types";

describe("camera", () => {
  it("zooming keeps the spot under the pointer where it is", () => {
    const cam = { x: 30, y: -20, z: 1 };
    const at = { x: 400, y: 300 };
    const next = zoomAt(cam, at, 2);
    expect(toCanvas(next, at)).toEqual(toCanvas(cam, at));
    expect(next.z).toBe(2);
    expect(zoomAt(cam, at, 100).z).toBe(4);
  });
  it("fit puts everything, negative positions included, inside the view", () => {
    const cam = fitCamera([{ x: -500, y: -500, w: 100, h: 100 }, { x: 900, y: 600, w: 100, h: 100 }], { w: 800, h: 600 });
    expect(-500 * cam.z + cam.x).toBeGreaterThan(0);
    expect(1000 * cam.z + cam.x).toBeLessThan(800);
    expect(700 * cam.z + cam.y).toBeLessThan(600);
  });
});

describe("selecting, snapping and resizing", () => {
  const other = [{ x: 100, y: 100, w: 100, h: 50 }];
  it("a box dragged up and left is the same box", () => {
    expect(boxFrom({ x: 50, y: 60 }, { x: 10, y: 20 })).toEqual({ x: 10, y: 20, w: 40, h: 40 });
  });
  it("snaps to a nearby edge and draws a guide, and leaves far things alone", () => {
    const hit = snapMove({ x: 103, y: 300, w: 80, h: 40 }, other, 6);
    expect([hit.dx, hit.dy]).toEqual([-3, 0]);
    expect(hit.guides).toEqual([{ axis: "x", at: 100, from: 100, to: 340 }]);
    expect(snapMove({ x: 400, y: 400, w: 10, h: 10 }, other, 6).guides).toEqual([]);
  });
  it("resizing from the top left keeps the bottom right still", () => {
    expect(resizeBox({ x: 0, y: 0, w: 100, h: 100 }, "nw", -20, -10)).toEqual({ x: -20, y: -10, w: 120, h: 110 });
    expect(resizeBox({ x: 0, y: 0, w: 200, h: 100 }, "se", 100, 0, { ratio: true })).toEqual({ x: 0, y: 0, w: 300, h: 150 });
    expect(resizeBox({ x: 0, y: 0, w: 100, h: 100 }, "w", 500, 0).w).toBe(20);
  });
  it("a dragged edge snaps", () => {
    expect(snapResize({ x: 0, y: 300, w: 97, h: 40 }, "e", other, 6).box.w).toBe(100);
  });
});

describe("duplicating and stacking", () => {
  const cards: BoardCard[] = [
    { id: "a", type: "sticky", x: 0, y: 0 },
    { id: "b", type: "shape", shape: "rect", x: 10, y: 0 },
    { id: "f", type: "file", file: "a.png", x: 0, y: 0 },
    { id: "r", type: "arrow", from: "a", to: "b", x: 0, y: 0 },
  ];
  it("copies cards and the arrows between them, never files", () => {
    let n = 0;
    const out = copyCards(cards, new Set(["a", "b", "f"]), { x: 20, y: 20 }, () => `n${++n}`);
    expect(out.map((c) => [c.id, c.type])).toEqual([["n1", "sticky"], ["n2", "shape"], ["n3", "arrow"]]);
    expect(out[2]).toMatchObject({ from: "n1", to: "n2" });
    expect(out[0]).toMatchObject({ x: 20, y: 20 });
  });
  it("brings to front and sends to back", () => {
    expect(restack(cards, new Set(["a"]), "front").map((c) => c.id)).toEqual(["b", "f", "r", "a"]);
    expect(restack(cards, new Set(["f"]), "back").map((c) => c.id)).toEqual(["f", "a", "b", "r"]);
  });
});
