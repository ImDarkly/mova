# mova

Real-time multiplayer word tile game for 2–4 players — create a room, share a link, play Scrabble-style in the browser, no account needed.

## Commands

- dev: `npm run dev:all` (Vite on :5173 + Wrangler/PartyServer on :1999) — `npm run dev` for frontend only
- verify: `npm run verify` (lint + typecheck + npm test + npm run test:afk + build)
- tests: `npm test` (Vitest unit tests for `party/lib`), `npm run test:ui` (Playwright browser regressions; see README for browser setup)

## Rules

1. One goal per session. Goal done = commit, report, stop.
2. Run `npm run verify` before every commit. For UI changes also run `npm run test:ui` (Playwright). Never weaken or skip tests. Never commit red.
3. Small commits: one logical change, message says what and why.
4. No refactoring outside the goal. Spot something? Note it in the report, move on.
5. Same error twice = stop and report. Don't loop repairs.
6. Harness/tooling goals never touch app code.

## AFK Issues

Follow the [AFK skill](.agents/skills/afk/SKILL.md) and [Issues guide](docs/afk.md) on the same issue throughout review. Use only the existing AFK labels. Prefix every new AFK issue title with `[Codex]` and use the guide’s five headings in order.

- Check open `idea` issues (#101–#128) first. Rank unique Mova 1.3.0 proposals for board multipliers, async loading/error/success feedback or UX clarity. Exclude accounts and authentication. Default to at most three proposals per run, never more than five.
- Human `afk-approved` on an `afk-idea` authorizes a spec only. Require `afk-spec` and human `afk-build` for implementation. Pause for `afk-needs-info` and stop on closure or `afk-rejected`.
- Before implementation or revision, read the full issue description and every human comment as the authoritative spec. Work on an isolated branch. Never open an implementation PR without `Closes #<issue>`, actual passing command output and, for UI changes, fresh screenshots or clips. Never merge or enable auto-merge.
