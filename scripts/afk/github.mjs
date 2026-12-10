import { setTimeout as sleep } from "node:timers/promises"
import { command, gitEnvironment } from "./git.mjs"

export const BOT = "afk-bot"
export const CATEGORY = "AFK Ideas"
export const LABELS = {
  "afk-idea": "bfdadc",
  "afk-approved": "0e8a16",
  "afk-rejected": "b60205",
  "afk-needs-info": "fbca04",
  "afk-spec": "5319e7",
  "afk-build": "0052cc",
}

const discussionFields = `
  id number title body url closed author { login }
  labels(first: 100) { nodes { name } }
`
const pageFields = "pageInfo { hasNextPage endCursor }"

export class GitHubError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

export class GitHub {
  constructor(repo, token, { request = fetch, pause = sleep, dryRun = false } = {}) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Expected an owner/repository GitHub name")
    if (!token) throw new Error("AFK_BOT_TOKEN is required")
    this.repo = repo
    this.path = `/repos/${repo}`
    this.getToken = typeof token === "function" ? token : () => token
    this.request = request
    this.pause = pause
    this.dryRun = dryRun
  }

  async api(path, { method = "GET", data, read = method === "GET", repeatable = read } = {}) {
    if (this.dryRun && !read) throw new Error("GitHub writes are disabled in dry run")
    for (let attempt = 0; attempt < 4; attempt++) {
      const token = await this.getToken()
      let response
      try {
        response = await this.request(`https://api.github.com${path}`, {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            accept: "application/vnd.github+json",
            "x-github-api-version": "2022-11-28",
            "content-type": "application/json",
          },
          body: data === undefined ? undefined : JSON.stringify(data),
          redirect: "error",
          signal: AbortSignal.timeout(30_000),
        })
      } catch {
        if (repeatable && attempt < 3) {
          await this.pause(1000 * 2 ** attempt)
          continue
        }
        throw new GitHubError("GitHub request interrupted. The next run will reconcile the result.")
      }
      const result = await response.json().catch(() => undefined)
      if (response.ok && !result?.errors && (result !== undefined || response.status === 204)) return result
      const retryAfter = response.headers.get("retry-after")
      const limited = response.status === 429 || (response.status === 403 && (
        retryAfter || response.headers.get("x-ratelimit-remaining") === "0" ||
        /rate limit/i.test(result?.message ?? "")
      )) || result?.errors?.some(error => error.type === "RATE_LIMITED" || /rate limit/i.test(error.message))
      if (attempt < 3 && (limited || (repeatable && (response.status >= 500 || !result)))) {
        const reset = response.headers.get("x-ratelimit-remaining") === "0"
          ? Number(response.headers.get("x-ratelimit-reset")) * 1000 - Date.now() : 0
        const delay = Math.max(Number(retryAfter) * 1000 || 0, reset, limited && !retryAfter && !reset ? 60_000 : 1000 * 2 ** attempt)
        if (delay <= 120_000) {
          await this.pause(delay)
          continue
        }
      }
      // Error bodies and request details may contain credentials or submitted content.
      throw new GitHubError(`GitHub API request failed (HTTP ${response.status}${result?.errors ? ", GraphQL error" : ""})`, response.status)
    }
  }

  gql(query, variables, { read = true, repeatable = read } = {}) {
    return this.api("/graphql", { method: "POST", data: { query, variables }, read, repeatable })
      .then(result => result.data)
  }

  async repoInfo() {
    return this.api(this.path)
  }

  async verifyIdentity(login = BOT) {
    const account = await this.api("/user")
    if (account.login !== login) throw new Error(`The token must belong to ${login}`)
    return account
  }

  async graphqlPages(getPage) {
    const rows = []
    let cursor = null
    do {
      const { nodes, pageInfo } = await getPage(cursor)
      rows.push(...nodes)
      cursor = pageInfo.hasNextPage ? pageInfo.endCursor : null
    } while (cursor)
    return rows
  }

  async restPages(path, query = {}) {
    const rows = []
    for (let page = 1; ; page++) {
      const params = new URLSearchParams({ ...query, per_page: "100", page: String(page) })
      const items = await this.api(`${this.path}${path}?${params}`)
      rows.push(...items)
      if (items.length < 100) return rows
    }
  }

  get repoVariables() {
    const [owner, name] = this.repo.split("/")
    return { owner, name }
  }

  async categories() {
    return this.graphqlPages(async cursor => {
      const { repository } = await this.gql(
        `query($owner:String!,$name:String!,$cursor:String) {
          repository(owner:$owner,name:$name) {
            discussionCategories(first:100,after:$cursor) { nodes { id name isAnswerable } ${pageFields} }
          }
        }`, { ...this.repoVariables, cursor })
      return repository.discussionCategories
    })
  }

  async list_discussions(label) {
    const discussions = await this.graphqlPages(async cursor => {
      const { repository } = await this.gql(
        `query($owner:String!,$name:String!,$cursor:String) {
          repository(owner:$owner,name:$name) {
            discussions(first:50,after:$cursor,states:[OPEN,CLOSED]) { nodes { ${discussionFields} } ${pageFields} }
          }
        }`, { ...this.repoVariables, cursor })
      return repository.discussions
    })
    return discussions.filter(discussion => !label || hasLabel(discussion, label))
  }

  async discussion(number) {
    const { repository } = await this.gql(`query($owner:String!,$name:String!,$number:Int!) {
      repository(owner:$owner,name:$name) { discussion(number:$number) { ${discussionFields} } }
    }`, { ...this.repoVariables, number })
    return repository.discussion
  }

  async discussionComments(id, includeReplies = false) {
    const comments = await this.graphqlPages(async cursor => {
      const { node } = await this.gql(`query($id:ID!,$cursor:String) {
        node(id:$id) { ... on Discussion {
          comments(first:100,after:$cursor) { nodes { id author { login } body replies { totalCount } } ${pageFields} }
        } }
      }`, { id, cursor })
      return node.comments
    })
    if (!includeReplies) return comments
    const threads = []
    for (const comment of comments) {
      threads.push(comment)
      if (!comment.replies.totalCount) continue
      threads.push(...await this.graphqlPages(async cursor => {
        const { node } = await this.gql(`query($id:ID!,$cursor:String) {
          node(id:$id) { ... on DiscussionComment {
            replies(first:100,after:$cursor) { nodes { id author { login } body } ${pageFields} }
          } }
        }`, { id: comment.id, cursor })
        return node.replies
      }))
    }
    return threads
  }

  updateDiscussionBody(discussion, body) {
    return this.gql(`mutation($id:ID!,$body:String!) {
      updateDiscussion(input:{discussionId:$id,body:$body}) { discussion { id } }
    }`, { id: discussion.id, body }, { read: false, repeatable: true })
  }

  async create_discussion(repositoryId, categoryId, title, body) {
    const { createDiscussion } = await this.gql(`mutation($input:CreateDiscussionInput!) {
      createDiscussion(input:$input) { discussion { ${discussionFields} } }
    }`, { input: { repositoryId, categoryId, title, body } }, { read: false })
    return createDiscussion.discussion
  }

  async labelIds() {
    return Object.fromEntries((await this.restPages("/labels")).map(label => [label.name, label.node_id]))
  }

  async changeLabel(item, labelId, operation) {
    if (!labelId) throw new Error("AFK label is missing. Run the setup script.")
    await this.gql(`mutation($id:ID!,$label:ID!) {
      ${operation}(input:{labelableId:$id,labelIds:[$label]}) { clientMutationId }
    }`, { id: item.node_id ?? item.id, label: labelId }, { read: false, repeatable: true })
  }

  add_label(item, labelId) {
    return this.changeLabel(item, labelId, "addLabelsToLabelable")
  }

  remove_label(item, labelId) {
    return this.changeLabel(item, labelId, "removeLabelsFromLabelable")
  }

  async comment(item, body) {
    if (item.url?.includes("/discussions/")) {
      return this.gql(`mutation($id:ID!,$body:String!) {
        addDiscussionComment(input:{discussionId:$id,body:$body}) { comment { id } }
      }`, { id: item.id, body }, { read: false })
    }
    return this.api(`${this.path}/issues/${item.number}/comments`, { method: "POST", data: { body } })
  }

  async listIssues() {
    return (await this.restPages("/issues", { state: "all" })).filter(item => !item.pull_request)
  }

  issue(number) {
    return this.api(`${this.path}/issues/${number}`)
  }

  create_issue(title, body) {
    return this.api(`${this.path}/issues`, { method: "POST", data: { title, body, labels: ["afk-spec"] } })
  }

  async linkedPr(issue, branch) {
    const pulls = await this.restPages("/pulls", { state: "all", per_page: "100" })
    const owner = this.repo.split("/")[0].toLowerCase()
    const reference = new RegExp(
      `\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)[ \\t]+(?:#${issue.number}\\b|https://github\\.com/${this.repo.replaceAll(".", "\\.")}/issues/${issue.number}\\b|${this.repo.replaceAll(".", "\\.")}#${issue.number}\\b)`,
      "i",
    )
    if (pulls.some(pull =>
      (pull.head.ref === branch && pull.head.repo?.owner.login.toLowerCase() === owner) ||
      reference.test(pull.body ?? ""))) return true
    const { node } = await this.gql(`query($id:ID!) {
      node(id:$id) { ... on Issue { closedByPullRequestsReferences(first:1,includeClosedPrs:true) { totalCount } } }
    }`, { id: issue.node_id })
    return Boolean(node?.closedByPullRequestsReferences?.totalCount)
  }

  fetchDefault(cwd, branch) {
    return authenticatedGit(this, cwd, [
      "fetch", "--no-tags", `https://github.com/${this.repo}.git`, `refs/heads/${branch}`,
    ])
  }

  async branchCommit(branch) {
    try {
      return await this.api(`${this.path}/commits/${encodeURIComponent(branch)}`)
    } catch (error) {
      if (error.status !== 404) throw error
      return null
    }
  }

  async implementationBranch(number, preferred) {
    const exact = await this.branchCommit(preferred)
    if (exact) return { branch: preferred, existing: exact }
    const refs = await this.restPages(`/git/matching-refs/heads/afk/${number}-`)
    if (refs.length > 1) throw new Error("More than one AFK branch exists for the issue")
    if (!refs.length) return { branch: preferred, existing: null }
    const branch = refs[0].ref.slice("refs/heads/".length)
    return { branch, existing: await this.branchCommit(branch) }
  }

  async publishMediaFile(path, contents, bot, defaultBranch) {
    const branch = "afk/media"
    if (branch === defaultBranch || !/^\d{8}T\d{6}Z\/[a-z0-9-]+\.(png|jpe?g|webp|mp4|webm)$/.test(path)) {
      throw new Error("Invalid AFK media destination")
    }
    const previous = await this.branchCommit(branch)
    const media = await this.api(`${this.path}/git/blobs`, {
      method: "POST", data: { content: contents.toString("base64"), encoding: "base64" },
    })
    const tree = await this.api(`${this.path}/git/trees`, {
      method: "POST", data: {
        ...(previous ? { base_tree: previous.commit.tree.sha } : {}),
        tree: [{ path, mode: "100644", type: "blob", sha: media.sha }],
      },
    })
    const identity = { name: bot.login, email: `${bot.id}+${bot.login}@users.noreply.github.com` }
    const commit = await this.api(`${this.path}/git/commits`, {
      method: "POST", data: {
        message: "Add AFK review media", tree: tree.sha, parents: previous ? [previous.sha] : [],
        author: identity, committer: identity,
      },
    })
    await this.api(previous ? `${this.path}/git/refs/heads/${branch}` : `${this.path}/git/refs`, {
      method: previous ? "PATCH" : "POST",
      data: previous ? { sha: commit.sha, force: false } : { ref: `refs/heads/${branch}`, sha: commit.sha },
    })
    return `[${path.split("/").at(-1)}](https://github.com/${this.repo}/blob/${commit.sha}/${path})`
  }

  async pushBranch(cwd, commit, branch, expectedDefault) {
    if (this.dryRun) throw new Error("GitHub writes are disabled in dry run")
    const { default_branch: currentDefault } = await this.repoInfo()
    if (!/^afk\/[1-9]\d*-[a-z0-9-]+$/.test(branch) || branch === currentDefault ||
        currentDefault !== expectedDefault || !/^[0-9a-f]{40}$/.test(commit)) {
      throw new Error("Refusing to push outside an AFK implementation branch")
    }
    const ref = `refs/heads/${branch}`
    // An empty lease requires the branch to be absent on GitHub.
    try {
      await authenticatedGit(this, cwd, [
        "push", "--no-verify", `--force-with-lease=${ref}:`,
        `https://github.com/${this.repo}.git`, `${commit}:${ref}`,
      ])
    } catch (error) {
      if ((await this.branchCommit(branch))?.sha !== commit) throw error
    }
  }

  create_pr(title, body, branch, base) {
    if (!/^afk\/[1-9]\d*-[a-z0-9-]+$/.test(branch) || branch === base) {
      throw new Error("Expected an AFK implementation branch distinct from the default branch")
    }
    return this.api(`${this.path}/pulls`, {
      method: "POST", data: { title, body, head: branch, base },
    })
  }
}

export function hasLabel(item, name) {
  return (item.labels?.nodes ?? item.labels ?? []).some(label => label.name === name)
}

const terms = value => new Set(
  String(value ?? "").toLowerCase().replace(/<!--.*?-->/gs, "")
    .replace(/https?:\/\/\S+/g, "").match(/[\p{L}\p{N}]+/gu) ?? [],
)
function similarity(left, right) {
  const overlap = [...left].filter(word => right.has(word)).length
  return overlap / (left.size + right.size - overlap || 1)
}

export function search_duplicates(idea, items) {
  const title = terms(idea.title)
  const body = terms(idea.body)
  return items.find(item => {
    const headline = similarity(title, terms(item.title))
    const content = similarity(body, terms(item.body))
    return headline === 1 || (headline >= 0.6 && content >= 0.25) || content >= 0.72
  })
}

async function authenticatedGit(client, cwd, args) {
  const token = await client.getToken()
  const env = {
    ...gitEnvironment(),
    GIT_CONFIG_COUNT: "2",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`,
    GIT_CONFIG_KEY_1: "http.followRedirects",
    GIT_CONFIG_VALUE_1: "false",
  }
  return command("git", args, { cwd, env })
}
