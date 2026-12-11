---
name: afk
description: Explore a project while you're away, show prototype screenshots for the strongest ideas, and implement only approved specs through pull requests.
disable-model-invocation: true
---

# AFK

Run `node scripts/afk/run.mjs [all|ideate|spec|build] [--dry-run]` from the repository root. The nightly workflow runs all three stages in order under the GitHub App's bot identity. Use the default-branch snapshot for scans, prototypes, and approved implementations. See the [setup guide](../../../docs/afk.md).

## 1. Ideate

Follow [AFK scan](references/scan.md) to check the tools, learn the project, gather evidence across the product, and generate ideas before choosing any. Honor a stated focus. Use evidence from running the app, the browser, logs, project checks, UX and performance. Rank candidates by impact over effort and check both open and closed Discussions and issues for duplicates. The pipeline publishes at most three ideas per run by default.

For each selected idea, make the smallest change that demonstrates the proposal in its own disposable copy of the running app. Reuse existing patterns, components, tokens and copy. Exercise the affected journey and capture a screenshot showing the proposed behavior. For visual changes, check phone width and both themes when relevant. Compare the same surface with the default branch and record repro steps or before evidence. A screenshot of the current behavior belongs under Evidence. The Prototype screenshot must show the proposal in action.

Keep all prototype code in the disposable copy. The pipeline discards the copy after capture and retains the screenshot as a run artifact. Skip ideas that cannot be demonstrated and record why. Publish viable ideas as **AFK Ideas** Discussions with **Problem**, **Evidence**, **Proposal**, **Prototype**, and **Impact / effort**. Apply `afk-idea`.

## 2. Spec

An open idea moves forward when a human adds `afk-approved`. Closing it or adding `afk-rejected` takes precedence. A comment counts as a question only through the `afk-needs-info` workflow. Answer the pending question and clear that label. Approval comes from the label alone.

Read the code and create one linked `afk-spec` issue with context, requirements, acceptance criteria, likely files, a test plan and out-of-scope work. Link it from the Discussion and replace `afk-approved` with `afk-spec`.

## 3. Build

With the default gate on, wait for `afk-build` on the issue. Implement the spec from a fresh default-branch snapshot. Add or update tests, exercise the affected journey, and run the project's checks. Compare shared surfaces and repeat measurements when the change affects them. Capture a fresh screenshot for UI changes.

Open a bot PR with `Fixes #<issue number>`, verification, and known limitations. If the build fails, comment on the issue and add `afk-needs-info`. Humans review and merge implementation PRs.

## Run report

Use `--dry-run` to print planned Discussions, issues and PRs without GitHub writes. The workflow artifact contains the run summary and screenshots. The summary records scan coverage, skips, errors and what was verified.
