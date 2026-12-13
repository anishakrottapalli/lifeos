import { useEffect, useRef, useState } from "react";
import { DEFAULT_COLOR, PRESET_COLORS } from "../core/colors";
import { useStore } from "./hooks";

/** A page's background colour, shown as a button that opens the choices (Settings lists one per page). */
export function BackgroundPicker({ appId, page }: { appId: string; page: string }) {
  const store = useStore();
  const [open, setOpen] = useState(false);
  const saved = store.colors[appId] ?? DEFAULT_COLOR;
  const name = PRESET_COLORS.find((c) => c.value === saved)?.name ?? saved;
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);

  return (
    <div className="bg-picker" ref={box}>
      <button className="bg-button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`Background colour for ${page}: ${name}`}>
        <span className="bg-dot" style={{ background: saved }} />
        <span>{name}</span>
      </button>
      {open && (
        <div className="bg-menu" role="dialog" aria-label={`Background colour for ${page}`}>
          <div className="bg-swatches">
            {PRESET_COLORS.map((c) => (
              <button
                key={c.value}
                className={`bg-swatch ${saved === c.value ? "on" : ""}`}
                style={{ background: c.value }}
                title={c.name}
                aria-label={c.name}
                onClick={() => store.setColor(appId, c.value)}
              />
            ))}
          </div>
          <label className="bg-custom">
            <span>Any colour</span>
            <input
              type="color"
              value={saved}
              onChange={(e) => {
                const value = e.target.value;
                // The colour wheel sends many changes while dragging; save once it settles.
                clearTimeout(timer.current);
                timer.current = setTimeout(() => store.setColor(appId, value), 200);
              }}
            />
          </label>
        </div>
      )}
    </div>
  );
}
