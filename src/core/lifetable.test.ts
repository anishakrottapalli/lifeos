import { describe, expect, it } from "vitest";
import { LIFE_PAGES, parseTable, serializeTable, sortRows } from "./lifetable";
import { splitFrontmatter } from "./notes";

describe("life tables", () => {
  const page = LIFE_PAGES[0];
  it("round-trips rows, including pipes and several tags", () => {
    const rows = [
      { date: "2018-05", text: "Saw the Queen | in London", tags: [] },
      { date: "", text: "Shaved My Head", tags: [] },
      { date: "2025-02-22", text: "Awards Lounge", tags: ["LA 2025", "TV"] },
    ];
    const text = serializeTable(page, rows);
    expect(splitFrontmatter(text).meta.title).toBe("Life Resume");
    const back = parseTable(splitFrontmatter(text).body);
    expect(back).toEqual(sortRows(rows));
    expect(back.map((r) => r.text)).toEqual(["Awards Lounge", "Saw the Queen | in London", "Shaved My Head"]);
  });
});
