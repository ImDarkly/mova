import { spawn } from "node:child_process"
import { mkdirSync, openSync, closeSync } from "node:fs"
import { resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

const lisbon = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Lisbon", dateStyle: "short", timeStyle: "short",
})
const root = resolve(import.meta.dirname, "../..")
const output = resolve(process.env.AFK_OUTPUT_DIR ?? resolve(root, "afk-output"))
const args = process.argv.slice(2)
const scheduled = args.length === 1 && args[0] === "--schedule"

async function run() {
  const child = spawn(process.execPath, [resolve(import.meta.dirname, "run.mjs"), ...(scheduled ? ["all"] : args)], {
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

if (!process.env.AFK_CODEX_HOME || !process.env.AFK_APP_ID || !process.env.AFK_APP_PRIVATE_KEY) {
  console.error("Set AFK_CODEX_HOME, AFK_APP_ID, and AFK_APP_PRIVATE_KEY in the local AFK environment file.")
  process.exitCode = 1
} else if (scheduled) {
  await schedule()
} else {
  process.exitCode = await run()
}
