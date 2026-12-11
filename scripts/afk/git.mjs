import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { resolve } from "node:path"

export function command(program, args, { cwd, env = process.env, input, timeout = 120_000 } = {}) {
  const result = spawnSync(program, args, {
    cwd, env, input, timeout, maxBuffer: 8 * 1024 * 1024,
    encoding: typeof input === "string" ? "utf8" : undefined,
    stdio: ["pipe", "pipe", "pipe"],
  })
  if (result.status !== 0) throw new Error(`${program} failed (${result.error?.code ?? result.status ?? result.signal})`)
  return result.stdout
}

export function repoFromOrigin(cwd) {
  const origin = command("git", ["remote", "get-url", "origin"], { cwd }).toString().trim()
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(origin)
  if (!match) throw new Error("Expected a GitHub origin remote")
  return match[1]
}

export function gitEnvironment() {
  // Git treats a missing global config as empty on both Windows and POSIX.
  const globalConfig = resolve(import.meta.dirname, `.unused-git-config-${randomUUID()}`)
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: globalConfig, GIT_TERMINAL_PROMPT: "0" }
  for (const key of Object.keys(env)) {
    if (key.startsWith("GIT_CONFIG_") && !["GIT_CONFIG_NOSYSTEM", "GIT_CONFIG_GLOBAL"].includes(key)) delete env[key]
  }
  return env
}
