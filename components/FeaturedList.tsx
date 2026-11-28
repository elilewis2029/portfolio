import Image from "next/image";
import Link from "next/link";
import StrengthTag from "./StrengthTag";
import HoverPhoto from "./HoverPhoto";
import { heroOf, hoverOf, projectBar, projectColor, type Project } from "@/lib/types";
import { focusStyle } from "@/lib/focus";

/**
 * Selected work on the home page: a dark band, every project given the same row (same photo size,
 * same text slots, same number style), so none outranks another. Rows alternate photo left / right. Deliberately unlike the light
 * /projects grid: rows, an index number and the outcome line read as a curated set, not a catalogue.
 */
/** The photo takes 8 of 12 columns from lg up (7 of 12 on tablets, edge to edge on phones), inside the band's 100rem content width. */
const SIZES = "(min-width: 1600px) 1040px, (min-width: 1024px) 64vw, (min-width: 640px) 56vw, 100vw";

export default function FeaturedList({ projects }: { projects: Project[] }) {
  return (
    <ol className="divide-y divide-white/15 border-y border-white/15">
      {projects.map((p, i) => (
        <li key={p.id}>
          <FeaturedRow p={p} n={i + 1} priority={i < 2} />
        </li>
      ))}
    </ol>
  );
}

function FeaturedRow({ p, n, priority }: { p: Project; n: number; priority: boolean }) {
  const hero = heroOf(p);
  const hover = hoverOf(p);
  const color = projectColor(p);
  const flip = n % 2 === 0; // even rows put the photo on the right, so the list alternates
  const meta = [p.year, p.role_kind === "team" ? "Team" : p.role_kind === "solo" ? "Solo" : null];
  return (
    <Link href={`/projects/${p.slug}`} className="group grid gap-4 py-5 sm:grid-cols-12 sm:gap-8 sm:py-6 lg:gap-10">
      <div className={`zoom photo-hover relative -mx-4 aspect-[4/3] overflow-hidden bg-neutral-800 sm:mx-0 sm:col-span-7 lg:col-span-8 ${flip ? "sm:order-2" : ""}`}>
        {hero ? (
          <Image
            src={hero.path}
            alt={hero.caption || p.title}
            fill
            priority={priority}
            sizes={SIZES}
            className="object-cover"
            style={focusStyle(hero, 4 / 3)}
          />
        ) : (
          <div className="label flex h-full items-center justify-center text-neutral-500">No photo yet</div>
        )}
        {hover && <HoverPhoto m={hover} aspect={4 / 3} sizes={SIZES} />}
        <span aria-hidden="true" className={`absolute inset-y-0 left-0 z-10 w-1.5 ${flip ? "sm:left-auto sm:right-0" : ""}`} style={{ background: projectBar(p, "to bottom") }} />
      </div>
      <div className={`flex flex-col sm:col-span-5 sm:py-1 lg:col-span-4 ${flip ? "sm:order-1" : ""}`}>
        <div className="flex items-baseline gap-4">
          <span className="font-mono text-sm text-neutral-500">{String(n).padStart(2, "0")}</span>
          <StrengthTag p={p} extra={meta} tone="text-neutral-400" />
        </div>
        <h3 className="mt-4 text-2xl font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[28px]">{p.title}</h3>
        {p.tagline && <p className="mt-3 line-clamp-3 text-[15px] leading-relaxed text-neutral-300">{p.tagline}</p>}
        {p.result_metric && (
          <p className="mt-5 border-l-2 pl-3 text-[15px] text-white" style={{ borderColor: color }}>
            {/* The space keeps the label and the metric apart in copied text and reader views ("Result 0 mm", not "Result0 mm"). */}
            <span className="label block text-neutral-500">Result</span>{" "}
            {p.result_metric}
          </p>
        )}
        <span className="label mt-6 inline-flex items-center gap-2 text-white sm:mt-auto sm:pt-6">
          View project
          <span aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none">→</span>
        </span>
      </div>
    </Link>
  );
}
