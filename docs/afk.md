# AFK

AFK turns evidence from the existing app scan into Discussions, approved ideas into spec issues, and eligible specs into implementation PRs. The nightly GitHub Actions workflow runs at midnight Lisbon time every night on the default branch. The `Europe/Lisbon` timezone follows daylight saving time. The bot account creates the Discussions, comments, issues, branches, and PRs. Review and merge decisions belong to human maintainers.

## Set up the repository

1. Give the dedicated machine account `afk-bot` write access to this repository. Create a fine-grained token scoped to this repository with Discussions read/write, Issues read/write, Contents read/write, Pull requests read/write, and Metadata read. Store it as the Actions secret `AFK_BOT_TOKEN`. GitHub grants Contents write at repository scope. The ruleset protects the default branch, and the runner only pushes new `afk/<issue-number>-<slug>` branches.
2. Run `scripts/afk-setup.sh` with `AFK_SETUP_TOKEN` set to a separate, temporary token for the bot account that has Administration read/write and the permissions above. The bot account needs temporary repository admin access to configure the ruleset. Revoke the setup token and return the bot to write access after setup. Run with `--dry-run` to see the changes first. Existing labels and unrelated rulesets are preserved. The AFK ruleset applies to the default branch, requires a PR, requires the GitHub Actions `verify` check, requires an approving review from someone other than the last pusher, and has an empty bypass list.
3. In GitHub Discussions, open **Categories** and create **AFK Ideas** using **Open-ended discussion**. GitHub's public API supports listing categories but has no mutation for creating one. Setup enables Discussions and creates the labels and ruleset before reporting a missing category. Rerun setup to verify the category is present.
4. Save an OpenAI API key as the Actions secret `CODEX_API_KEY` for the isolated Codex worker. The worker receives this key only for its model tasks. GitHub credentials stay in the pipeline process.
5. Dispatch **Actions → AFK** with **dry_run** enabled. Use a single scheduler per repository. If an external AFK trigger already exists, disable the Actions schedule and have that trigger run `node scripts/afk/run.mjs all`.
6. Enable the nightly workflow once the dry run has confirmed the scan, the category, and the bot's repository access.

## Approval contract

- Add `afk-approved` to an open `afk-idea` Discussion to approve it.
- Add `afk-rejected` or close the Discussion to reject it. A reason is optional. Rejection takes precedence over approval.
- Add `afk-needs-info` and leave a question in the Discussion. AFK answers pending human comments on the next run and clears the label. Comments have no effect on approval.
- After writing the spec issue, AFK links it from the Discussion and replaces `afk-approved` with `afk-spec`. With the build gate enabled, add `afk-build` to the spec issue to queue implementation.
- When a build fails, AFK records the attempt and adds `afk-needs-info` to the issue. Update the spec as needed and remove that label to retry. PRs link their spec via `Fixes #<issue number>`.

Remove the `afk-idea` label to opt a Discussion out, or remove `afk-spec` to opt an issue out. With the gate enabled, removing `afk-build` pauses an implementation. Disable the workflow or remove its `schedule` entry to opt the repository out of nightly runs.

## Scan and prototypes

By default, the worker follows the original skill's app and evidence scan. It starts the app, explores the product, checks browser and runtime output, reads project checks and recent repository activity, and generates ideas before choosing any. The run log records unavailable sources and deferred ideas. The worker uses local test data and receives read-only GitHub context from the pipeline.

After ranking and deduplication, AFK makes a small prototype of each selected idea in a fresh disposable copy of the app. It exercises the proposed behavior in the browser and uploads the screenshot. The Discussion links to that screenshot for approval. The prototype copy is discarded. Approved implementations start from the default branch and the spec.

To use a custom scanner, set `AFK_SCAN_SCRIPT` to a repository-relative Bash entry point that writes `$AFK_SCAN_OUTPUT/ideas.json` and the named screenshots. The workspace snapshot and output directory are mounted at `/repo` and `/output`. For a scan performed elsewhere, set `AFK_SCAN_REPORT` to its JSON output and put the screenshots beside it. Each candidate from a custom scanner or report uses this shape:

```json
{
  "ideas": [
    {
      "title": "Show when a lobby invitation was copied",
      "problem": "A host can miss the confirmation that a room invitation was copied.",
      "evidence": "Copy the lobby invitation and observe the confirmation at a narrow viewport.",
      "proposal": "Show confirmation next to the invitation so it stays visible where the host is looking.",
      "prototype": "room-confirmation.png",
      "evidenceMedia": ["current-room.png"],
      "impact": "medium",
      "effort": "low",
      "justification": "It can prevent repeated copy attempts and reuses the existing share action."
    }
  ]
}
```

Use a PNG, JPEG, or WebP screenshot showing the proposed behavior as the prototype. Evidence media is optional. Store any repro steps, relevant log excerpts, and observations in `evidence`. AFK ranks ideas by impact divided by effort and checks both open and closed Discussions and issues before publishing. The run log and media are retained as a workflow artifact for up to 90 days. Media links open the workflow run where reviewers can download the `afk-run` artifact.

## Running locally

Use Node.js 22 or later. For work that invokes the scan adapter or Codex, build the worker image with `docker build -f scripts/afk/Dockerfile -t mova-afk-worker scripts/afk`. A dry run uses the bot token for reads. The built-in dry run gathers evidence and plans the prototypes without creating them, drafting specs, or implementing changes. When using `AFK_SCAN_REPORT`, a dry run can run without Docker.

```sh
AFK_SCAN_REPORT=/path/to/ideas.json node scripts/afk/run.mjs all --dry-run
node scripts/afk/run.mjs spec
node scripts/afk/run.mjs build
npm run test:afk
```

Schedule `node scripts/afk/run.mjs all` for overnight execution in a single runner. Set `AFK_ARTIFACT_URL` to the run page or the location where that runner publishes its output. Publish the contents of `AFK_OUTPUT_DIR` as one artifact, including on failure. The default output directory is `afk-output/` and the report is `afk-run-YYYY-MM-DD.md`.
