import { createPrivateKey, sign } from "node:crypto"
import { BOT, GitHub } from "./github.mjs"

const repositoryPermissions = {
  contents: "write",
  discussions: "write",
  issues: "write",
  pull_requests: "write",
  metadata: "read",
}

function appSigner(appId, pem, now) {
  if (!/^\d+$/.test(appId) || !pem) throw new Error("Set AFK_APP_ID and AFK_APP_PRIVATE_KEY")
  let key
  try {
    key = createPrivateKey(pem)
    if (key.asymmetricKeyType !== "rsa") throw new Error()
  } catch {
    throw new Error("AFK_APP_PRIVATE_KEY must be the GitHub App's RSA PEM private key")
  }
  return () => {
    const time = Math.floor(now() / 1000)
    const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url")
    const payload = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({ iat: time - 60, exp: time + 540, iss: appId })}`
    return `${payload}.${sign("RSA-SHA256", Buffer.from(payload), key).toString("base64url")}`
  }
}

export async function connectGitHub(repo, {
  env = process.env, dryRun = false, setup = false, now = Date.now, onSecret = () => {}, request,
} = {}) {
  const { AFK_APP_ID: appId, AFK_APP_PRIVATE_KEY: privateKey } = env
  if (!appId && !privateKey) {
    const token = setup ? env.AFK_SETUP_TOKEN ?? env.AFK_BOT_TOKEN : env.AFK_BOT_TOKEN
    if (!token) throw new Error("Configure AFK_APP_ID and AFK_APP_PRIVATE_KEY for the GitHub App")
    const client = new GitHub(repo, token, { dryRun, request })
    return { client, bot: await client.verifyIdentity(BOT) }
  }

  const appClient = new GitHub(repo, appSigner(appId, privateKey, now), { request })
  const app = await appClient.api("/app")
  const installation = await appClient.api(`${appClient.path}/installation`)
  if (app.id !== Number(appId) || installation.app_id !== app.id || !installation.id ||
      installation.suspended_at || !app.slug) {
    throw new Error("The configured GitHub App needs an active installation on the repository")
  }

  // Cache across concurrent API requests and refresh before an hour-long token expires.
  let current
  let pending
  const getToken = async () => {
    if (current && current.expiresAt > now() + 120_000) return current.token
    if (!pending) {
      const permissions = setup ? { ...repositoryPermissions, administration: "write" } : repositoryPermissions
      pending = appClient.api(`/app/installations/${installation.id}/access_tokens`, {
        method: "POST",
        repeatable: true,
        data: { repositories: [repo.split("/")[1]], permissions },
      }).then(result => {
        const expiresAt = Date.parse(result.expires_at)
        if (!result.token || !(expiresAt > now() + 120_000)) throw new Error("GitHub returned an invalid installation token")
        onSecret(result.token)
        current = { token: result.token, expiresAt }
        return current.token
      }).finally(() => { pending = undefined })
    }
    return pending
  }

  const client = new GitHub(repo, getToken, { dryRun, request })
  const login = `${app.slug}[bot]`
  const bot = await client.api(`/users/${encodeURIComponent(login)}`)
  if (bot.login !== login || bot.type !== "Bot" || !bot.id) {
    throw new Error("GitHub could not verify the App's bot account")
  }
  return { client, bot }
}
