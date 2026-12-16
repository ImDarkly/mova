import { spawn } from "node:child_process"
import { existsSync, mkdirSync, openSync, closeSync } from "node:fs"
import { homedir } from "node:os"
import { resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

const lisbon = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Lisbon", dateStyle: "short", timeStyle: "short",
})
const root = resolve(import.meta.dirname, "../..")
const localDir = process.platform === "win32"
  ? resolve(process.env.LOCALAPPDATA || resolve(homedir(), "AppData", "Local"), "mova-afk")
  : resolve(homedir(), ".config/mova-afk")
const envFile = resolve(localDir, "runner.env")
if (existsSync(envFile)) process.loadEnvFile(envFile)
const savedProfile = resolve(localDir, "codex")
process.env.AFK_CODEX_HOME ||= [
  process.env.CODEX_HOME, savedProfile, resolve(homedir(), ".codex"),
].find(path => path && existsSync(resolve(path, "auth.json"))) ?? savedProfile

const output = resolve(process.env.AFK_OUTPUT_DIR ?? resolve(root, "afk-output"))
const args = process.argv.slice(2)
const scheduled = args.length === 1 && args[0] === "--schedule"
const runArgs = scheduled || (args.length === 1 && args[0] === "--live") ? ["all"] :
  args.length ? args : ["all", "--dry-run"]

async function run() {
  const child = spawn(process.execPath, [resolve(import.meta.dirname, "run.mjs"), ...runArgs], {
    cwd: root, env: { ...process.env, AFK_OUTPUT_DIR: output }, stdio: "inherit",
  })
  return new Promise((resolveExit, reject) => {
    child.once("error", reject)
    child.once("exit", status => resolveExit(status ?? 1))
  })
}

async function schedule() {
  mkdirSync(output, { recursive: true })
  console.log("AFK is waiting for midnight in Europe/Lisbon.")
  for (;;) {
    const [day, time] = lisbon.format(new Date()).split(" ")
    if (time === "00:00") {
      let claim
      try {
        claim = openSync(resolve(output, `.local-run-${day}`), "wx")
      } catch (error) {
        if (error.code !== "EEXIST") throw error
      }
      if (claim !== undefined) {
        closeSync(claim)
        const status = await run()
        if (status) console.error(`AFK exited with code ${status}. See the run log in ${output}.`)
      }
    }
    await sleep(15_000)
  }
}

if (!process.env.AFK_APP_ID || !process.env.AFK_APP_PRIVATE_KEY) {
  console.error(`Set AFK_APP_ID and AFK_APP_PRIVATE_KEY in ${envFile}.`)
  process.exitCode = 1
} else if (scheduled) {
  await schedule()
} else {
  process.exitCode = await run()
}
