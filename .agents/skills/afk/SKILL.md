---
name: afk
description: Run the overnight idea, specification, and implementation pipeline for mova.
---

Run `node scripts/afk/run.mjs [all|ideate|spec|build] [--dry-run]` from the repository root.

- `ideate` runs the existing scan via `AFK_SCAN_SCRIPT` or consumes its JSON and media via `AFK_SCAN_REPORT`. Keep the app startup and scan steps in the existing scanner. Give the pipeline its ranked candidates through the format in [docs/afk.md](../../../docs/afk.md).
- `spec` handles pending discussion questions and writes specs for ideas with the `afk-approved` label. Check the approval labels and issue links through the pipeline.
- `build` processes open spec issues gated by `afk-build` by default. It runs implementation and checks in an isolated worker, then creates a bot branch and PR.
- `all` runs the stages in order. Pass `--dry-run` to print the planned discussions, issues, and PRs without GitHub writes.

Use the dedicated `afk-bot` credential in `AFK_BOT_TOKEN`. Use the run report in `afk-output/` to review actions and failures.
