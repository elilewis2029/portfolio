"use client";
import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { objectPosition } from "@/lib/focus";
import type { Media } from "@/lib/types";

type Point = { x: number; y: number } | null;
const fmt = (p: Point) => (p ? `${p.x},${p.y}` : "");
const parse = (v: string): Point => {
  const m = /^([\d.]+),([\d.]+)$/.exec(v.trim());
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
};
const round = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;

/**
 * The photo's thumbnail in the editor, shown whole. Tapping it sets the focus point (where the subject sits); cropped
 * views centre on it (lib/focus.ts). Arrow keys nudge it. The value travels in `media_focus:<id>` with the project
 * form, so it is saved by Save and kept by the unsaved-edits store like the kind and caption. For the cover and the
 * hover photo it also shows the card (4:3) and home-row (3:2) crops live.
 */
export default function FocusPicker({ m, preview, children }: { m: Media; preview: boolean; children?: ReactNode }) {
  const initial: Point = m.focus_x != null || m.focus_y != null ? { x: m.focus_x ?? 0.5, y: m.focus_y ?? 0.5 } : null;
  const [point, setPoint] = useState<Point>(initial);
  const input = useRef<HTMLInputElement>(null);

  // The unsaved-edits store may put back a value from an earlier visit after first render; follow it.
  useEffect(() => {
    const t = setTimeout(() => { if (input.current) setPoint(parse(input.current.value)); }, 100);
    return () => clearTimeout(t);
  }, []);

  function set(p: Point) {
    setPoint(p);
    if (!input.current) return;
    input.current.value = fmt(p);
    input.current.dispatchEvent(new Event("input", { bubbles: true })); // marks the form "Unsaved changes"
  }

  const w = m.width ?? 4;
  const h = m.height ?? 3;
  const focusable = { width: m.width, height: m.height, focus_x: point?.x, focus_y: point?.y };
  return (
    <div className="w-24 shrink-0 space-y-1.5 sm:w-32">
      <button
        type="button"
        className="relative block w-full cursor-crosshair overflow-hidden bg-neutral-100"
        aria-label="Photo focus point: tap where the subject is, or use the arrow keys"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          set({ x: round((e.clientX - r.left) / r.width), y: round((e.clientY - r.top) / r.height) });
        }}
        onKeyDown={(e) => {
          const step = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[e.key];
          if (!step) return;
          e.preventDefault();
          const p = point ?? { x: 0.5, y: 0.5 };
          set({ x: round(p.x + step[0]), y: round(p.y + step[1]) });
        }}
      >
        <Image src={m.path} alt="" width={w} height={h} sizes="128px" className="block h-auto w-full" />
        {point && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
            style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
          />
        )}
        {children}
      </button>
      <input ref={input} type="text" form="project-form" name={`media_focus:${m.id}`} defaultValue={fmt(initial)} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />
      <p className="text-[11px] leading-tight text-neutral-500">
        {point ? <>Focus set · <button type="button" className="underline" onClick={() => set(null)}>centre</button></> : "Tap the subject to set focus"}
      </p>
      {preview && (
        <div className="flex gap-1">
          {([["Card", 4 / 3], ["Home", 3 / 2]] as const).map(([label, box]) => (
            <figure key={label} className="min-w-0 flex-1">
              <div className="relative overflow-hidden bg-neutral-100" style={{ aspectRatio: box }}>
                <Image src={m.path} alt="" fill sizes="64px" className="object-cover" style={{ objectPosition: objectPosition(focusable, box) }} />
              </div>
              <figcaption className="text-[10px] text-neutral-500">{label}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
