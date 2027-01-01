// Life resume dates. You can type one loosely ("2014", "May 2018", "5/31/2025", "Aug 9 2023") and it is
// saved in a sortable form: "2014", "2018-05" or "2025-05-31". Sorting by that text puts things in order.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const two = (n: number) => String(n).padStart(2, "0");

/** Turn what was typed into "YYYY", "YYYY-MM" or "YYYY-MM-DD". Empty stays empty; unreadable gives undefined. */
export function parseResumeDate(input: string): string | undefined {
  const t = input.trim().replace(/,/g, " ").replace(/\s+/g, " ");
  if (!t) return "";
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^(\d{4})$/))) return m[1];
  if ((m = t.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/))) return m[3] ? `${m[1]}-${two(+m[2])}-${two(+m[3])}` : `${m[1]}-${two(+m[2])}`;
  if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${two(+m[1])}-${two(+m[2])}`;
  // "May 2018", "Aug 9 2023", "August 9th 2023", "Fri Aug 20 2026"
  const words = t.replace(/(\d)(st|nd|rd|th)\b/gi, "$1").split(" ").filter((w) => !/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?$/i.test(w));
  const mi = MONTHS.indexOf((words[0] || "").slice(0, 3).toLowerCase());
  if (mi >= 0 && /^[a-z]+\.?$/i.test(words[0])) {
    if (words.length === 2 && /^\d{4}$/.test(words[1])) return `${words[1]}-${two(mi + 1)}`;
    if (words.length === 3 && /^\d{1,2}$/.test(words[1]) && /^\d{4}$/.test(words[2])) return `${words[2]}-${two(mi + 1)}-${two(+words[1])}`;
  }
  return undefined;
}

/** "2025-05-31" → "May 31, 2025", "2018-05" → "May 2018", "2014" → "2014". */
export function showResumeDate(value: string): string {
  const [y, m, d] = value.split("-");
  if (!y || !/^\d{4}$/.test(y)) return value;
  const name = m ? new Date(2000, +m - 1, 1).toLocaleDateString("en-US", { month: "short" }) : "";
  return d ? `${name} ${+d}, ${y}` : m ? `${name} ${y}` : y;
}
