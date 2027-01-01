import { describe, expect, it } from "vitest";
import { parseResumeDate, showResumeDate } from "./resume";

describe("resume dates", () => {
  it("reads loose dates", () => {
    expect(parseResumeDate("2014")).toBe("2014");
    expect(parseResumeDate("May 2018")).toBe("2018-05");
    expect(parseResumeDate("5/31/2025")).toBe("2025-05-31");
    expect(parseResumeDate("7/20/25")).toBe("2025-07-20");
    expect(parseResumeDate("Aug 9 2023")).toBe("2023-08-09");
    expect(parseResumeDate("Friday Aug 20, 2026")).toBe("2026-08-20");
    expect(parseResumeDate("")).toBe("");
    expect(parseResumeDate("sometime")).toBeUndefined();
  });
  it("shows them nicely", () => {
    expect(showResumeDate("2025-05-31")).toBe("May 31, 2025");
    expect(showResumeDate("2018-05")).toBe("May 2018");
    expect(showResumeDate("2014")).toBe("2014");
  });
});
