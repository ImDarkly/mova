# AFK

AFK turns evidence from the existing app scan into Discussions, approved ideas into spec issues, and eligible specs into implementation PRs. The nightly GitHub Actions workflow runs at midnight Lisbon time every night on the default branch. The `Europe/Lisbon` timezone follows daylight saving time. The GitHub App's bot creates the Discussions, comments, issues, branches, and PRs. Review and merge decisions belong to human maintainers.

## Set up the repository

1. In your existing GitHub account, open [Developer settings → New GitHub App](https://github.com/settings/apps/new). Choose a unique name such as `mova-afk` and use the repository URL as the homepage. Clear **Active** under **Webhook** and select **Only on this account** for installation scope.
2. Grant the App these **repository permissions**: **Discussions**, **Issues**, **Contents**, and **Pull requests** read/write, and **Metadata** read. Install the App on **Only select repositories** and choose `mova`. The App posts under the bot identity GitHub assigns to it, such as `mova-afk[bot]`.
3. Copy the **App ID** from the App settings and add it as the Actions repository variable `AFK_APP_ID`. Under **Private keys**, generate a key and save the complete PEM as the Actions secret `AFK_APP_PRIVATE_KEY`. For GitHub-hosted runs, save an OpenAI API key as the Actions secret `CODEX_API_KEY`. For ChatGPT subscription use, follow the local runner steps below. The runner creates short-lived installation tokens scoped to this repository and refreshes them as needed. The isolated Codex worker receives only the model credential.
4. In GitHub Discussions, create **AFK Ideas** using **Open-ended discussion** if it is missing. In the repository's **Labels** page, create `afk-idea`, `afk-approved`, `afk-rejected`, `afk-needs-info`, `afk-spec`, and `afk-build`. In **Settings → Rules → Rulesets**, create an active branch ruleset targeting the default branch. Block deletion and force pushes, require a PR with one approval from someone other than the last pusher, require the GitHub Actions `verify` check with the branch up to date, and leave the bypass list empty.
5. Dispatch **Actions → AFK** with **dry_run** enabled. Use a single scheduler per repository. If an external AFK trigger already exists, disable the Actions schedule and have that trigger run `node scripts/afk/run.mjs all`.

Repository owners can provision the labels and ruleset in the GitHub UI with the standard App permissions above. To use `scripts/afk-setup.sh` instead, grant the App **Administration** read/write temporarily and run the script locally with the App credentials. Use `--dry-run` to preview changes. Remove Administration from the App when setup is complete. Category creation uses the GitHub UI.

Existing `afk-bot` machine account installations can continue using `AFK_BOT_TOKEN` without App settings. For those installations, the setup script also accepts `AFK_SETUP_TOKEN` for the bot's administrative credential.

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

## Use a ChatGPT subscription on an overnight computer

Use Windows, macOS, or Linux with Node.js 22 or later, Docker, the current Codex CLI, and a browser that can sign in to ChatGPT. Leave the computer awake with network access. The GitHub App still handles publishing. GitHub-hosted runs use API billing, and this local runner uses your ChatGPT sign-in.

### Windows from PowerShell

If Codex is signed in to ChatGPT and you already have `%LOCALAPPDATA%\mova-afk\runner.env`, start from your `mova` folder:

```powershell
npm.cmd run afk
```

This defaults to a dry run. AFK reads your existing settings and checks that Windows protects your Codex sign-in before it starts a scan. The latest Codex CLI can use the native Windows sandbox without administrator setup on compatible Windows versions.

If this is your first run, install Node.js 22 or later, Git, and the [Codex CLI](https://github.com/openai/codex). Run `codex.cmd login` and choose **Sign in with ChatGPT**. Install the app dependencies and browser from the repository root:

```powershell
npm.cmd ci
npx.cmd playwright install chromium
```

Create `%LOCALAPPDATA%\mova-afk\runner.env` with the GitHub App ID and multiline PEM key, using the format below. On Windows, `AFK_CODEX_HOME` is optional if you use your default Codex sign-in or the existing AFK profile. Run `npm.cmd run afk` again after the App is installed on `mova` and the repo setup is complete.

After a successful dry run, set `AFK_LOCAL_RUNNER` to `true` in GitHub Actions repository variables. Use `npm.cmd run afk -- --schedule` to run at midnight Lisbon time, or `npm.cmd run afk -- --live` to start immediately. Leave the scheduler window open and the laptop awake for nightly runs.

Docker Desktop is needed when AFK verifies implementation PRs. With Docker Desktop running, prepare the image once:

```powershell
docker build -f scripts/afk/Dockerfile -t mova-afk-worker scripts/afk
```

If AFK reports that it could not verify either Windows sandbox, update Windows and Codex. On Windows versions without the native sandbox, the fallback is the one-time elevated setup. Open PowerShell as administrator under your own Windows account. Set `CODEX_HOME` to the same folder the runner uses, then run `codex.cmd sandbox setup --elevated --current-user`. Return to regular PowerShell and retry the dry run.

### macOS and Linux

1. Clone the repository after local runner support reaches `main`. From its root, install the app's dependencies and browser, then build the worker image used for isolated verification of implementation PRs.

   ```sh
   npm ci
   npx playwright install chromium
   docker build -f scripts/afk/Dockerfile -t mova-afk-worker scripts/afk
   ```

2. Sign in to Codex with ChatGPT in a dedicated local profile.

   ```sh
   mkdir -p "$HOME/.config/mova-afk/codex"
   chmod 700 "$HOME/.config/mova-afk" "$HOME/.config/mova-afk/codex"
   CODEX_HOME="$HOME/.config/mova-afk/codex" codex -c 'cli_auth_credentials_store="file"' login
   ```

   Choose **Sign in with ChatGPT**. Keep the profile on this computer so Codex can refresh its sign-in. The model's shell runs in a sandbox with the profile and your home directory blocked, except for read access to the Playwright browser cache. Install Node and other tools the model needs in a system-accessible location.

3. Create `$HOME/.config/mova-afk/runner.env` with these settings. Use absolute paths and paste the App's complete PEM, including its BEGIN and END lines, between the quotes. Restrict the file to your OS account with `chmod 600 "$HOME/.config/mova-afk/runner.env"`.

   ```dotenv
   AFK_CODEX_HOME=/absolute/path/to/.config/mova-afk/codex
   AFK_APP_ID=123456
   AFK_APP_PRIVATE_KEY="-----BEGIN RSA PRIVATE KEY-----
   ...replace with your PEM...
   -----END RSA PRIVATE KEY-----"
   ```

4. In the repository's **Settings → Secrets and variables → Actions → Variables**, set `AFK_LOCAL_RUNNER` to `true` so GitHub Actions skips its nightly job. Create the AFK labels and ruleset if still pending.
5. From the repository root, test a dry run and then start the scheduler.

   ```sh
   node --env-file="$HOME/.config/mova-afk/runner.env" scripts/afk/local.mjs all --dry-run
   node --env-file="$HOME/.config/mova-afk/runner.env" scripts/afk/local.mjs --schedule
   ```

   Keep the scheduler process running. It starts at midnight in `Europe/Lisbon`, follows daylight saving changes, and claims each night once. Use your OS startup service if you want the process to resume after a reboot. Without `--schedule`, the command starts one run immediately.

The local runner stores reports in `afk-output/` and publishes Discussion and PR screenshots to a dedicated `afk/media` branch by default. It links each image at its exact commit. The branch has the same visibility as the repository. To use your own media host, set `AFK_ARTIFACT_URL` and publish the files from the output directory there.

## Running locally

Use Node.js 22 or later and supply `AFK_APP_ID` and `AFK_APP_PRIVATE_KEY` in the environment. For work that invokes the scan adapter or Codex, build the worker image with `docker build -f scripts/afk/Dockerfile -t mova-afk-worker scripts/afk`. A dry run uses the installation token for repository reads. The built-in dry run gathers evidence and plans the prototypes without creating them, drafting specs, or implementing changes. When using `AFK_SCAN_REPORT`, a dry run can run without Docker.

```sh
AFK_SCAN_REPORT=/path/to/ideas.json node scripts/afk/run.mjs all --dry-run
node scripts/afk/run.mjs spec
node scripts/afk/run.mjs build
npm run test:afk
```

Schedule `node scripts/afk/run.mjs all` for overnight execution in a single runner. Set `AFK_ARTIFACT_URL` to the run page or the location where that runner publishes its output. Publish the contents of `AFK_OUTPUT_DIR` as one artifact, including on failure. The default output directory is `afk-output/` and the report is `afk-run-YYYY-MM-DD.md`.
