import ProjectGrid from "@/components/ProjectGrid";
import { listProjects } from "@/lib/projects";
import { isOwner } from "@/lib/owner";

export const metadata = { title: "Projects" };

export default async function Projects({ searchParams }: { searchParams: Promise<{ skill?: string; strength?: string }> }) {
  const { skill, strength } = await searchParams;
  const owner = await isOwner();
  // Eli, 2026-11-29: the most recently edited project comes first here (the home page keeps its featured order).
  const projects = await listProjects("current", owner, "edited");
  return (
    <>
      {/* Just the heading: the filters and the projects are what visitors came for. */}
      <h1 className="mb-6 pt-4 text-4xl font-semibold tracking-[-0.035em] sm:text-5xl">Projects</h1>
      <ProjectGrid projects={projects} base="/projects" skill={skill} strength={strength} />
    </>
  );
}
