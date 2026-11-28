/**
 * Focus points: each photo can say where its subject sits (focus_x / focus_y, 0–1 from the top-left; null = centre).
 * A cropped view (object-fit: cover) then slides its crop window to centre on that point as far as the image allows,
 * so a render and the real build line up on a card, whatever the frame's shape. Shared by the pages, the share image
 * and the editor's live preview, so all three crop the same way.
 */
type Focusable = { width?: number | null; height?: number | null; focus_x?: number | null; focus_y?: number | null };

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Where the visible window starts along one axis, as a fraction of the overflow (what object-position takes). */
function along(focus: number, visible: number) {
  return visible >= 1 ? 0.5 : clamp((focus - visible / 2) / (1 - visible));
}

/** Fractions of the image's width and height that a frame of aspect `box` (width / height) shows. */
function visibleFractions(imgAspect: number, box: number) {
  return imgAspect > box ? { x: box / imgAspect, y: 1 } : { x: 1, y: imgAspect / box };
}

/** CSS object-position for this photo in a frame of aspect `box`; undefined when there is no focus point (= centre). */
export function objectPosition(m: Focusable | undefined, box: number): string | undefined {
  if (!m || (m.focus_x == null && m.focus_y == null)) return undefined;
  const fx = m.focus_x ?? 0.5;
  const fy = m.focus_y ?? 0.5;
  // Without stored dimensions the best guess is to treat the focus point as the position itself.
  if (!m.width || !m.height) return `${(fx * 100).toFixed(1)}% ${(fy * 100).toFixed(1)}%`;
  const vis = visibleFractions(m.width / m.height, box);
  return `${(along(fx, vis.x) * 100).toFixed(1)}% ${(along(fy, vis.y) * 100).toFixed(1)}%`;
}

/** The same crop in pixels, for server-side cropping (share images). */
export function cropRect(width: number, height: number, box: number, fx = 0.5, fy = 0.5) {
  const vis = visibleFractions(width / height, box);
  const w = Math.round(width * vis.x);
  const h = Math.round(height * vis.y);
  return {
    left: Math.round(along(fx, vis.x) * (width - w)),
    top: Math.round(along(fy, vis.y) * (height - h)),
    width: w,
    height: h,
  };
}

/** Inline style for a cropped <Image>; spreads to nothing when the photo has no focus point. */
export function focusStyle(m: Focusable | undefined, box: number) {
  const pos = objectPosition(m, box);
  return pos ? { objectPosition: pos } : undefined;
}
