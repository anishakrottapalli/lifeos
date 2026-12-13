// Each app's page colour, picked by the owner and saved in LifeOS/.lifeos/colors.json.
// The sidebar is always violet; only the pages change.

export const COLORS_FILE = ".lifeos/colors.json";
export const DEFAULT_COLOR = "#161618";

export const PRESET_COLORS: { name: string; value: string }[] = [
  { name: "Charcoal", value: DEFAULT_COLOR },
  { name: "Black", value: "#000000" },
  { name: "Slate", value: "#1f252d" },
  { name: "Navy", value: "#101a2e" },
  { name: "Forest", value: "#12211a" },
  { name: "Wine", value: "#261318" },
  { name: "White", value: "#ffffff" },
  { name: "Cream", value: "#f7f3e8" },
  { name: "Blush", value: "#f8eaea" },
  { name: "Sage", value: "#e8efe4" },
];

const HEX = /^#[0-9a-f]{6}$/i;

export function parseColors(text: string | null): Record<string, string> {
  try {
    const data = JSON.parse(text ?? "{}");
    return Object.fromEntries(Object.entries(data ?? {}).filter((e): e is [string, string] => typeof e[1] === "string" && HEX.test(e[1])));
  } catch {
    return {};
  }
}

/** Light colours need dark writing on them. */
export function isLight(hex: string): boolean {
  if (!HEX.test(hex)) return false;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18; // above this, black text reads better than white
}
