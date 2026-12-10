import { resolve } from "node:path"
import { CATEGORY, GitHub, LABELS } from "./github.mjs"
import { repoFromOrigin } from "./git.mjs"

async function setup() {
  const dryRun = process.argv.includes("--dry-run")
  if (process.argv.slice(2).some(arg => arg !== "--dry-run")) throw new Error("Usage: scripts/afk-setup.sh [--dry-run]")
  const repo = repoFromOrigin(resolve(import.meta.dirname, "../.."))
  const client = new GitHub(repo, process.env.AFK_SETUP_TOKEN ?? process.env.AFK_BOT_TOKEN, { dryRun })
  await client.verifyIdentity()
  const info = await client.repoInfo()
  const set = async (message, path, method, data, repeatable = true) => {
    console.log(`${dryRun ? "Would " : ""}${message}`)
    if (!dryRun) await client.api(client.path + path, { method, data, repeatable })
  }

  if (!info.has_discussions) await set("Enable Discussions", "", "PATCH", { has_discussions: true })
  const ids = await client.labelIds()
  for (const [name, color] of Object.entries(LABELS)) {
    if (!ids[name]) await set(`Create label ${name}`, "/labels", "POST", { name, color }, false)
  }

  const name = "AFK default branch protection"
  const ruleset = {
    name,
    target: "branch",
    enforcement: "active",
    bypass_actors: [],
    conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } },
    rules: [
      { type: "deletion" },
      { type: "non_fast_forward" },
      { type: "pull_request", parameters: {
        required_approving_review_count: 1,
        dismiss_stale_reviews_on_push: true,
        require_code_owner_review: false,
        require_last_push_approval: true,
        required_review_thread_resolution: false,
      } },
      { type: "required_status_checks", parameters: {
        strict_required_status_checks_policy: true,
        required_status_checks: [{ context: "verify", integration_id: 15368 }],
      } },
    ],
  }
  const sets = await client.restPages("/rulesets", { includes_parents: "false" })
  const existing = sets.find(item => item.name === name)
  if (existing) {
    await set("Ensure AFK default branch ruleset", `/rulesets/${existing.id}`, "PUT", ruleset)
  } else {
    await set("Create AFK default branch ruleset", "/rulesets", "POST", ruleset, false)
  }

  const categories = info.has_discussions || !dryRun ? await client.categories() : []
  const category = categories.find(item => item.name === CATEGORY && !item.isAnswerable)
  if (!category) {
    const message = 'Create the "AFK Ideas" category with the Open-ended discussion format in GitHub Discussions → Categories.'
    if (!dryRun) throw new Error(message)
    console.log(message)
  } else {
    console.log('Verify that "AFK Ideas" uses the Open-ended discussion format in GitHub Discussions → Categories.')
  }
}

setup().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
