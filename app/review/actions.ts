"use server";
import { revalidatePath } from "next/cache";
import sharp from "sharp";
import { redirect } from "next/navigation";
import { adminDb } from "@/lib/supabase";
import { requireOwner } from "@/lib/owner";
import { allProjectsAdmin, projectByIdAdmin } from "@/lib/projects";
import { PHOTO_ORDER, matchesStem } from "@/content/photo-order";
import { MEDIA_KINDS, STRENGTHS, isFeatureReady, pageOrder, photoGroups, type Media, type MediaKind, type Strength } from "@/lib/types";
import { slugify } from "@/lib/slug";
import { editImage, processImage } from "@/lib/images";
import { cleanEdit, isNoOp, mapFocus } from "@/lib/photo-edit";

function refresh(slug?: string) {
  revalidatePath("/", "layout");
  revalidatePath("/review");
  if (slug) revalidatePath(`/projects/${slug}`);
}

const text = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v ? v : null;
};
const list = (f: FormData, k: string) =>
  [...new Set(String(f.get(k) ?? "").split(",").map((s) => s.trim().toLowerCase().replace(/\s+/g, "-")).filter(Boolean))];

// Where to come back to after signing in again, so a Save from a stale tab lands back in the editor.
const returnTo = (f: FormData) => {
  const v = String(f.get("return_to") ?? "");
  return v.startsWith("/") && !v.startsWith("//") ? v : "/";
};

export async function updateProject(id: string, f: FormData) {
  await requireOwner(returnTo(f));
  const strengths = [...new Set([f.get("strength_1"), f.get("strength_2")].map(String))]
    .filter((x): x is Strength => (STRENGTHS as readonly string[]).includes(x));
  const roleKind = String(f.get("role_kind"));
  const yearStr = String(f.get("year") ?? "").trim();
  const links: Record<string, string> = {};
  String(f.get("links") ?? "").split("\n").forEach((line) => {
    const [label, url] = line.split("|").map((s) => s.trim());
    if (label && url) links[label] = url;
  });
  const db = adminDb();
  let slug = slugify(String(f.get("slug") ?? "")) || undefined;
  // A URL another project already uses: save everything else and say so, instead of failing the whole Save.
  let warning: string | null = null;
  if (slug) {
    const { data: taken } = await db.from("projects").select("id").eq("slug", slug).neq("id", id).maybeSingle();
    if (taken) {
      warning = `The URL /projects/${slug} is already used by another project, so the URL was not changed. Everything else was saved.`;
      slug = undefined;
    }
  }
  const fields = {
    title: text(f, "title") ?? "Untitled",
    ...(slug ? { slug } : {}),
    tagline: text(f, "tagline"),
    summary: text(f, "summary"),
    strengths,
    role_kind: roleKind === "solo" || roleKind === "team" ? roleKind : null,
    role: text(f, "role"),
    duration: text(f, "duration"),
    year: /^\d{4}$/.test(yearStr) ? Number(yearStr) : null,
    era: f.get("era") === "archive" ? "archive" : "current",
    goal_constraints: text(f, "goal_constraints"),
    process_md: text(f, "process_md"),
    result_metric: text(f, "result_metric"),
    lesson: text(f, "lesson"),
    body_md: text(f, "body_md"),
    tools: list(f, "tools"),
    skills: list(f, "skills"),
    audience: list(f, "audience").filter((a) => ["pd", "mech", "mfg"].includes(a)),
    links,
  };
  const seriesFields = {
    series: text(f, "series"),
    series_order: /^\d+$/.test(String(f.get("series_order") ?? "").trim()) ? Number(f.get("series_order")) : null,
  };
  // Series columns arrive with migration 0003; on a database without them, save everything else.
  let { error } = await db.from("projects").update({ ...fields, ...seriesFields }).eq("id", id);
  if (error && /series/.test(error.message)) ({ error } = await db.from("projects").update(fields).eq("id", id));
  if (error) {
    const cur = await projectByIdAdmin(id);
    redirect(`/projects/${cur?.slug}?edit=1&error=${encodeURIComponent(`Not saved: ${error.message}`)}`);
  }
  // Photo kinds, captions and focus points are fields of the same form (media_kind:<id>, media_caption:<id>,
  // media_focus:<id> as "x,y" in 0–1, empty = centre).
  const mediaIds = [...f.keys()].filter((k) => k.startsWith("media_kind:")).map((k) => k.slice("media_kind:".length));
  await Promise.all(mediaIds.map((mid) => {
    const kind = String(f.get(`media_kind:${mid}`));
    return db.from("media").update({
      kind: MEDIA_KINDS.includes(kind as MediaKind) ? kind : null,
      caption: text(f, `media_caption:${mid}`),
      ...focusFields(f.get(`media_focus:${mid}`)),
    }).eq("id", mid).eq("project_id", id);
  }));
  const p = await projectByIdAdmin(id);
  // Losing the last process photo also loses featured status.
  if (p?.featured && !isFeatureReady(p)) await db.from("projects").update({ featured: false }).eq("id", id);
  refresh(p?.slug);
  // `saved` is a fresh value on every Save, so the editor knows this Save (not an earlier one) went through.
  const extra = warning ? `&error=${encodeURIComponent(warning)}` : "";
  redirect(`/projects/${p?.slug ?? slug}?edit=1&saved=${Date.now()}${extra}`);
}

export async function setStatus(id: string, status: "draft" | "published") {
  await requireOwner();
  const update: Record<string, unknown> = { status };
  if (status === "draft") update.featured = false;
  await adminDb().from("projects").update(update).eq("id", id);
  const p = await projectByIdAdmin(id);
  refresh(p?.slug);
}

export async function setFeatured(id: string, featured: boolean) {
  await requireOwner();
  const db = adminDb();
  if (featured) {
    const p = await projectByIdAdmin(id);
    const fail = (msg: string) => redirect(`/projects/${p?.slug}?error=${encodeURIComponent(msg)}`);
    if (!p) redirect("/review");
    if (!isFeatureReady(p)) fail("Needs a process, CAD or drawing photo before it can be featured.");
    if (p.status !== "published") fail("Publish it first.");
    const { count } = await db.from("projects").select("id", { count: "exact", head: true }).eq("featured", true).neq("id", id);
    if ((count ?? 0) >= 5) fail("Five projects are already featured. Unfeature one first.");
  }
  await db.from("projects").update({ featured }).eq("id", id);
  refresh();
}

export async function deleteProject(id: string) {
  await requireOwner();
  const db = adminDb();
  const p = await projectByIdAdmin(id);
  if (p?.media?.length) {
    const paths = p.media.flatMap((m) => [m.path, m.original_path].filter((x): x is string => !!x));
    await db.storage.from("portfolio").remove(paths);
  }
  await db.from("projects").delete().eq("id", id);
  refresh(p?.slug);
  redirect(`/review?deleted=${encodeURIComponent(p?.title ?? "")}`);
}

export async function moveMedia(projectId: string, mediaId: string, dir: -1 | 1) {
  await requireOwner();
  const p = await projectByIdAdmin(projectId);
  if (!p) return;
  // Arrows move a photo within its group as the page shows it (process photos, or before/after photos); the cover
  // stays first. Every photo is then renumbered in page order, so no two share a number.
  const { hero, process, results } = photoGroups(p);
  const group = process.some((m) => m.id === mediaId) ? process : results;
  const i = group.findIndex((m) => m.id === mediaId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= group.length) return;
  [group[i], group[j]] = [group[j], group[i]];
  await renumber([...(hero ? [hero] : []), ...process, ...results]);
  refresh(p.slug);
}

/** Write sort = 0, 1, 2 … in the given order, touching only rows whose number changes. */
async function renumber(ordered: Media[]) {
  const db = adminDb();
  await Promise.all(ordered.map((m, k) => (m.sort === k ? null : db.from("media").update({ sort: k }).eq("id", m.id))));
}

/**
 * One-time fix (Dec 2, 2026): put each project's photos in the order set in content/photo-order.ts, then renumber
 * every other project's photos in the order its page already shows them (no visible change; it removes tied numbers
 * so the owner's arrows and the page agree). Only sort numbers change: no photo, caption, kind, cover or hover.
 */
export async function applyPhotoOrder() {
  await requireOwner("/review");
  const all = await allProjectsAdmin();
  let moved = 0;
  for (const p of all) {
    const order = pageOrder(p);
    const plan = PHOTO_ORDER[p.slug];
    if (plan) {
      const pos = (m: Media) => {
        const k = plan.findIndex((stem) => matchesStem(m, stem));
        return k < 0 ? plan.length : k;
      };
      // Stable: photos the plan doesn't name keep their place after the named ones.
      const planned = order.map((m, i) => ({ m, i })).sort((a, b) => pos(a.m) - pos(b.m) || a.i - b.i).map((x) => x.m);
      // pageOrder again, so the cover stays first and before/after photos stay last, as on the page.
      const fixed = pageOrder({ ...p, media: planned.map((m, k) => ({ ...m, sort: k })) });
      if (fixed.some((m, k) => m.id !== order[k]?.id)) moved++;
      const dbSort = new Map(order.map((m) => [m.id, m.sort]));
      await renumber(fixed.map((m) => ({ ...m, sort: dbSort.get(m.id)! })));
    } else {
      await renumber(order);
    }
  }
  refresh();
  for (const p of all) revalidatePath(`/projects/${p.slug}`);
  redirect(`/review?ordered=${moved}`);
}

export async function setCover(projectId: string, mediaId: string) {
  await requireOwner();
  const db = adminDb();
  await db.from("projects").update({ cover_media: mediaId }).eq("id", projectId);
  // The old cover was usually typed "hero"; left that way it would vanish from the page (only the cover shows as hero).
  await db.from("media").update({ kind: "process" }).eq("project_id", projectId).eq("kind", "hero").neq("id", mediaId);
  const p = await projectByIdAdmin(projectId);
  refresh(p?.slug);
}

/** Pick (or clear, with null) the photo that fades in over the cover on hover. */
export async function setHover(projectId: string, mediaId: string | null) {
  await requireOwner();
  await adminDb().from("projects").update({ hover_media: mediaId }).eq("id", projectId);
  const p = await projectByIdAdmin(projectId);
  refresh(p?.slug);
}

export async function deleteMedia(projectId: string, mediaId: string) {
  await requireOwner();
  const db = adminDb();
  const { data: m } = await db.from("media").select("path, original_path").eq("id", mediaId).eq("project_id", projectId).maybeSingle();
  if (m) await db.storage.from("portfolio").remove([...new Set([m.path, m.original_path, ...(await editVersions(m.path))])].filter((x): x is string => !!x));
  await db.from("media").delete().eq("id", mediaId).eq("project_id", projectId);
  await db.from("projects").update({ cover_media: null }).eq("id", projectId).eq("cover_media", mediaId);
  await db.from("projects").update({ hover_media: null }).eq("id", projectId).eq("hover_media", mediaId);
  const p = await projectByIdAdmin(projectId);
  if (p?.featured && !isFeatureReady(p)) await db.from("projects").update({ featured: false }).eq("id", projectId);
  refresh(p?.slug);
}

// Edited photos are saved next to the one they came from as `<stem>-e<time>.webp`; `<stem>.webp` (the photo as it
// was before any edit) is never overwritten, so "Undo edits" can put it back.
const EDITED = /-e\d+\.webp$/;
const stemOf = (path: string) => path.replace(EDITED, "").replace(/\.[^./]+$/, "");

/** Every saved version of a photo (the pre-edit file and each edit), for removing them all with the photo. */
async function editVersions(path: string): Promise<string[]> {
  const stem = stemOf(path);
  const slash = stem.lastIndexOf("/");
  const [dir, name] = [stem.slice(0, slash), stem.slice(slash + 1)];
  const { data } = await adminDb().storage.from("portfolio").list(dir, { limit: 1000, search: name });
  const mine = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(-e\\d+)?\\.webp$`);
  return (data ?? []).filter((f) => mine.test(f.name)).map((f) => `${dir}/${f.name}`);
}

export type EditResult = { ok: true } | { ok: false; error: string };

/**
 * Owner photo editor: crop / rotate / extend one photo and save it over the same media row, so its caption, kind,
 * order and cover/hover links stay. The result is a new file (a new URL, so no cached copy shows the old photo);
 * the file it replaced stays in the bucket. The focus point moves with the photo, or resets to centre if the crop cut
 * it out.
 */
export async function editMedia(projectId: string, mediaId: string, raw: unknown): Promise<EditResult> {
  await requireOwner();
  const edit = cleanEdit(raw);
  if (!edit) return { ok: false, error: "That edit didn't make sense. Close the editor and try again." };
  if (isNoOp(edit)) return { ok: true };
  const db = adminDb();
  const storage = db.storage.from("portfolio");
  const { data: m } = await db.from("media").select("path, focus_x, focus_y").eq("id", mediaId).eq("project_id", projectId).maybeSingle();
  if (!m) return { ok: false, error: "Photo not found. It may have been removed." };
  try {
    const { data, error } = await storage.download(m.path);
    if (error || !data) throw new Error(`Couldn't read the photo: ${error?.message ?? "no data"}`);
    const img = await editImage(Buffer.from(await data.arrayBuffer()), edit);
    const path = `${stemOf(m.path)}-e${Date.now()}.webp`;
    const up = await storage.upload(path, img.webp, { contentType: "image/webp", upsert: false });
    if (up.error) throw new Error(up.error.message);
    const hadFocus = m.focus_x != null || m.focus_y != null;
    const focus = hadFocus ? mapFocus(m.focus_x ?? 0.5, m.focus_y ?? 0.5, edit, img.layout) : null;
    const { error: upd } = await db.from("media")
      .update({ path, width: img.width, height: img.height, focus_x: focus?.x ?? null, focus_y: focus?.y ?? null })
      .eq("id", mediaId);
    if (upd) {
      await storage.remove([path]);
      throw new Error(upd.message);
    }
    await touchProject(projectId);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Saving the edit failed." };
  }
}

/** Puts back the photo as it was before any edit (`<stem>.webp`). Its focus point goes back to centre. */
export async function undoMediaEdits(projectId: string, mediaId: string) {
  await requireOwner();
  const db = adminDb();
  const { data: m } = await db.from("media").select("path").eq("id", mediaId).eq("project_id", projectId).maybeSingle();
  if (!m || !EDITED.test(m.path)) return;
  const path = `${stemOf(m.path)}.webp`;
  const { data } = await db.storage.from("portfolio").download(path);
  if (!data) return;
  const meta = await sharp(Buffer.from(await data.arrayBuffer())).metadata();
  await db.from("media").update({ path, width: meta.width ?? null, height: meta.height ?? null, focus_x: null, focus_y: null }).eq("id", mediaId);
  await touchProject(projectId);
}

// The editor's unsaved-edits store is versioned by projects.updated_at; bumping it makes the editor re-read the
// saved values (the photo's new focus point) after a photo edit.
async function touchProject(projectId: string) {
  await adminDb().from("projects").update({ updated_at: new Date().toISOString() }).eq("id", projectId);
  const p = await projectByIdAdmin(projectId);
  refresh(p?.slug);
}

/** Photos uploaded straight from a project page (after prepareUploads): 1600px webp, appended after the last photo. */
export async function addPhotos(id: string, batch: string, paths: string[]): Promise<{ ok: true; added: number } | { ok: false; error: string }> {
  await requireOwner();
  const db = adminDb();
  const storage = db.storage.from("portfolio");
  const p = await projectByIdAdmin(id);
  if (!p) return { ok: false, error: "Project not found." };
  const mine = paths.filter((path) => path.startsWith(`inbox/${batch}/`)).slice(0, 12);
  if (mine.length === 0) return { ok: false, error: "No photos uploaded." };
  try {
    const processed = await Promise.all(
      mine.map(async (path) => {
        const { data, error } = await storage.download(path);
        if (error || !data) throw new Error(`Download failed for ${path}: ${error?.message}`);
        const img = await processImage(Buffer.from(await data.arrayBuffer()));
        const webpPath = path.replace(/\.[^./]+$/, "") + ".webp";
        const up = await storage.upload(webpPath, img.webp, { contentType: "image/webp", upsert: true });
        if (up.error) throw new Error(up.error.message);
        return { ...img, path: webpPath, original: path };
      }),
    );
    const start = Math.max(-1, ...(p.media ?? []).map((m) => m.sort)) + 1;
    const { data: rows, error } = await db.from("media").insert(
      processed.map((img, i) => ({
        project_id: id, path: img.path, original_path: img.original, width: img.width, height: img.height,
        taken_at: img.takenAt?.toISOString() ?? null, kind: "process", caption: null, sort: start + i,
      })),
    ).select("id");
    if (error) throw new Error(error.message);
    // A project with no photos yet gets its first upload as the cover.
    if (!p.cover_media && rows?.[0]) {
      await db.from("media").update({ kind: "hero" }).eq("id", rows[0].id);
      await db.from("projects").update({ cover_media: rows[0].id }).eq("id", id);
    }
    refresh(p.slug);
    return { ok: true, added: processed.length };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Upload failed" };
  }
}

/** "x,y" (0–1) from the editor's focus picker → columns; empty → centre (nulls); absent or malformed → untouched. */
function focusFields(v: FormDataEntryValue | null): { focus_x?: number | null; focus_y?: number | null } {
  if (v === null) return {};
  const s = String(v).trim();
  if (!s) return { focus_x: null, focus_y: null };
  const m = /^(\d*\.?\d+),(\d*\.?\d+)$/.exec(s);
  if (!m) return {};
  const [x, y] = [Number(m[1]), Number(m[2])];
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { focus_x: x, focus_y: y } : {};
}
