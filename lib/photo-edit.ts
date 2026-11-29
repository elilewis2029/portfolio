/**
 * Shared geometry for the owner's photo editor (crop, rotate, extend). The browser uses it for the live preview and
 * the server (lib/images.ts editImage) for the real edit, so both give the same result.
 *
 * Order of operations: rotate (quarter turns, clockwise) → crop (fractions of the rotated photo) → extend every edge by
 * `extend` × the longer side → pad the short sides out to `shape`, if set. New edges are filled with a colour or with a
 * blurred, stretched copy of the photo.
 */

export const SHAPES = { "4:3": 4 / 3, "3:2": 3 / 2, "1:1": 1, "16:9": 16 / 9 } as const;
export type Shape = keyof typeof SHAPES;
export type Rotation = 0 | 90 | 180 | 270;
export type Crop = { x: number; y: number; w: number; h: number };
export type PhotoEdit = {
  rotate: Rotation;
  crop: Crop;
  /** Extra margin on every edge, as a fraction of the cropped photo's longer side (0–0.5). */
  extend: number;
  /** Pad the short sides until the photo has this shape; null = leave the shape alone. */
  shape: Shape | null;
  /** "blur" or a #rrggbb colour. */
  fill: string;
};

export const FULL_CROP: Crop = { x: 0, y: 0, w: 1, h: 1 };
export const NO_EDIT: PhotoEdit = { rotate: 0, crop: FULL_CROP, extend: 0, shape: null, fill: "#ffffff" };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);

/** Validates an edit from the browser; null when it is malformed. Values are clamped into range. */
export function cleanEdit(raw: unknown): PhotoEdit | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const rotate = num(r.rotate);
  if (![0, 90, 180, 270].includes(rotate)) return null;
  const c = (r.crop ?? {}) as Record<string, unknown>;
  const [x, y, w, h] = [num(c.x), num(c.y), num(c.w), num(c.h)];
  if ([x, y, w, h].some(Number.isNaN)) return null;
  const cx = clamp01(x);
  const cy = clamp01(y);
  const crop = { x: cx, y: cy, w: Math.min(1 - cx, Math.max(0.02, w)), h: Math.min(1 - cy, Math.max(0.02, h)) };
  const extend = num(r.extend);
  if (Number.isNaN(extend)) return null;
  const shape = r.shape === null || r.shape === undefined ? null : String(r.shape);
  if (shape !== null && !(shape in SHAPES)) return null;
  const fill = String(r.fill ?? "");
  if (fill !== "blur" && !/^#[0-9a-f]{6}$/i.test(fill)) return null;
  return { rotate: rotate as Rotation, crop, extend: Math.min(0.5, Math.max(0, extend)), shape: shape as Shape | null, fill };
}

export const isNoOp = (e: PhotoEdit) =>
  e.rotate === 0 && e.crop.x === 0 && e.crop.y === 0 && e.crop.w === 1 && e.crop.h === 1 && e.extend === 0 && e.shape === null;

export function rotatedSize(w: number, h: number, rot: Rotation) {
  return rot === 90 || rot === 270 ? { rw: h, rh: w } : { rw: w, rh: h };
}

export type Layout = {
  rw: number;
  rh: number;
  crop: { left: number; top: number; width: number; height: number };
  pad: { top: number; right: number; bottom: number; left: number };
  outW: number;
  outH: number;
};

/** Pixel layout of an edit applied to a photo of srcW × srcH (before rotation). */
export function layout(srcW: number, srcH: number, e: PhotoEdit): Layout {
  const { rw, rh } = rotatedSize(srcW, srcH, e.rotate);
  const left = Math.min(rw - 1, Math.round(e.crop.x * rw));
  const top = Math.min(rh - 1, Math.round(e.crop.y * rh));
  const width = Math.max(1, Math.min(rw - left, Math.round(e.crop.w * rw)));
  const height = Math.max(1, Math.min(rh - top, Math.round(e.crop.h * rh)));
  const p = Math.round(Math.max(width, height) * e.extend);
  const pad = { top: p, right: p, bottom: p, left: p };
  let W = width + 2 * p;
  let H = height + 2 * p;
  if (e.shape) {
    const r = SHAPES[e.shape];
    if (W / H < r) {
      const extra = Math.round(H * r) - W;
      pad.left += Math.floor(extra / 2);
      pad.right += Math.ceil(extra / 2);
      W += extra;
    } else if (W / H > r) {
      const extra = Math.round(W / r) - H;
      pad.top += Math.floor(extra / 2);
      pad.bottom += Math.ceil(extra / 2);
      H += extra;
    }
  }
  return { rw, rh, crop: { left, top, width, height }, pad, outW: W, outH: H };
}

/**
 * Where a focus point (0–1 on the photo before the edit) lands after it. Null when the crop cut the subject out,
 * which means "centre" (the default) until the owner taps a new point.
 */
export function mapFocus(fx: number, fy: number, e: PhotoEdit, L: Layout): { x: number; y: number } | null {
  const [x, y] =
    e.rotate === 90 ? [1 - fy, fx] : e.rotate === 180 ? [1 - fx, 1 - fy] : e.rotate === 270 ? [fy, 1 - fx] : [fx, fy];
  const X = x * L.rw - L.crop.left;
  const Y = y * L.rh - L.crop.top;
  if (X < 0 || Y < 0 || X > L.crop.width || Y > L.crop.height) return null;
  const round = (v: number) => Math.round(clamp01(v) * 1000) / 1000;
  return { x: round((X + L.pad.left) / L.outW), y: round((Y + L.pad.top) / L.outH) };
}
