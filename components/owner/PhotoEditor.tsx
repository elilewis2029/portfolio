"use client";
import { useEffect, useMemo, useRef, useState, useTransition, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import { editMedia } from "@/app/review/actions";
import { forgetDraftField } from "./DraftForm";
import { FULL_CROP, NO_EDIT, SHAPES, isNoOp, layout, rotatedSize, type Crop, type PhotoEdit, type Rotation, type Shape } from "@/lib/photo-edit";
import type { Media } from "@/lib/types";

const MIN = 0.05;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const SHAPE_NAMES = Object.keys(SHAPES) as Shape[];
const CROP_PRESETS: Shape[] = ["4:3", "3:2", "1:1"];
const SWATCHES = ["#ffffff", "#f5f5f5", "#000000"];

const photoUrl = (path: string) =>
  /^https?:\/\//.test(path) || path.startsWith("/") ? path : `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/portfolio/${path}`;

/** Largest centred crop of shape `r` (width/height in pixels) on a photo whose rotated aspect is `k` = rw/rh. */
function presetCrop(r: number, k: number): Crop {
  const w = Math.min(1, r / k);
  const h = Math.min(1, k / r);
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

/** A crop on the photo turned a further 90° clockwise. */
const turnCrop = (c: Crop): Crop => ({ x: 1 - (c.y + c.h), y: c.x, w: c.h, h: c.w });

type Drag = { handle: "move" | "nw" | "ne" | "sw" | "se"; startX: number; startY: number; start: Crop; rect: DOMRect };

/**
 * Owner-only photo editor, opened from a photo row in the project editor: rotate in quarter turns, crop (free or
 * 4:3 / 3:2 / 1:1), and extend the edges with a colour or a blurred copy of the photo, e.g. to give a tight photo
 * room for the 4:3 card. The preview uses the same geometry as the server (lib/photo-edit.ts); Save sends only the
 * numbers and the server redoes the edit on the stored photo.
 */
export default function PhotoEditor({ projectId, m }: { projectId: string; m: Media }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>Edit photo</button>
      {open && <EditorDialog projectId={projectId} m={m} onClose={() => setOpen(false)} />}
    </>
  );
}

function EditorDialog({ projectId, m, onClose }: { projectId: string; m: Media; onClose: () => void }) {
  const router = useRouter();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [edit, setEdit] = useState<PhotoEdit>(NO_EDIT);
  const [preset, setPreset] = useState<Shape | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const drag = useRef<Drag | null>(null);
  const stage = useRef<HTMLCanvasElement>(null);
  const result = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setLoadError(true);
    i.src = photoUrl(m.path);
  }, [m.path]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !saving) onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose, saving]);

  // The photo turned to the chosen rotation, at its stored size (at most 1600 px). Everything else draws from this.
  const rotated = useMemo(() => {
    if (!img) return null;
    const { rw, rh } = rotatedSize(img.naturalWidth, img.naturalHeight, edit.rotate);
    const c = document.createElement("canvas");
    c.width = rw;
    c.height = rh;
    const ctx = c.getContext("2d")!;
    ctx.translate(rw / 2, rh / 2);
    ctx.rotate((edit.rotate * Math.PI) / 180);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    return c;
  }, [img, edit.rotate]);

  const k = rotated ? rotated.width / rotated.height : 1;

  // Crop stage: the whole rotated photo, with the crop box drawn over it in the DOM.
  useEffect(() => {
    const c = stage.current;
    if (!c || !rotated) return;
    const s = Math.min(1, 900 / Math.max(rotated.width, rotated.height));
    c.width = Math.round(rotated.width * s);
    c.height = Math.round(rotated.height * s);
    c.getContext("2d")!.drawImage(rotated, 0, 0, c.width, c.height);
  }, [rotated]);

  // Result preview: what will be saved.
  const L = img ? layout(img.naturalWidth, img.naturalHeight, edit) : null;
  useEffect(() => {
    const c = result.current;
    if (!c || !rotated || !L) return;
    const s = Math.min(560 / L.outW, 420 / L.outH, 1);
    c.width = Math.max(1, Math.round(L.outW * s));
    c.height = Math.max(1, Math.round(L.outH * s));
    const ctx = c.getContext("2d")!;
    const { left, top, width, height } = L.crop;
    if (edit.fill === "blur") {
      // Blur by drawing the photo tiny and stretching it back up, which every browser can do (the server blurs properly).
      const tiny = document.createElement("canvas");
      tiny.width = Math.max(1, Math.round(c.width / 24));
      tiny.height = Math.max(1, Math.round(c.height / 24));
      const cover = Math.max(tiny.width / width, tiny.height / height);
      const tctx = tiny.getContext("2d")!;
      tctx.drawImage(rotated, left, top, width, height, (tiny.width - width * cover) / 2, (tiny.height - height * cover) / 2, width * cover, height * cover);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(tiny, 0, 0, c.width, c.height);
    } else {
      ctx.fillStyle = edit.fill;
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.drawImage(rotated, left, top, width, height, L.pad.left * s, L.pad.top * s, width * s, height * s);
  });

  const set = (patch: Partial<PhotoEdit>) => setEdit((e) => ({ ...e, ...patch }));

  function rotate(dir: 1 | -1) {
    setEdit((e) => {
      const turns = dir === 1 ? 1 : 3;
      let crop = e.crop;
      for (let i = 0; i < turns; i++) crop = turnCrop(crop);
      return { ...e, rotate: (((e.rotate + 90 * turns) % 360) as Rotation), crop };
    });
    // A locked crop shape would no longer match after a turn; put the box back to the full photo in that shape.
    if (preset && rotated) {
      const kNext = rotated.height / rotated.width;
      set({ crop: presetCrop(SHAPES[preset], kNext) });
    }
  }

  function choosePreset(p: Shape | null) {
    setPreset(p);
    set({ crop: p ? presetCrop(SHAPES[p], k) : FULL_CROP });
  }

  function onPointerDown(handle: Drag["handle"], e: ReactPointerEvent) {
    if (!stage.current) return;
    e.preventDefault();
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { handle, startX: e.clientX, startY: e.clientY, start: edit.crop, rect: stage.current.getBoundingClientRect() };
  }

  function onPointerMove(e: ReactPointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / d.rect.width;
    const dy = (e.clientY - d.startY) / d.rect.height;
    const c = d.start;
    if (d.handle === "move") {
      set({ crop: { ...c, x: clamp(c.x + dx, 0, 1 - c.w), y: clamp(c.y + dy, 0, 1 - c.h) } });
      return;
    }
    const right = d.handle.includes("e");
    const bottom = d.handle.includes("s");
    const ax = right ? c.x : c.x + c.w; // the corner that stays put
    const ay = bottom ? c.y : c.y + c.h;
    const maxW = right ? 1 - ax : ax;
    const maxH = bottom ? 1 - ay : ay;
    let w = clamp(c.w + (right ? dx : -dx), MIN, maxW);
    let h = clamp(c.h + (bottom ? dy : -dy), MIN, maxH);
    if (preset) {
      const r = SHAPES[preset];
      h = (w * k) / r;
      if (h > maxH) { h = maxH; w = (h * r) / k; }
    }
    set({ crop: { x: right ? ax : ax - w, y: bottom ? ay : ay - h, w, h } });
  }

  function save() {
    setError(null);
    start(async () => {
      const r = await editMedia(projectId, m.id, edit);
      if (!r.ok) { setError(r.error); return; }
      // An unsaved focus point from before the edit would point at the wrong spot now.
      forgetDraftField(`project:${projectId}`, `media_focus:${m.id}`);
      router.refresh();
      onClose();
    });
  }

  const c = edit.crop;
  const pct = (v: number) => `${v * 100}%`;
  const handles: Drag["handle"][] = ["nw", "ne", "sw", "se"];

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Edit photo">
      <div className="w-full max-w-5xl bg-white p-4 text-ink sm:p-6 dark:bg-neutral-950 dark:text-white">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-semibold">Edit photo</h2>
          <button type="button" className="btn" onClick={onClose} disabled={saving}>Cancel</button>
        </div>

        {loadError && <p className="text-sm text-red-600">Couldn&rsquo;t load this photo.</p>}
        {!img && !loadError && <p className="text-sm text-neutral-500">Loading…</p>}

        {img && (
          <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
            <section className="min-w-0 space-y-3">
              <h3 className="text-sm font-medium">Crop</h3>
              <div className="flex justify-center overflow-hidden bg-neutral-100 dark:bg-neutral-900">
                <div className="relative inline-block touch-none select-none" onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
                  <canvas ref={stage} className="block h-auto max-h-[55vh] w-auto max-w-full" />
                  <div
                    className="absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]"
                    style={{ left: pct(c.x), top: pct(c.y), width: pct(c.w), height: pct(c.h) }}
                    onPointerDown={(e) => onPointerDown("move", e)}
                    aria-label="Crop area: drag to move"
                  >
                    {handles.map((hd) => (
                      <span
                        key={hd}
                        onPointerDown={(e) => onPointerDown(hd, e)}
                        className={`absolute size-5 border-2 border-ink bg-white ${hd.includes("n") ? "-top-2.5" : "-bottom-2.5"} ${hd.includes("w") ? "-left-2.5" : "-right-2.5"} ${hd === "nw" || hd === "se" ? "cursor-nwse-resize" : "cursor-nesw-resize"}`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="btn" onClick={() => rotate(-1)} aria-label="Rotate left">⟲ Rotate</button>
                <button type="button" className="btn" onClick={() => rotate(1)} aria-label="Rotate right">⟳ Rotate</button>
                <span className="mx-1 h-6 w-px bg-neutral-300" aria-hidden="true" />
                <button type="button" className={`btn ${preset === null ? "btn-primary" : ""}`} onClick={() => choosePreset(null)}>Free</button>
                {CROP_PRESETS.map((p) => (
                  <button key={p} type="button" className={`btn ${preset === p ? "btn-primary" : ""}`} onClick={() => choosePreset(p)}>{p}</button>
                ))}
                <button type="button" className="btn" onClick={() => { setPreset(null); set({ crop: FULL_CROP }); }}>Whole photo</button>
              </div>
              <p className="text-xs text-neutral-500">Drag the box to move it, or a corner to resize. Free crop resizes any way; a shape keeps the box in that shape.</p>
            </section>

            <section className="min-w-0 space-y-3">
              <h3 className="text-sm font-medium">Extend the edges</h3>
              <label className="block text-sm">
                Margin all round: {Math.round(edit.extend * 100)}%
                <input type="range" min={0} max={0.4} step={0.01} value={edit.extend} onChange={(e) => set({ extend: Number(e.target.value) })} className="mt-1 block w-full" />
              </label>
              <div className="text-sm">
                <p className="mb-1">Pad out to a shape</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={`btn ${edit.shape === null ? "btn-primary" : ""}`} onClick={() => set({ shape: null })}>None</button>
                  {SHAPE_NAMES.map((s) => (
                    <button key={s} type="button" className={`btn ${edit.shape === s ? "btn-primary" : ""}`} onClick={() => set({ shape: s })}>{s}</button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-neutral-500">Adds space to the short sides instead of cutting the photo, e.g. 4:3 for the cards.</p>
              </div>
              <div className="text-sm">
                <p className="mb-1">Fill new edges with</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={`btn ${edit.fill === "blur" ? "btn-primary" : ""}`} onClick={() => set({ fill: "blur" })}>Blurred photo</button>
                  {SWATCHES.map((col) => (
                    <button key={col} type="button" onClick={() => set({ fill: col })} aria-label={`Fill with ${col}`}
                      className={`size-10 border ${edit.fill === col ? "ring-2 ring-ink ring-offset-2" : "border-neutral-400"}`} style={{ background: col }} />
                  ))}
                  <label className="flex items-center gap-1 text-xs">
                    Any colour
                    <input type="color" value={edit.fill === "blur" ? "#ffffff" : edit.fill} onChange={(e) => set({ fill: e.target.value })} className="h-10 w-12 cursor-pointer border border-neutral-400 bg-transparent" />
                  </label>
                </div>
              </div>

              <h3 className="pt-2 text-sm font-medium">Result</h3>
              <div className="flex justify-center bg-[repeating-conic-gradient(#e5e5e5_0_25%,#fff_0_50%)] bg-[length:16px_16px] p-2">
                <canvas ref={result} className="block h-auto max-h-[40vh] w-auto max-w-full" />
              </div>
              {L && <p className="text-xs text-neutral-500">{L.outW} × {L.outH} px before resizing to the site&rsquo;s 1600 px. The blur here is a rough preview; the saved one is smoother.</p>}
            </section>
          </div>
        )}

        {error && <p className="mt-4 text-sm text-red-600" role="alert">{error}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-primary min-w-28" onClick={save} disabled={!img || saving || isNoOp(edit)}>
            {saving ? "Saving…" : "Save photo"}
          </button>
          <button type="button" className="btn" onClick={() => { setPreset(null); setEdit(NO_EDIT); }} disabled={saving}>Start over</button>
          <p className="text-xs text-neutral-500">Saves straight away and keeps the caption, kind, order and cover/hover choice. The focus point moves with the subject, or resets to centre if the crop cut it out. Undo edits puts back the photo as it was before.</p>
        </div>
      </div>
    </div>
  );
}
