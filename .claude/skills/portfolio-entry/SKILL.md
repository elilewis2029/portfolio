---
name: portfolio-entry
description: Draft or edit portfolio projects in chat — batches saved "for chat" from /add, photos attached in the conversation, or longer back-and-forth write-ups. Use when Eli asks to draft pending entries, add a project, or rework one.
---

# Drafting portfolio entries in chat

Rules come from `CLAUDE.md`, `docs/RESEARCH.md` and `prompts/intake.md` (field list, word budget, voice). Same output shape as the API intake; the difference is you can ask questions.

## Setup check
`NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` must be set (environment variables, or `.env.local`), and the project host `<ref>.supabase.co` must be in the environment's allowed domains. Behind a proxy (cloud sessions), run the helper with `NODE_USE_ENV_PROXY=1` (and `NODE_EXTRA_CA_CERTS` set to the proxy's CA bundle), or Node's fetch fails with "fetch failed". "Invalid schema: portfolio" means the URL/key point at the wrong Supabase project. Run `npm install` if `node_modules` is missing.

## Pending batches from /add
1. `npm run portfolio -- pending` — prints each batch's note, tap answers, and photo files under `.intake/<slug>/`. Read every photo file.
2. If a batch clearly belongs to an existing project, `npm run portfolio -- merge <pending slug> <existing slug>`, then set kinds/captions with `update`.
3. Otherwise ask Eli the questions the photos can't answer — one short message, all at once: solo or team and what he was responsible for; the one number to brag about (tolerance, time saved, cost); timeline; what he'd change. Skip what the note already says.
4. Write the entry JSON (fields from `prompts/intake.md`, plus `media: [{ "id": "<media_id>", "kind": "...", "caption": "..." }]`) to `.intake/<slug>.json` and run `npm run portfolio -- update <slug> .intake/<slug>.json`. This clears "needs drafting".

## Photos Eli attaches in chat
- An attached image is saved to disk; its path is in his message as `[Image: source: /tmp/claude-0/.../images/N.webp]`. Copy it into `.intake/` (gitignored). Images sent while you are mid-reply are **not** saved: ask him to resend them instead of searching for the file.
- Keys: if `.env.local` is missing, the session-start hook normally writes it; otherwise fetch the anon and service-role keys from `https://api.supabase.com/v1/projects/crggczdexbxziheacayz/api-keys?reveal=true` with `$SUPABASE_ACCESS_TOKEN`. Always run the helper with `NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt`, or it fails with "fetch failed".
- Crop tall images to 4:3 before upload. `npm run portfolio -- add-photos <slug> .intake/<file>` resizes to webp, uploads, appends the photo and prints its id. Set kind/caption with `update`; make it the cover or hover photo by setting `projects.cover_media` / `projects.hover_media` to that id (a short supabase-js script with the service key, schema `portfolio`). If the subject sits off-centre, give the photo `focus_x` / `focus_y` (0–1 from the top-left, in the `update` entry's media list); cards and home rows crop around that point. A subject that fills the whole frame needs margin added to the image instead. Changes are live within about a minute, no deploy.
- The environment must allow `crggczdexbxziheacayz.supabase.co` (the "Portfolio rebuild" environment does).

## New project from photos attached in chat, or from a conversation
Save the photos into `.intake/new/`, write the entry JSON (media in photo order, no ids), then `npm run portfolio -- new .intake/new/entry.json .intake/new/*.jpg`.

## Editing an existing project
`npm run portfolio -- show <slug>` → edit → `update`.

## Hard rules
- Never invent measurements, tolerances, dates, durations, team sizes, costs or outcomes. Facts come from the note, the tap answers, Eli's chat replies, or what photos plainly show. Unknown → `[TODO: ...]` in text, null in the field.
- Exactly one `hero` per project; at least one `process`/`cad`/`drawing` photo or the project can't be featured.
- Everything stays `draft`. Eli publishes in `/review`. Give him the `/review/<id>` link.
- `.intake/` is scratch space; it is gitignored. Never commit photos or keys.
