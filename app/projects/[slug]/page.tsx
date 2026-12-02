import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import Md from "@/components/Md";
import Lightbox from "@/components/Lightbox";
import OwnerToolbar from "@/components/owner/OwnerToolbar";
import ProjectEditor from "@/components/owner/ProjectEditor";
import { contactEmail, projectBySlug, publicUrl, seriesHref, seriesSiblings } from "@/lib/projects";
import { SeriesCrumb, SeriesPager } from "@/components/SeriesNav";
import { isOwner } from "@/lib/owner";
import { heroOf, type Media, projectColor } from "@/lib/types";
import StrengthTag from "@/components/StrengthTag";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ edit?: string; saved?: string; error?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await projectBySlug((await params).slug, await isOwner());
  if (!p) return {};
  return {
    title: p.title,
    description: p.tagline ?? p.summary ?? undefined,
    robots: p.status === "draft" ? { index: false } : undefined,
  };
}

function Figure({ m, sizes }: { m: Media; sizes: string }) {
  return (
    <figure className="avoid-break">
      <Lightbox src={publicUrl(m.original_path ?? m.path)} alt={m.caption || ""}>
        <span className="zoom block overflow-hidden bg-wash">
          <Image
            src={m.path}
            alt={m.caption || ""}
            width={m.width ?? 1600}
            height={m.height ?? 1200}
            sizes={sizes}
            className="h-auto w-full"
          />
        </span>
      </Lightbox>
      {m.caption && <figcaption className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">{m.caption}</figcaption>}
    </figure>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="label text-neutral-500">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

export default async function ProjectPage({ params, searchParams }: Props) {
  const [{ slug }, { edit, saved, error }, owner] = await Promise.all([params, searchParams, isOwner()]);
  const p = await projectBySlug(slug, owner);
  if (!p) notFound();
  const siblings = await seriesSiblings(p, owner);
  const editing = owner && edit === "1";

  const media = p.media ?? [];
  const hero = heroOf(p);
  const rest = media.filter((m) => m.id !== hero?.id);
  // A "hero" photo that is no longer the cover still belongs on the page, with the process photos.
  const process = rest.filter((m) => !m.kind || ["hero", "process", "cad", "drawing", "test", "failure"].includes(m.kind));
  const results = rest.filter((m) => m.kind === "before" || m.kind === "after");
  const links = Object.entries(p.links ?? {}).filter(([, url]) => typeof url === "string" && url);
  const email = contactEmail();

  const backHref = p.era === "archive" ? "/archive" : "/projects";
  const backLabel = p.era === "archive" ? "Archive" : "Projects";
  const i = siblings.findIndex((s) => s.id === p.id);

  return (
    <article className="mx-auto max-w-4xl">
      {/* Way back without the header tabs: a part of a series gets the Projects / series / part breadcrumb, any other page "← Projects". */}
      {siblings.length > 1 && !editing ? (
        <SeriesCrumb current={p} siblings={siblings} />
      ) : (
        <nav aria-label="Breadcrumb" className="no-print mb-3 text-sm">
          <Link href={backHref} className="inline-flex min-h-11 items-center gap-1 text-neutral-600 hover:text-accent dark:text-neutral-400">
            <span aria-hidden="true">←</span> {backLabel}
          </Link>
        </nav>
      )}
      {owner && <OwnerToolbar p={p} editing={editing} />}
      {owner && !editing && error && <p className="no-print mb-4 rounded-md border border-red-600/40 p-2 text-sm text-red-600">{error}</p>}

      {editing ? (
        <>
          <h1 className="mb-4 text-xl font-semibold">Edit project</h1>
          <ProjectEditor p={p} savedAt={saved} error={error} />
        </>
      ) : (
        <>
          <div className="print-only mb-3 text-xs">
            Eli Lewis · {email} · elilewisportfolio.info/projects/{p.slug}
            {siblings.length > 1 && (
              <> · Part {i + 1} of {siblings.length}, &ldquo;{p.series}&rdquo;: elilewisportfolio.info{seriesHref(p.series!)}</>
            )}
          </div>

          {/* 1. Title. The tagline and write-up follow the photos (Eli: photos come first when you click into a project). */}
          <header className="rise mb-5">
            <div className="flex flex-wrap items-center gap-3">
              {siblings.length > 1 && <span className="label bg-ink px-1.5 py-0.5 text-white">Part {siblings.findIndex((s) => s.id === p.id) + 1} of {siblings.length}</span>}
              <StrengthTag p={p} extra={[p.year]} />
            </div>
            <h1 className="mt-3 text-4xl font-semibold leading-[1.02] tracking-[-0.035em] sm:text-5xl">{p.title}</h1>
          </header>

          {/* 2. Photos: cover, then process photos, then before/after pairs */}
          {(hero || process.length > 0 || results.length > 0) && (
            <section aria-label="Photos" className="rise rise-2 mb-8 space-y-5">
              {hero && (
                <div className="print-hero">
                  <Lightbox src={publicUrl(hero.original_path ?? hero.path)} alt={hero.caption || p.title}>
                    <Image
                      src={hero.path}
                      alt={hero.caption || p.title}
                      width={hero.width ?? 1600}
                      height={hero.height ?? 1200}
                      priority
                      sizes="(min-width: 1024px) 896px, 100vw"
                      className="h-auto w-full bg-wash"
                    />
                  </Lightbox>
                  {hero.caption && <p className="mt-2 text-sm text-neutral-600">{hero.caption}</p>}
                </div>
              )}
              {process.length > 0 && (
                <div className="print-grid grid gap-5 sm:grid-cols-2">
                  {process.map((m, i) => (
                    <div key={m.id} className={process.length % 2 === 1 && i === 0 ? "sm:col-span-2" : ""}>
                      <Figure m={m} sizes={process.length % 2 === 1 && i === 0 ? "(min-width: 1024px) 896px, 100vw" : "(min-width: 1024px) 440px, 100vw"} />
                    </div>
                  ))}
                </div>
              )}
              {results.length > 0 && (
                <div className="print-grid grid gap-5 sm:grid-cols-2">
                  {results.map((m) => (
                    <div key={m.id} className="relative">
                      <span className="absolute left-3 top-3 z-10 rounded-md bg-neutral-900/80 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-white">
                        {m.kind === "before" ? "Before" : "After"}
                      </span>
                      <Figure m={m} sizes="(min-width: 1024px) 440px, 100vw" />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 3. Tagline + outcome summary */}
          {p.tagline && <p className="rise rise-3 mb-4 max-w-3xl text-lg font-medium leading-snug text-neutral-700 sm:text-xl">{p.tagline}</p>}
          {p.summary && <p className="rise rise-3 mb-6 max-w-3xl text-lg leading-relaxed sm:text-xl">{p.summary}</p>}

          {/* 4. Quick facts */}
          <dl className="avoid-break mb-10 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-ink py-5 sm:grid-cols-4">
            <Fact label="Role">
              {/* Badge and sentence are separate elements with a gap, so they never read as one word ("SoloI was…"). */}
              {p.role_kind ? <span className="chip">{p.role_kind === "team" ? "Team" : "Solo"}</span> : "—"}
              {p.role && <p className="mt-1.5 text-neutral-600 dark:text-neutral-400">{p.role}</p>}
            </Fact>
            <Fact label="Duration">{p.duration || "—"}</Fact>
            <Fact label="Tools">{p.tools.length ? p.tools.join(", ") : "—"}</Fact>
            <Fact label="Skills">{p.skills.length ? p.skills.join(", ") : "—"}</Fact>
          </dl>

          {/* 5. Goal & constraints */}
          {p.goal_constraints && (
            <section className="mb-8">
              <h2 className="mb-3 text-lg font-semibold tracking-[-0.01em]">Goal &amp; constraints</h2>
              <Md>{p.goal_constraints}</Md>
            </section>
          )}

          {/* 6. Process (its photos are in the photo block at the top) */}
          {p.process_md && (
            <section className="mb-8">
              <h2 className="mb-3 text-lg font-semibold tracking-[-0.01em]">Process</h2>
              <Md>{p.process_md}</Md>
            </section>
          )}

          {/* 7. Result: the metric (before/after photos are in the photo block at the top) */}
          {p.result_metric && (
            <section className="mb-8 border-t border-neutral-200 pt-8 dark:border-neutral-800">
              <h2 className="mb-3 text-lg font-semibold tracking-[-0.01em]">Result</h2>
              <p className="border-l-4 bg-wash px-4 py-3 text-xl font-semibold tracking-[-0.01em]" style={{ borderColor: projectColor(p) }}>
                {p.result_metric}
              </p>
            </section>
          )}

          {/* 8. Lessons & next steps */}
          {p.lesson && (
            <section className="mb-8">
              <h2 className="mb-3 text-lg font-semibold tracking-[-0.01em]">Lessons &amp; next steps</h2>
              <p>{p.lesson}</p>
            </section>
          )}

          {/* Optional free text (e.g. imported write-ups) */}
          {p.body_md && (
            <section className="mb-8">
              <h2 className="mb-3 text-lg font-semibold tracking-[-0.01em]">Notes</h2>
              <Md>{p.body_md}</Md>
            </section>
          )}

          {/* 9. Links */}
          {links.length > 0 && (
            <section className="mb-8">
              <h2 className="mb-3 text-lg font-semibold tracking-[-0.01em]">Links</h2>
              <ul className="flex flex-wrap gap-4">
                {links.map(([label, url]) => (
                  <li key={label}><a href={url} className="text-accent underline underline-offset-2">{label}</a></li>
                ))}
              </ul>
            </section>
          )}

          {siblings.length > 1 && <SeriesPager current={p} siblings={siblings} />}

          <p className="no-print mt-10 text-sm text-neutral-500">
            Print this page for a PDF copy (photos shrink to fit).
          </p>
          <p className="no-print mt-4 text-sm">
            <Link href={backHref} className="inline-flex min-h-11 items-center gap-1 text-accent hover:underline"><span aria-hidden="true">←</span> Back to {backLabel.toLowerCase()}</Link>
          </p>
        </>
      )}
    </article>
  );
}
