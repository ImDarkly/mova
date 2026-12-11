import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { resolve, win32 } from "node:path"
import { hostEnvironment } from "./host.mjs"

export function localModelConfig(work, output, {
  platform = process.platform, source = process.env, home = homedir(),
} = {}) {
  const windows = platform === "win32"
  const path = windows ? win32 : { resolve }
  const profile = path.resolve(source.AFK_CODEX_HOME)
  const scratch = path.resolve(work, "..")
  const cacheHome = source.LOCALAPPDATA || path.resolve(home, "AppData", "Local")
  const browserCache = source.PLAYWRIGHT_BROWSERS_PATH ?? (windows
    ? path.resolve(cacheHome, "ms-playwright")
    : path.resolve(home, platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright"))
  const filesystem = {
    ":root": "read",
    [home]: "deny",
    [profile]: "deny",
    ...(!windows && { "/proc/*/environ": "deny" }),
    [scratch]: "write",
    [work]: "write",
    [output]: "write",
    [browserCache]: "read",
  }
  const permissions = Object.entries(filesystem)
    .map(([entry, value]) => `${JSON.stringify(entry)} = ${JSON.stringify(value)}`).join(", ")
  const config = [
    "-c", 'forced_login_method="chatgpt"',
    "-c", 'cli_auth_credentials_store="file"',
    "-c", 'default_permissions="afk-local"',
    "-c", `permissions.afk-local.filesystem={ ${permissions} }`,
    "-c", "permissions.afk-local.network.enabled=true",
    "-c", "permissions.afk-local.network.allow_local_binding=true",
    ...(windows ? ["-c", 'windows.sandbox="elevated"', "-c", "windows.allow_mxc=false"] : []),
  ]
  const pathValue = Object.entries(source).find(([name]) => name.toUpperCase() === "PATH")?.[1] ?? ""
  // npm's Windows launcher is a .cmd file. Run its JavaScript entry with Node to avoid cmd.exe.
  const npmEntry = windows && !source.AFK_CODEX_BIN && pathValue.split(";")
    .map(dir => win32.resolve(dir.replace(/^"|"$/g, ""), "node_modules/@openai/codex/bin/codex.js"))
    .find(file => existsSync(file))
  const program = source.AFK_CODEX_BIN || (npmEntry ? process.execPath : windows ? "codex.exe" : "codex")
  const prefix = npmEntry ? [npmEntry] : []
  const env = {
    ...hostEnvironment(platform, source),
    HOME: scratch,
    TMPDIR: scratch,
    ...(windows && { TEMP: scratch, TMP: scratch }),
    CODEX_HOME: profile,
    PLAYWRIGHT_BROWSERS_PATH: browserCache,
    npm_config_cache: path.resolve(scratch, "npm-cache"),
  }
  return { program, prefix, env, config, profile, response: path.resolve(output, "response.json") }
}

let checkedWindowsSandbox = false

function checkWindowsSandbox(worker, work, output) {
  if (checkedWindowsSandbox) return
  const marker = resolve(worker.profile, `.afk-probe-${randomUUID()}`)
  const resultPath = resolve(output, ".afk-sandbox-ok")
  const quote = value => `'${value.replaceAll("'", "''")}'`
  const probe = `
    $ErrorActionPreference = 'Stop'
    try { [IO.File]::OpenRead(${quote(marker)}).Dispose(); exit 42 } catch {}
    try { [IO.File]::WriteAllText(${quote(resultPath)}, 'ok') } catch { exit 43 }
  `
  writeFileSync(marker, "AFK sandbox probe")
  try {
    const encoded = Buffer.from(probe, "utf16le").toString("base64")
    const result = spawnSync(worker.program, [
      ...worker.prefix, ...worker.config, "sandbox", "--",
      "powershell.exe", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded,
    ], { cwd: work, env: worker.env, timeout: 120_000, stdio: "ignore" })
    if (result.status !== 0 || !existsSync(resultPath)) {
      throw new Error("The Windows Codex sandbox could not isolate the sign-in profile. Complete Windows sandbox setup in Codex and retry the dry run.")
    }
    checkedWindowsSandbox = true
  } finally {
    rmSync(marker, { force: true })
    rmSync(resultPath, { force: true })
  }
}

export function runLocalModel(work, output, prompt, timeout) {
  const worker = localModelConfig(work, output)
  if (process.platform === "win32") checkWindowsSandbox(worker, work, output)
  const args = [
    ...worker.prefix, ...worker.config, "--ask-for-approval", "never",
    "exec", "--ephemeral", "--skip-git-repo-check",
    "--ignore-user-config", "--strict-config", "--cd", work,
    "--output-last-message", worker.response, "-",
  ]
  const result = spawnSync(worker.program, args, {
    cwd: work, env: worker.env, input: prompt, timeout: timeout ?? 20 * 60_000,
    encoding: "utf8", maxBuffer: 8 * 1024 * 1024,
  })
  if (result.status !== 0) {
    throw new Error("Local Codex failed. Check the ChatGPT sign-in and the Codex CLI version.")
  }
}
