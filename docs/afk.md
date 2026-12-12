# Review Mova AFK

The **Run Mova AFK** task in ChatGPT runs at 00:00 Lisbon time, including daylight saving changes. It scans the current default branch in the cloud. The connected ImDarkly profile publishes proposals, screenshots and review branches. The task reports each run in ChatGPT.

## Review a proposal

Open the [idea queue](https://github.com/ImDarkly/mova/issues?q=is%3Aissue+is%3Aopen+label%3Aafk-idea) to compare the evidence and prototype. Use GitHub labels on that same issue.

| Action | What happens on the next run |
| --- | --- |
| Add `afk-approved` to an open `afk-idea` | AFK appends the spec and replaces both labels with `afk-spec`. |
| Add `afk-needs-info` and comment with a question | AFK answers once and clears the label. Promotion waits until a later run. |
| Add `afk-rejected` or close the issue | Work stops, even if an approval label is present. |
| Add `afk-build` after reviewing the [spec](https://github.com/ImDarkly/mova/issues?q=is%3Aissue+is%3Aopen+label%3Aafk-spec) | AFK checks for existing PRs, implements the criteria and opens a PR if checks pass. |
| Remove `afk-build` | Pause implementation. |
| Remove the current stage label, `afk-idea` or `afk-spec` | Opt out of that stage. |

Only a human can authorize either transition. Comments never grant approval. A build failure pauses work with `afk-needs-info`. Review the failure comment, clarify the issue and remove the label to retry. PRs require passing CI and an independent reviewer. The connected account cannot approve its own PR.

## Set up or restore the task

1. Connect the Mova cloud environment and GitHub profile to ChatGPT. Confirm access to the repository, Issues, branch contents and PRs. Use the existing six labels above. The native task needs no user-supplied environment variables or local process.
2. Keep a single active schedule. Set the repository Actions variable `AFK_LOCAL_RUNNER=true` to skip the legacy scheduled job and leave local runners stopped. Keep default branch protection active with a required PR, one independent approval, the up-to-date `verify` check and no bypass.
3. Edit the existing **Run Mova AFK** task. If restoring a missing task, schedule it daily at midnight in `Europe/Lisbon` with the Mova environment and the following instructions.

> Run the repository AFK skill on ImDarkly/mova using the managed ImDarkly connection and native Codex session. Follow docs/afk.md, the scan reference and both approval gates. Publish up to three proposals and two implementation PRs. Never approve, merge or push to the default branch. Return the run log and any blocked drafts here.

Pause the task in ChatGPT to stop all scheduled work. Change the task instructions to adjust the caps. The [legacy runners](afk-legacy.md) use separate configuration.

## Verify the queue

Run `node scripts/afk/queue.mjs` from the checkout with Node 22 and the connected GitHub CLI. This read-only check verifies the identity and labels and lists possible next steps. Recheck current labels, comments and linked work before acting. If the CLI is unavailable, perform the same reads through the GitHub connector. Run `npm run test:afk` for offline tests.

Before saving a spec, reread the issue and preserve its body. Append a single section beginning with `<!-- afk-spec:<issue-number> -->` using the actual issue number. Check for that marker on retries. After saving, add `afk-spec` before removing the old labels. If both stages are present, verify the saved spec and reconcile the labels before considering a build. Never restore an opted-out label. Check open and closed PRs and existing branches before a build.
