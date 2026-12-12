import FocusPicker from "./FocusPicker";
import { MEDIA_KINDS, STRENGTHS, STRENGTH_LABEL, heroOf, photoGroups, strengthsOf, type Project } from "@/lib/types";
import { HighlightTodo, TODO_RE, countTodos } from "@/components/Todo";
import { deleteMedia, moveMedia, setCover, setHover, undoMediaEdits, updateProject } from "@/app/review/actions";
import PhotoEditor from "./PhotoEditor";
import ConfirmSubmit from "./ConfirmSubmit";
import DraftForm from "./DraftForm";

function Field({ label, name, value, rows, hint, numeric }: { label: string; name: string; value: string | null | undefined; rows?: number; hint?: string; numeric?: boolean }) {
  const todo = !!value && new RegExp(TODO_RE.source, "i").test(value);
  const cls = `input ${todo ? "border-yellow-500 ring-2 ring-yellow-300/60" : ""}`;
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-neutral-500">
        {label} {hint && <span className="normal-case tracking-normal text-neutral-400">— {hint}</span>}
      </span>
      {rows ? (
        <textarea name={name} defaultValue={value ?? ""} rows={rows} className={cls} />
      ) : (
        <input name={name} defaultValue={value ?? ""} className={cls} inputMode={numeric ? "numeric" : undefined} />
      )}
    </label>
  );
}

/**
 * Inline editor for a project page (owner mode, ?edit=1): fields, then photos with kind/caption/order/cover.
 * One Save covers the fields and every photo's kind, caption and focus point; ↑ ↓, Make cover and Remove act at once.
 */
export default function ProjectEditor({ p, savedAt, error }: { p: Project; savedAt?: string; error?: string }) {
  const hero = heroOf(p);
  const textFields: [string, string | null][] = [
    ["Title", p.title], ["Tagline", p.tagline], ["Summary", p.summary], ["Role", p.role],
    ["Goal & constraints", p.goal_constraints], ["Process", p.process_md], ["Result", p.result_metric],
    ["Lessons & next steps", p.lesson], ["Notes", p.body_md],
  ];
  const todoFields = textFields.filter(([, v]) => v && new RegExp(TODO_RE.source, "i").test(v));
  const nTodo = countTodos(...textFields.map(([, v]) => v));
  const back = `/projects/${p.slug}?edit=1`;
  const linksText = Object.entries(p.links ?? {}).map(([k, v]) => `${k} | ${v}`).join("\n");

  return (
    <div className="no-print">
      {error && <p className="mb-4 rounded-md border border-red-600/40 p-2 text-sm text-red-600">{error}</p>}

      {p.intake_note && (
        <p className="mb-4 rounded-md bg-neutral-100 p-3 text-sm dark:bg-neutral-900">
          <span className="text-neutral-500">Your note: </span>{p.intake_note}
        </p>
      )}

      {nTodo > 0 && (
        <section className="mb-6 rounded-lg border border-yellow-500/60 p-3 text-sm">
          <p className="mb-2 font-medium">{nTodo} TODO{nTodo > 1 ? "s" : ""} to fill before publishing</p>
          <ul className="space-y-1">
            {todoFields.map(([label, v]) => (
              <li key={label}><span className="text-neutral-500">{label}:</span> <HighlightTodo text={v!} /></li>
            ))}
          </ul>
        </section>
      )}

      <DraftForm
        id="project-form"
        draftKey={`project:${p.id}`}
        version={p.updated_at}
        savedAt={savedAt}
        error={error}
        action={updateProject.bind(null, p.id)}
        className="space-y-4"
        after={<Photos p={p} heroId={hero?.id} />}
      >
        <input type="hidden" name="return_to" value={back} />
        <Field label="Title" name="title" value={p.title} hint="impact-style, 2–7 words" />
        <Field label="Tagline" name="tagline" value={p.tagline} hint="names the skill or process" />
        <Field label="Summary" name="summary" value={p.summary} rows={3} hint="2 sentences: what, how it performed, your part" />
        {/* Two selects rather than checkboxes: the order matters (the main strength sets the colour), and selects
            keep their value in the unsaved-draft store, which checkboxes don't. */}
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-neutral-500">Main strength</span>
            <select name="strength_1" defaultValue={strengthsOf(p)[0] ?? ""} className="input">
              <option value="">—</option>
              {STRENGTHS.map((c) => <option key={c} value={c}>{STRENGTH_LABEL[c]}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-neutral-500">Second strength</span>
            <select name="strength_2" defaultValue={strengthsOf(p)[1] ?? ""} className="input" aria-describedby="strength-hint">
              <option value="">None</option>
              {STRENGTHS.map((c) => <option key={c} value={c}>{STRENGTH_LABEL[c]}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-neutral-500">Solo / team</span>
            <select name="role_kind" defaultValue={p.role_kind ?? ""} className="input">
              <option value="">—</option><option value="solo">Solo</option><option value="team">Team</option>
            </select>
          </label>
        </div>
        <p id="strength-hint" className="-mt-2 text-xs text-neutral-500">Only add a second strength if the project really shows it. Teaching &amp; communication is for teaching roles, or work that depended on presenting it.</p>
        <Field label="Role" name="role" value={p.role} hint="“I was responsible for…”" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Year" name="year" value={p.year?.toString()} numeric />
          <Field label="Duration" name="duration" value={p.duration} />
          <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-neutral-500">Section</span>
            <select name="era" defaultValue={p.era} className="input">
              <option value="current">Projects</option><option value="archive">Archive</option>
            </select>
          </label>
        </div>
        <Field label="Goal & constraints" name="goal_constraints" value={p.goal_constraints} rows={3} hint="markdown bullets" />
        <Field label="Process" name="process_md" value={p.process_md} rows={6} hint="3–5 markdown bullets" />
        <Field label="Result" name="result_metric" value={p.result_metric} hint="one real number with units" />
        <Field label="Lessons & next steps" name="lesson" value={p.lesson} />
        <Field label="Tools" name="tools" value={p.tools.join(", ")} hint="comma-separated" />
        <Field label="Skills" name="skills" value={p.skills.join(", ")} hint="comma-separated" />
        <Field label="Audience" name="audience" value={p.audience.join(", ")} hint="pd, mech, mfg" />
        <Field label="Links" name="links" value={linksText} rows={2} hint="one per line: Label | https://…" />
        <Field label="Notes" name="body_md" value={p.body_md} rows={4} hint="optional free text" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Series" name="series" value={p.series} hint="same name on each related page; they share one card on /projects" />
          <Field label="Series order" name="series_order" value={p.series_order?.toString()} hint="1 = lead page" numeric />
        </div>
        <Field label="Slug" name="slug" value={p.slug} hint="URL: /projects/…" />
      </DraftForm>
    </div>
  );
}

/** Photo rows. Kind and caption belong to the project form (saved by its Save); the buttons act immediately. */
function Photos({ p, heroId }: { p: Project; heroId?: string }) {
  // Listed in the order the page shows them (cover, process photos, before/after photos). The arrows move a photo
  // within its group; the cover is changed with Make cover, and a photo's kind decides its group.
  const { hero, process, results } = photoGroups(p);
  const order = [...(hero ? [hero] : []), ...process, ...results];
  const canMove = (id: string, dir: -1 | 1) =>
    [process, results].some((g) => {
      const i = g.findIndex((m) => m.id === id);
      return i >= 0 && i + dir >= 0 && i + dir < g.length;
    });
  return (
    <>
      <h2 className="mb-1 mt-10 font-semibold">Photos ({p.media?.length ?? 0})</h2>
      <p className="mb-3 text-sm text-neutral-500">Kind, caption and focus are saved with <strong>Save</strong>. The arrows, Make cover, Show on hover and Remove apply straight away. &ldquo;Show on hover&rdquo; fades that photo in over the cover on project cards, e.g. a render as the cover and the real build on hover. Tap a thumbnail where the subject is to set its focus: cards and home rows crop around that point, and the cover and hover photos show the crop below the thumbnail. <strong>Edit photo</strong> crops, rotates or adds margin to a photo and saves straight away; <strong>Undo edits</strong> puts back the photo as it was. Photos are listed in the order the page shows them: the cover first, then the other photos, then before/after photos; the arrows move a photo within its group.</p>
      <ul className="space-y-4">
        {order.map((m) => (
          <li key={m.id} className="flex gap-3 border-b border-neutral-200 pb-4 dark:border-neutral-800">
            <FocusPicker key={m.path} m={m} preview={heroId === m.id || p.hover_media === m.id}>
              {heroId === m.id && <span className="absolute left-1 top-1 on-accent rounded bg-accent px-1 text-[10px] text-white">cover</span>}
              {p.hover_media === m.id && <span className="absolute bottom-1 left-1 bg-ink px-1 text-[10px] text-white">hover</span>}
            </FocusPicker>
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap gap-2">
                <select form="project-form" name={`media_kind:${m.id}`} defaultValue={m.kind ?? ""} aria-label="Photo kind" className="input w-auto">
                  <option value="">(untyped)</option>
                  {MEDIA_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
                <input form="project-form" name={`media_caption:${m.id}`} defaultValue={m.caption ?? ""} placeholder="caption" aria-label="Caption" className="input min-w-0 flex-1" />
              </div>
              <div className="flex flex-wrap gap-2">
                <form action={moveMedia.bind(null, p.id, m.id, -1)}><button className="btn" disabled={!canMove(m.id, -1)} aria-label="Move up">↑</button></form>
                <form action={moveMedia.bind(null, p.id, m.id, 1)}><button className="btn" disabled={!canMove(m.id, 1)} aria-label="Move down">↓</button></form>
                {heroId !== m.id && <form action={setCover.bind(null, p.id, m.id)}><button className="btn">Make cover</button></form>}
                {heroId !== m.id && (p.hover_media === m.id
                  ? <form action={setHover.bind(null, p.id, null)}><button className="btn">Stop showing on hover</button></form>
                  : <form action={setHover.bind(null, p.id, m.id)}><button className="btn">Show on hover</button></form>)}
                <PhotoEditor projectId={p.id} m={m} />
                {/-e\d+\.webp$/.test(m.path) && (
                  <form action={undoMediaEdits.bind(null, p.id, m.id)}>
                    <ConfirmSubmit message="Put this photo back as it was before any edits? Its focus point goes back to centre." className="btn">Undo edits</ConfirmSubmit>
                  </form>
                )}
                <form action={deleteMedia.bind(null, p.id, m.id)}>
                  <ConfirmSubmit message="Remove this photo?" className="btn text-red-600">Remove</ConfirmSubmit>
                </form>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-neutral-500">
        To add photos, use <strong>Add photos</strong> at the top of this page. They land at the end as process photos.
      </p>
    </>
  );
}
