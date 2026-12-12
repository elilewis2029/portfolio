import type { Media } from "@/lib/types";

/**
 * Photo order set on Dec 2, 2026 (Eli: "make the photo order make sense"), applied once with the
 * "Apply photo order" button on /review. Each project lists its photos by file name (without ".webp"); the cover
 * always shows first and before/after photos always show last, whatever their place here. Photos not listed keep
 * their order after the listed ones. Only projects whose order was out of sequence are listed; every other project
 * already follows the order its photos were numbered in.
 */
export const PHOTO_ORDER: Record<string, string[]> = {
  // Build order. The "finished and running" shot sat in the middle of the build photos; it now ends them. The second
  // studio shot (same caption as the cover, without the glitter) goes last: probably one to remove.
  "portable-wii": [
    "1795923909486-0-portable-wii-studio-glitter", // cover
    "1791145683929-1-wii-2", // parts layout ("photo 2" in the write-up)
    "1791145684732-2-wii-3", // trim line ("photos 3–4")
    "1791145685328-3-wii-4", // trimmed board
    "1791573457092-1-new-05", // PMS-2 power board
    "1791575901003-1-black-shell-rot", // back shell, power boards and cells
    "1791573460059-3-new-01", // power wiring test-fit
    "1791573458934-2-new-04", // close-up of the solder joints
    "1791575899962-0-new-06-rot", // connecting mainboard and screen
    "1791573461067-4-new-03", // final wiring, ready to close
    "1791573453853-0-new-02", // finished and running
    "1795895846863-0-portable-wii-studio", // second studio shot
    "1791145682641-0-wii-1", // After: finished handheld
  ],
  // The dependency map had been slotted between the original layout and the eye-level views; the two layout views now
  // sit together (original, then eye level before and after), then the sequencing map, then the work itself.
  "shop-relayout-sequenced-to-avoid-a-shutdown": [
    "1791423404183-0-layout-main-floor-final", // cover
    "1791423404825-1-layout-main-floor-original",
    "1791423405450-2-layout-eye-level-original",
    "1791423406114-3-layout-eye-level-final",
    "1791427243886-0-sequencing-map",
    "1791427199252-0-hallway-cabinet-teardown",
    "1791423407174-4-back-room-before",
    "1791423408389-5-back-room-after",
    "1791423409508-6-plastics-corner-before",
    "1791423410576-7-flammables-cabinet-after",
    "1791427200969-1-container-plastics-shelves",
  ],
};

/** A photo matches a listed name as uploaded, or after an edit in the photo editor (<name>-e<time>.webp). */
export function matchesStem(m: Pick<Media, "path">, stem: string) {
  const base = m.path.split("/").pop() ?? "";
  return base === `${stem}.webp` || base.startsWith(`${stem}-e`);
}
