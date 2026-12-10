import { appendFileSync, mkdirSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { GitHub, LABELS } from "./github.mjs"
import { command, repoFromOrigin } from "./git.mjs"
import { Pipeline } from "./pipeline.mjs"
import { Worker } from "./worker.mjs"

const availableStages = ["ideate", "spec", "build"]
const cwd = resolve(import.meta.dirname, "../..")
const output = resolve(process.env.AFK_OUTPUT_DIR ?? resolve(cwd, "afk-output"))
const date = new Date().toISOString().slice(0, 10)
const logFile = resolve(output, `afk-run-${date}.md`)
const secrets = [process.env.AFK_BOT_TOKEN, process.env.CODEX_API_KEY, process.env.AFK_SETUP_TOKEN].filter(Boolean)
function log(value) {
  const clean = secrets.reduce((line, secret) => line.replaceAll(secret, "[redacted]"), value)
    .replace(/[\x00-\x1f\x7f-\x9f]/g, " ")
    .replace(/@(?=[\w-])/g, "@\u200b")
  console.log(`[afk] ${clean}`)
  appendFileSync(logFile, `- ${clean}\n`)
}

function max(name, fallback) {
  const value = Number(process.env[name] ?? fallback)
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${name} must be a nonnegative integer`)
  return value
}

async function run() {
  const args = process.argv.slice(2)
  const dryRun = args.includes("--dry-run")
  const [mode = "all", ...extra] = args.filter(arg => arg !== "--dry-run")
  const stages = mode === "all" ? availableStages : [mode]
  if (extra.length || stages.some(stage => !availableStages.includes(stage))) {
    throw new Error("Usage: node scripts/afk/run.mjs [all|ideate|spec|build] [--dry-run]")
  }
  const gate = process.env.AFK_SPEC_GATE ?? "true"
  if (!["true", "false"].includes(gate)) throw new Error("AFK_SPEC_GATE must be true or false")
  const config = { dryRun, gate: gate === "true", maxIdeas: max("AFK_MAX_IDEAS", 3), maxPrs: max("AFK_MAX_PRS", 2) }
  const client = new GitHub(repoFromOrigin(cwd), process.env.AFK_BOT_TOKEN, { dryRun })
  const bot = await client.verifyIdentity()
  const [info, labels] = await Promise.all([client.repoInfo(), client.labelIds()])
  if (!dryRun && Object.keys(LABELS).some(label => !labels[label])) throw new Error("Run AFK setup to provision the required labels")
  let base
  const getWorker = () => {
    if (!base) {
      client.fetchDefault(cwd, info.default_branch)
      base = command("git", ["rev-parse", "FETCH_HEAD"], { cwd }).toString().trim()
    }
    return new Worker(cwd, base, output, process.env.AFK_ARTIFACT_URL,
      process.env.AFK_BOT_EMAIL ?? `${bot.id}+afk-bot@users.noreply.github.com`)
  }
  const worker = {
    scan: (report, consume, context) => report
      ? new Worker(cwd, null, output, process.env.AFK_ARTIFACT_URL).scan(report, consume)
      : getWorker().scan(report, consume, context),
    publishMedia: (...args) => new Worker(cwd, null, output, process.env.AFK_ARTIFACT_URL).publishMedia(...args),
    spec: discussion => getWorker().spec(discussion),
    answer: (discussion, questions) => getWorker().answer(discussion, questions),
    build: issue => getWorker().build(issue),
  }
  const pipeline = new Pipeline({ client, worker, info, labels, config, log, cwd })
  log(`${dryRun ? "Dry run for" : "Run for"} ${client.repo} (${info.default_branch})`)
  for (const stage of stages) {
    appendFileSync(logFile, `\n## ${stage}\n\n`)
    await pipeline.tryItem(stage, () => pipeline[stage](process.env.AFK_SCAN_REPORT))
  }
  if (pipeline.failed) process.exitCode = 1
}

mkdirSync(output, { recursive: true })
writeFileSync(logFile, `# AFK run ${date}\n\n`)
run().catch(error => {
  log(error.message)
  process.exitCode = 1
})
