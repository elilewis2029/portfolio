/**
 * Hand-set order for the home page's "Selected work". The database lists featured projects newest year first; each
 * pair here then moves one project to sit directly above another. Each side matches a project's slug or title
 * (case-insensitive), so a renamed slug still matches. Projects not named here keep their place.
 */
export const featuredMoves: { move: RegExp; above: RegExp }[] = [
  // Eli, 2026-11-28: "move the wii to be above the tape dispenser"
  { move: /wii/i, above: /tape[- ]dispenser/i },
];
