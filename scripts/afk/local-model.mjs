import { homedir } from "node:os"
import { resolve } from "node:path"
import { spawnSync } from "node:child_process"

export function runLocalModel(work, output, prompt, timeout) {
  const who = homedir()
  const profile = resolve(process.env.AFK_CODEX_HOME)
  const scratch = resolve(work, "..")
  const browserCache = process.env.PLAYWRIGHT_BROWSERS_PATH ??
    resolve(who, process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright")
  const filesystem = {
    ":root": "read",
    [who]: "deny",
    [profile]: "deny",
    "/proc/*/environ": "deny",
    [work]: "write",
    [output]: "write",
    [scratch]: "write",
    [browserCache]: "read",
  }
  const permissions = Object.entries(filesystem)
    .map(([path, value]) => `${JSON.stringify(path)} = ${JSON.stringify(value)}`).join(", ")
  const args = [
    "--ask-for-approval", "never", "exec", "--ephemeral", "--skip-git-repo-check",
    "--ignore-user-config", "--strict-config", "--cd", work,
    "-c", 'forced_login_method="chatgpt"',
    "-c", 'cli_auth_credentials_store="file"',
    "-c", 'default_permissions="afk-local"',
    "-c", `permissions.afk-local.filesystem={ ${permissions} }`,
    "-c", "permissions.afk-local.network.enabled=true",
    "-c", "permissions.afk-local.network.allow_local_binding=true",
    "--output-last-message", resolve(output, "response.json"), "-",
  ]
  const env = {
    PATH: process.env.PATH,
    HOME: scratch,
    TMPDIR: scratch,
    CODEX_HOME: profile,
    PLAYWRIGHT_BROWSERS_PATH: browserCache,
    npm_config_cache: resolve(scratch, "npm-cache"),
  }
  const result = spawnSync("codex", args, {
    cwd: work, env, input: prompt, timeout: timeout ?? 20 * 60_000,
    encoding: "utf8", maxBuffer: 8 * 1024 * 1024,
  })
  if (result.status !== 0) {
    throw new Error("Local Codex failed. Check the ChatGPT sign-in and the Codex CLI version.")
  }
}
