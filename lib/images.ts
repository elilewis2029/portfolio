import "server-only";
import sharp, { type Sharp } from "sharp";
import exifr from "exifr";
import { layout, type PhotoEdit } from "@/lib/photo-edit";

export type Processed = {
  webp: Buffer;
  width: number;
  height: number;
  takenAt: Date | null;
  forModel: string; // base64 jpeg, 1024px long edge
};

/** Original -> 1600px webp for the site, 1024px jpeg for the model, EXIF date. */
export async function processImage(original: Buffer): Promise<Processed> {
  let takenAt: Date | null = null;
  try {
    const exif = await exifr.parse(original, ["DateTimeOriginal", "CreateDate"]);
    const d = exif?.DateTimeOriginal ?? exif?.CreateDate;
    if (d instanceof Date && !isNaN(+d)) takenAt = d;
  } catch {
    // no EXIF
  }
  const base = sharp(original, { failOn: "none" }).rotate(); // honour EXIF orientation
  const { data: webp, info } = await base.clone()
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  const forModel = await base.clone()
    .resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
  return { webp, width: info.width, height: info.height, takenAt, forModel: forModel.toString("base64") };
}

/** The site's stored size and format: at most 1600 px on the long side, webp q82. */
export async function toSiteWebp(input: Buffer | Sharp) {
  const img = Buffer.isBuffer(input) ? sharp(input, { failOn: "none" }) : input;
  const { data, info } = await img
    .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { webp: data, width: info.width, height: info.height };
}

/**
 * The owner's photo editor (lib/photo-edit.ts): rotate, crop, then extend the edges with a colour or a blurred copy
 * of the photo. Works losslessly (PNG) between steps and encodes the site webp once at the end.
 */
export async function editImage(src: Buffer, e: PhotoEdit) {
  const upright = await sharp(src, { failOn: "none" }).rotate().png().toBuffer({ resolveWithObject: true });
  const L = layout(upright.info.width, upright.info.height, e);
  const rotated = e.rotate ? await sharp(upright.data).rotate(e.rotate).png().toBuffer() : upright.data;
  const cropped = await sharp(rotated).extract(L.crop).png().toBuffer();
  const { top, right, bottom, left } = L.pad;
  let out: Sharp;
  if (top + right + bottom + left === 0) {
    out = sharp(cropped);
  } else if (e.fill === "blur") {
    const sigma = Math.min(200, Math.max(1, Math.max(L.outW, L.outH) / 40));
    const bg = await sharp(cropped).resize(L.outW, L.outH, { fit: "cover" }).blur(sigma).png().toBuffer();
    out = sharp(await sharp(bg).composite([{ input: cropped, left, top }]).png().toBuffer());
  } else {
    const hex = e.fill.slice(1);
    const background = { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16), alpha: 1 };
    out = sharp(cropped).extend({ top, right, bottom, left, background });
  }
  return { ...(await toSiteWebp(out)), layout: L };
}
