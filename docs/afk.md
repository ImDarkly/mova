# Review Mova AFK

The **Run Mova AFK** task in ChatGPT runs at 00:00 Lisbon time, including daylight saving changes. It scans the current default branch in the cloud. The connected ImDarkly profile publishes proposals, screenshots and review branches. The task reports each run in ChatGPT.

## Mova 1.3.0 direction

First read all [open `idea` issues](https://github.com/ImDarkly/mova/issues?q=is%3Aissue+is%3Aopen+label%3Aidea), including #101–#128. Compare the user problem and intended outcome, even when titles differ. Search open and closed issues and Discussions and compare candidates within the run. Recheck immediately before filing. Skip duplicates and record the existing link. If the check is incomplete, keep drafts unpublished.

Limit proposals to board multipliers, visible loading, error and success feedback for async actions, and UX clarity. Exclude user accounts and authentication. Rank by impact relative to effort and publish in rank order. The default cap is three proposals per ideation run. A task may explicitly raise it to four or five. Never exceed five or fill a quota with weak ideas.

## Issue template

Start every AFK-created issue title with `[Codex] ` followed by a specific change. Apply `afk-idea` and use these five headings in order, replacing the guidance with evidence from the run.

```markdown
## Problem
Who encounters the problem and when? How does it affect play?

## Evidence
Give reproducible steps, observed behavior and any baseline screenshots or logs.

## Proposed Change
Describe the intended behavior and link the working prototype screenshot.

## Size & Risks
Estimate effort, justify the impact and rank, and name likely regressions.

## How to Verify
List checks, steps and expected results, including relevant failure cases.
```

## Review a proposal

Open the [idea queue](https://github.com/ImDarkly/mova/issues?q=is%3Aissue+is%3Aopen+label%3Aafk-idea) to compare the evidence and prototype. Use GitHub labels on that same issue.

| Action | What happens on the next run |
| --- | --- |
| Add `afk-approved` to an open `afk-idea` | AFK appends the spec and replaces both labels with `afk-spec`. |
| Add `afk-needs-info` and comment with a question | AFK reads the entire thread, answers once and clears the label only if the question is resolved and was the sole reason for the pause. Only a human can lift a failed-build pause. Promotion waits until a later run. |
| Add `afk-rejected` or close the issue | Work stops, even if an approval label is present. |
| Add `afk-build` after reviewing the [spec](https://github.com/ImDarkly/mova/issues?q=is%3Aissue+is%3Aopen+label%3Aafk-spec) | AFK checks for existing PRs, implements the criteria and opens a PR if checks pass. |
| Remove `afk-build` | Pause implementation. |
| Remove the current stage label, `afk-idea` or `afk-spec` | Opt out of that stage. |

Only a human can authorize either transition. Comments never grant approval. A build failure pauses work with `afk-needs-info`. Review the failure comment, clarify the issue and remove the label to retry. PRs require passing CI and an independent reviewer. The connected account cannot approve its own PR.

## Implementation and revisions

For every `afk-build` and every revision after `afk-needs-info`, read the entire issue description and every human comment across all pages. Together they are the authoritative spec. Resolve conflicting requirements with the reviewer before coding. While paused, respond to feedback on the same issue. Resume implementation only when the pause clears and both build labels remain.

Use an isolated `afk/<number>-<slug>` branch from the current default branch. Resume its existing PR for revisions. Before opening or updating a PR, reread the thread and recheck labels and linked work. If requirements changed, reconcile them and verify again.

Run `npm run verify` (lint, typecheck, unit tests, `test:afk` and build) and, for UI changes, `npm run test:ui` (Playwright). Never weaken or skip tests. Attach actual passing command output for the proposed commit to the PR body at creation. Only UI changes also require fresh screenshots or clips showing the changed behavior. A checklist or prototype alone is insufficient. If checks fail or required proof is missing, withhold the PR, explain the blocker on the issue and apply `afk-needs-info`. Include `Closes #<issue>` with the actual number. Leave approval and merging to humans. Never enable auto-merge.

## Set up or restore the task

1. Connect the Mova cloud environment and GitHub profile to ChatGPT. Confirm access to the repository, Issues, branch contents and PRs. Use the existing six labels above. The native task needs no user-supplied environment variables or local process.
2. Pause the **Run Mova AFK** task if active. Set the repository Actions variable `AFK_LOCAL_RUNNER=true` to skip scheduled legacy jobs. Stop local schedulers separately. Wait for all queued and active runs to finish before migrating any Discussion. Keep all schedules paused throughout migration.
3. Review open `afk-idea` Discussions, especially those with `afk-approved` awaiting a spec. If you use a one-off legacy run to finish pending specs, wait for it to finish and recheck the queue before creating any issues.
4. Migrate each remaining proposal to an issue. Reuse an existing issue when available. Otherwise, follow the [issue template](#issue-template). Link both ways, preserve feedback and any pauses, and have a human confirm approval on the issue. Remove `afk-idea` from the migrated Discussion to prevent duplicate processing.
5. Keep default branch protection active with a required PR, one independent approval, the up-to-date `verify` check and no bypass.
6. After migration, enable only the **Run Mova AFK** task. Leave the legacy schedules disabled. If restoring a missing task, schedule it daily at midnight in `Europe/Lisbon` with the Mova environment and the following instructions.

> Run the repository AFK skill on ImDarkly/mova using the managed ImDarkly connection and native Codex session. Follow docs/afk.md, the scan reference and both approval gates. Publish up to three proposals and two implementation PRs. Never approve, merge or push to the default branch. Return the run log and any blocked drafts here.

Pause the task in ChatGPT to stop all scheduled work. Keep any task overrides within the limits above. The [legacy runners](afk-legacy.md) use separate configuration.

## Verify the queue

Run `node scripts/afk/queue.mjs` from the checkout with Node 22 and the connected GitHub CLI. This read-only check verifies the identity and labels and lists possible next steps. Recheck current labels, comments and linked work before acting. If the CLI is unavailable, perform the same reads through the GitHub connector. Run `npm run test:afk` for offline tests.

Before saving a spec, reread the issue and preserve its body. Append a single section beginning with `<!-- afk-spec:<issue-number> -->` using the actual issue number. Check for that marker on retries. After saving, add `afk-spec` before removing the old labels. If both stages are present, verify the saved spec and reconcile the labels before considering a build. Never restore an opted-out label. Check open and closed PRs and existing branches before a build.
