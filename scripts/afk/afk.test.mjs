import { pathToFileURL } from "node:url"
import { dockerUserArgs, hostEnvironment } from "./host.mjs"
import { localModelConfig } from "./local-model.mjs"
import { generateKeyPairSync, verify } from "node:crypto"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { connectGitHub } from "./auth.mjs"
import { GitHub, hasLabel, search_duplicates } from "./github.mjs"
import { approvedIdea, branchName, Pipeline, readyToBuild } from "./pipeline.mjs"
import { Worker } from "./worker.mjs"

const repo = "ImDarkly/mova"
const api = (handler, options = {}) => new GitHub(repo, "test-secret", {
  request: async (url, opts) => {
    assert.equal(opts.headers.authorization, "Bearer test-secret")
    return handler(new URL(url), opts, JSON.parse(opts.body ?? "null"))
  },
  pause: async () => {},
  ...options,
})
const json = (body, status = 200, headers) =>
  new Response(JSON.stringify(body), { status, headers })
const page = (nodes, next = null) => ({ nodes, pageInfo: { hasNextPage: Boolean(next), endCursor: next } })
const label = name => ({ name })

test("identity check and paginated discussion reads use the bot token and include closed discussions", async () => {
  const cursors = []
  const client = api((url, opts, data) => {
    if (url.pathname === "/user") return json({ login: "afk-bot" })
    assert.equal(opts.method, "POST")
    assert.equal(url.pathname, "/graphql")
    assert.match(data.query, /discussions\(first:50,after:\$cursor,states:\[OPEN,CLOSED\]\)/)
    cursors.push(data.variables.cursor)
    const first = data.variables.cursor === null
    const node = { number: first ? 1 : 2, closed: !first, labels: {
      nodes: first ? [] : [label("afk-idea")],
    } }
    return json({ data: { repository: { discussions: page([node], first ? "next" : null) } } })
  }, { dryRun: true })
  await client.verifyIdentity()
  assert.deepEqual((await client.list_discussions("afk-idea")).map(item => item.number), [2])
  assert.deepEqual(cursors, [null, "next"])
  await assert.rejects(client.verifyIdentity("somebody-else"), /must belong/)
})

test("helper sends discussion mutations through GraphQL and issue/PR creation through REST", async () => {
  const calls = []
  const client = api((url, opts, data) => {
    calls.push({ path: url.pathname, data, method: opts.method })
    if (data.query?.includes("createDiscussion")) {
      return json({ data: { createDiscussion: { discussion: discussion(8, []) } } })
    }
    return json({ data: {} })
  })
  const item = await client.create_discussion("repo-node", "category-node", "A title", "A body")
  await client.add_label(item, "label-node")
  await client.remove_label(issue(9), "label-node")
  await client.comment(item, "A discussion comment")
  await client.comment(issue(9), "An issue comment")
  await client.create_issue("A title", "A spec")
  await client.create_pr("A title", "Fixes #9", "afk/9-a-title", "main")
  assert.equal(calls.length, 7)
  assert.deepEqual(calls[0].data.variables.input, {
    repositoryId: "repo-node", categoryId: "category-node", title: "A title", body: "A body",
  })
  assert.match(calls[1].data.query, /addLabelsToLabelable/)
  assert.match(calls[2].data.query, /removeLabelsFromLabelable/)
  assert.deepEqual(calls[2].data.variables, { id: "issue-9", label: "label-node" })
  assert.match(calls[3].data.query, /addDiscussionComment/)
  assert.equal(calls[4].path, "/repos/ImDarkly/mova/issues/9/comments")
  assert.deepEqual(calls[5].data.labels, ["afk-spec"])
  assert.deepEqual(calls[6].data, { title: "A title", body: "Fixes #9", head: "afk/9-a-title", base: "main" })
  assert.throws(() => client.create_pr("Bad", "Bad", "main", "main"), /AFK implementation branch/)
})

test("dry run blocks both REST and GraphQL mutations before any request", async () => {
  const client = api(() => assert.fail("request made"), { dryRun: true })
  await assert.rejects(client.create_issue("A title", "A spec"), /writes are disabled/)
  await assert.rejects(client.create_discussion("repo", "category", "Idea", "Body"), /writes are disabled/)
  await assert.rejects(client.pushBranch(".", "a".repeat(40), "afk/1-test", "main"), /writes are disabled/)
})

test("rate limit and safe read retries honor backoff and omit response secrets from errors", async () => {
  const pauses = []
  let calls = 0
  const client = api(() => {
    calls++
    if (calls === 1) return json({}, 429, { "Retry-After": "2" })
    if (calls === 2) throw new Error("test-secret")
    return json({ default_branch: "main" })
  }, { pause: async delay => pauses.push(delay) })
  assert.deepEqual(await client.repoInfo(), { default_branch: "main" })
  assert.deepEqual(pauses, [2000, 2000])
  let writes = 0
  const uncertain = api(() => {
    writes++
    return json({ message: "test-secret" }, 503)
  })
  await assert.rejects(uncertain.create_issue("test", "body"), error => {
    assert.equal(error.status, 503)
    assert.doesNotMatch(error.message, /test-secret/)
    return true
  })
  assert.equal(writes, 1)
})

test("closed items participate in dedupe and unrelated ideas stay distinct", () => {
  const first = { title: "Share room link easily", body: "Add copy button beside the room link in the lobby", closed: true }
  assert.equal(search_duplicates({ title: "Share the room link easily", body: "Add a copy button beside the room link in the lobby" }, [first]), first)
  assert.equal(search_duplicates({ title: "Fix tile sorting", body: "Sort each rack by tile score and letter" }, [first]), undefined)
})

test("approval is label-only and rejection or closing wins", () => {
  const idea = discussion(1, ["afk-idea"], { body: "Sounds good, approved!" })
  assert.equal(approvedIdea(idea), false)
  idea.labels.nodes.push(label("afk-approved"))
  assert.equal(approvedIdea(idea), true)
  assert.equal(approvedIdea({ ...idea, closed: true }), false)
  idea.labels.nodes.push(label("afk-rejected"))
  assert.equal(approvedIdea(idea), false)
  assert.equal(readyToBuild(issue(1), true), false)
  assert.equal(readyToBuild(issue(1), false), true)
  assert.equal(readyToBuild(issue(1, ["afk-spec", "afk-build"]), true), true)
  assert.equal(readyToBuild(issue(1, ["afk-spec", "afk-build", "afk-needs-info"]), false), false)
  assert.equal(branchName({ number: 9, title: "Éliminer les doublons!" }), "afk/9-eliminer-les-doublons")
})

test("ideate ranks ideas, skips duplicates and repairs a partial create without undoing opt-out", async () => {
  const discussions = [discussion(1, ["afk-idea"], { title: "Modal escape", closed: true })]
  const { pipeline, client } = fixture({ discussions, maxIdeas: 2 })
  pipeline.worker.scan = (_path, consume) => consume({ ideas: [
    candidate("Modal escape"),
    candidate("Sort scores", "low", "high"),
    candidate("Lobby invitations", "high", "low"),
    candidate("Theme switcher", "medium", "medium"),
  ] }, "/media")
  const add = client.add_label
  let interrupted = false
  client.add_label = async (item, name) => {
    if (!interrupted && item.title === "Lobby invitations") {
      interrupted = true
      throw new Error("interrupted after create")
    }
    await add(item, name)
  }
  await pipeline.ideate()
  assert.deepEqual(discussions.map(item => item.title), ["Modal escape", "Lobby invitations", "Theme switcher"])
  assert.equal(hasLabel(discussions[1], "afk-idea"), false)
  await pipeline.ideate()
  assert.equal(hasLabel(discussions[1], "afk-idea"), true)
  assert.equal(discussions.length, 4)
  await client.remove_label(discussions[1], "afk-idea")
  await pipeline.ideate()
  assert.equal(discussions.length, 4)
  assert.equal(hasLabel(discussions[1], "afk-idea"), false)
})

test("spec reconciles a partial issue write and the build gate controls publishing", async () => {
  const discussions = [
    discussion(1, ["afk-idea", "afk-approved"]),
    discussion(2, ["afk-idea"], { body: "Sounds good!" }),
  ]
  const { pipeline, client, issues, prs } = fixture({ discussions })
  const comment = client.comment
  let interrupted = false
  client.comment = async (...args) => {
    await comment(...args)
    if (!interrupted) {
      interrupted = true
      throw new Error("interrupted after comment")
    }
  }
  await pipeline.spec()
  await pipeline.spec()
  await pipeline.spec()
  assert.equal(issues.length, 1)
  assert.match(issues[0].body, /Context[\s\S]*Acceptance criteria[\s\S]*- \[ \] /)
  assert.equal((await client.discussionComments(discussions[0].id)).length, 1)
  assert.equal(hasLabel(discussions[0], "afk-approved"), false)
  assert.equal(hasLabel(discussions[0], "afk-spec"), true)
  await pipeline.build()
  assert.equal(prs.length, 0)
  await client.add_label(issues[0], "afk-build")
  await pipeline.build()
  await pipeline.build()
  assert.equal(prs.length, 1)
  assert.equal(prs[0].body, "Fixes #10")
  const ungated = fixture({ issues: [issue(90)], gate: false })
  await ungated.pipeline.build()
  assert.equal(ungated.prs.length, 1)
})

test("needs-info answers once and failed builds pause without opening a PR", async () => {
  const idea = discussion(1, ["afk-idea", "afk-needs-info"])
  const pending = issue(2, ["afk-spec", "afk-build"])
  const { pipeline, client, prs } = fixture({ discussions: [idea], issues: [pending] })
  await client.comment(idea, "Could you explain the impact?", "human")
  pipeline.worker.answer = async (_idea, questions) => {
    assert.deepEqual(questions, ["Could you explain the impact?"])
    return { answer: "The issue adds one extra step." }
  }
  await pipeline.spec()
  await pipeline.spec()
  assert.equal(hasLabel(idea, "afk-needs-info"), false)
  assert.equal((await client.discussionComments(idea.id)).length, 2)
  pipeline.worker.build = () => { throw new Error("Tests failed after two attempts") }
  await pipeline.build()
  await pipeline.build()
  assert.equal(prs.length, 0)
  assert.equal(hasLabel(pending, "afk-needs-info"), true)
  assert.equal((await client.restPages("/issues/2/comments")).length, 1)
})

test("dry plan prints all three stages without writes", async () => {
  const { pipeline, log, client } = fixture({
    discussions: [discussion(1, ["afk-idea", "afk-approved"])],
    issues: [issue(5)], dryRun: true, gate: false,
  })
  for (const method of ["create_discussion", "create_issue", "create_pr", "add_label", "remove_label", "comment", "pushBranch"]) {
    client[method] = () => assert.fail(`unexpected write: ${method}`)
  }
  await pipeline.ideate()
  await pipeline.spec()
  await pipeline.build()
  assert.equal(pipeline.failed, false)
  assert.ok(log.some(line => line.includes("Would create Discussion")))
  assert.ok(log.some(line => line.includes("Would create spec Issue")))
  assert.ok(log.some(line => line.includes("Would open PR") && line.includes("afk/5-")))
  assert.ok(log.some(line => line.includes("after the planned Issue receives a number")))
})

test("build snapshots the base and commits verified changes with the bot identity", async t => {
  const dir = mkdtempSync(join(tmpdir(), "afk-build-test-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim()
  git("init", "--quiet")
  writeFileSync(join(dir, "app.js"), "export const score = 0\n")
  git("add", "app.js")
  git("-c", "user.name=Human", "-c", "user.email=human@example.org", "commit", "-qm", "Base")
  const base = git("rev-parse", "HEAD")
  const worker = new Worker(dir, base, dir, null, "bot@example.org")
  worker.model = work => {
    writeFileSync(join(work, "app.js"), "export const score = 1\n")
    writeFileSync(join(work, "app.test.js"), "// regression test\n")
    return { summary: "Change the score.", limitations: "", uiChanged: false, screenshots: [] }
  }
  worker.container = (_work, _output, args) => {
    assert.match(args.at(-1), /npm run lint && npm run typecheck && npm test/)
    return { ok: true }
  }
  const { commit, body } = await worker.build(issue(9))
  assert.equal(git("rev-parse", `${commit}^`), base)
  assert.equal(git("show", "-s", "--format=%an <%ae>", commit), "afk-bot <bot@example.org>")
  assert.match(body, /^Fixes #9/)
  assert.equal(readFileSync(join(dir, "app.js"), "utf8"), "export const score = 0\n")
})

function discussion(number, labels, fields = {}) {
  return {
    id: `discussion-${number}`, number, url: `https://github.com/${repo}/discussions/${number}`,
    title: `Idea ${number}`, body: "Idea body", closed: false, author: { login: "afk-bot" },
    labels: { nodes: labels.map(label) }, ...fields,
  }
}

function issue(number, labels = ["afk-spec"], body = "") {
  return {
    id: number, node_id: `issue-${number}`, number, body, title: `Spec ${number}`,
    html_url: `https://github.com/${repo}/issues/${number}`, state: "open", labels: labels.map(label),
  }
}

function candidate(title, impact = "medium", effort = "low") {
  return {
    title, problem: `Testing ${title}`, evidence: `A distinct repro for ${title}`, proposal: `Update ${title}`,
    prototype: "sample.png", impact, effort, justification: "One afternoon",
  }
}

function fixture({ discussions = [], issues = [], gate = true, dryRun = false, maxIdeas = 3 } = {}) {
  const log = []
  const prs = []
  const comments = new Map()
  const labels = Object.fromEntries(["idea", "approved", "rejected", "needs-info", "spec", "build"].map(key => {
    const name = `afk-${key}`
    return [name, name]
  }))
  const info = { default_branch: "main", node_id: "repo", has_discussions: true }
  const client = {
    list_discussions: async () => discussions.slice(),
    listIssues: async () => issues.slice(),
    categories: async () => [{ id: "category", name: "AFK Ideas", isAnswerable: false }],
    add_label: async (item, name) => {
      if (!hasLabel(item, name)) (item.labels.nodes ?? item.labels).push(label(name))
    },
    remove_label: async (item, name) => {
      const values = item.labels.nodes ?? item.labels
      const index = values.findIndex(value => value.name === name)
      if (index >= 0) values.splice(index, 1)
    },
    create_discussion: async (_repo, _category, title, body) => {
      const item = discussion(discussions.length + 1, [], { title, body })
      discussions.push(item)
      return item
    },
    updateDiscussionBody: async (item, body) => { item.body = body },
    discussion: async number => discussions.find(item => item.number === number),
    discussionComments: async id => comments.get(id) ?? [],
    comment: async (item, body, login = "afk-bot") => {
      const id = item.id
      const values = comments.get(id) ?? []
      values.push({ id: String(values.length), author: { login }, user: { login }, body })
      comments.set(id, values)
    },
    restPages: async path => comments.get(Number(path.split("/")[2])) ?? [],
    create_issue: async (title, body) => {
      const item = { ...issue(issues.length + 10, ["afk-spec"], body), title }
      issues.push(item)
      return item
    },
    linkedPr: async item => prs.some(pr => pr.body === `Fixes #${item.number}`),
    implementationBranch: async (_number, preferred) => ({ branch: preferred, existing: null }),
    issue: async number => issues.find(item => item.number === number),
    pushBranch: async () => {},
    repoInfo: async () => info,
    create_pr: async (title, body, branch) => {
      const pr = { title, body, branch, number: prs.length + 100 }
      prs.push(pr)
      return pr
    },
  }
  const worker = {
    scan: (_path, consume) => consume({ ideas: [candidate("Something to improve")] }, "/media"),
    publishMedia: () => "sample.png",
    spec: async () => ({
      context: "Summary", requirements: ["Require a button"], acceptance: ["Button works"], files: ["src/App.tsx"],
      testPlan: { unit: "Run unit tests", integration: "Run UI tests", manual: "Click it" }, outOfScope: ["Other screens"],
    }),
    build: async item => ({ commit: "a".repeat(40), body: `Fixes #${item.number}` }),
  }
  const config = { gate, dryRun, maxIdeas, maxPrs: 2 }
  const pipeline = new Pipeline({ client, worker, info, labels, config, log: line => log.push(line) })
  return { pipeline, client, issues, prs, log }
}

test("the repo CLI plans discussions, issues and PRs and redacts its run log", t => {
  const dir = mkdtempSync(join(tmpdir(), "afk-cli-test-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const report = join(dir, "ideas.json")
  writeFileSync(report, JSON.stringify({ ideas: [candidate("Do more with test-secret")] }))
  writeFileSync(join(dir, "sample.png"), Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2cAAAAASUVORK5CYII=",
    "base64",
  ))
  const setup = join(dir, "mock-fetch.mjs")
  const idea = discussion(1, ["afk-idea", "afk-approved"])
  writeFileSync(setup, `
    const idea = ${JSON.stringify(idea)}
    const page = nodes => ({ nodes, pageInfo: { hasNextPage: false } })
    const ok = data => new Response(JSON.stringify(data))
    globalThis.fetch = async (target, options) => {
      const url = new URL(target)
      if (url.pathname === "/graphql") {
        const { query } = JSON.parse(options.body)
        if (!query.startsWith("query")) throw new Error("unexpected mutation")
        let data
        if (query.includes("discussions(")) data = { repository: { discussions: page([idea]) } }
        if (query.includes(" discussion(")) data = { repository: { discussion: idea } }
        if (query.includes("comments(")) data = { node: { comments: page([]) } }
        if (query.includes("discussionCategories(")) data = { repository: {
          discussionCategories: page([{ name: "AFK Ideas", id: "category", isAnswerable: false }]),
        } }
        if (!data) throw new Error("unexpected query")
        return ok({ data })
      }
      if (options.method !== "GET") throw new Error("unexpected write")
      if (url.pathname === "/user") return ok({ login: "afk-bot" })
      if (/\\/(issues|labels)$/.test(url.pathname)) return ok([])
      return ok({ default_branch: "main", has_discussions: true })
    }
  `)
  cpSync(import.meta.dirname, join(dir, "scripts/afk"), { recursive: true })
  execFileSync("git", ["init", "--quiet"], { cwd: dir })
  execFileSync("git", ["remote", "add", "origin", `https://github.com/${repo}.git`], { cwd: dir })
  const stdout = execFileSync(process.execPath, ["--import", pathToFileURL(setup).href, "scripts/afk/run.mjs", "all", "--dry-run"], {
    cwd: dir,
    env: { ...process.env, AFK_BOT_TOKEN: "test-secret", AFK_APP_ID: "", AFK_APP_PRIVATE_KEY: "", AFK_CODEX_HOME: "", AFK_SCAN_REPORT: report,
      AFK_OUTPUT_DIR: dir, AFK_SPEC_GATE: "false", AFK_MAX_IDEAS: "3", AFK_MAX_PRS: "2" },
    encoding: "utf8",
  })
  const log = readFileSync(join(dir, `afk-run-${new Date().toISOString().slice(0, 10)}.md`), "utf8")
  for (const result of [stdout, log]) {
    assert.match(result, /Would create Discussion.*\[redacted\]/)
    assert.match(result, /Would create spec Issue/)
    assert.match(result, /Would open PR/)
    assert.doesNotMatch(result, /test-secret/)
  }
})

test("build resumes a previously pushed bot branch and caps PRs per run", async () => {
  const issues = [17, 18, 19].map(number => issue(number, ["afk-spec", "afk-build"]))
  const { pipeline, client, prs } = fixture({ issues })
  const implementationBranch = client.implementationBranch
  client.implementationBranch = (number, preferred) => number === 17 ? {
    branch: "afk/17-old-title",
    existing: {
      author: { login: "afk-bot" },
      commit: { message: "AFK: implement issue #17\n\n<!-- afk-build:17 -->\n\nFixes #17\n\nOriginal summary." },
    },
  } : implementationBranch(number, preferred)
  const build = pipeline.worker.build
  pipeline.worker.build = item => {
    assert.notEqual(item.number, 17)
    return build(item)
  }
  await pipeline.build()
  assert.equal(prs.length, 2)
  assert.equal(prs[0].branch, "afk/17-old-title")
  assert.match(prs[0].body, /^Fixes #17/)
  assert.equal(prs[1].body, "Fixes #18")
})

test("the built-in scan prototypes only selected ideas and requires a screenshot before publishing", async () => {
  const discussions = [discussion(1, ["afk-idea"], { title: "Known duplicate", closed: true })]
  const { pipeline, issues, log } = fixture({ discussions, maxIdeas: 2 })
  const seen = []
  pipeline.worker.scan = (_path, consume) => consume({
    coverage: ["Ran the browser scan"],
    ideas: [
      candidate("Theme switcher", "low", "high"),
      candidate("Known duplicate", "high", "low"),
      candidate("Lobby invitations", "high", "low"),
      { ...candidate("Tile contrast", "medium", "low"), evidenceMedia: [] },
    ],
  }, "/media", async idea => {
    seen.push(idea.title)
    if (idea.title === "Lobby invitations") throw new Error("Could not capture the proposed state")
    return { media: "[prototype.png](https://example.org/run)", verification: "The active tile is visible." }
  })
  await pipeline.ideate()
  assert.deepEqual(seen, ["Lobby invitations", "Tile contrast"])
  assert.equal(discussions.length, 2)
  assert.equal(discussions[1].title, "Tile contrast")
  assert.match(discussions[1].body, /## Prototype\n\n\[prototype\.png\][\s\S]*The active tile is visible/)
  assert.ok(log.some(line => line.includes("Ran the browser scan")))
  assert.equal(issues.length, 0)
})

test("dry run with the built-in scan plans screenshots without creating prototypes", async () => {
  const { pipeline, log } = fixture({ dryRun: true })
  pipeline.worker.scan = (_path, consume) => consume({ ideas: [candidate("Show the rack")] }, "/media", () =>
    assert.fail("dry runs should not build the prototype"))
  await pipeline.ideate()
  assert.equal(pipeline.failed, false)
  assert.ok(log.some(line => line.includes("after capturing its prototype screenshot")))
})

test("prototype source is discarded and only the validated screenshot reaches the artifacts", async t => {
  const dir = mkdtempSync(join(tmpdir(), "afk-prototype-test-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim()
  git("init", "--quiet")
  writeFileSync(join(dir, "app.js"), "export const message = 'original'\n")
  git("add", "app.js")
  git("-c", "user.name=Human", "-c", "user.email=human@example.org", "commit", "-qm", "Base")
  const artifacts = join(dir, "artifacts")
  const worker = new Worker(dir, git("rev-parse", "HEAD"), artifacts, "https://example.org/run")
  const screenshot = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2cAAAAASUVORK5CYII=",
    "base64",
  )
  let fake = true
  const workingCopies = []
  worker.model = (work, output) => {
    assert.equal(readFileSync(join(work, "app.js"), "utf8"), "export const message = 'original'\n")
    workingCopies.push(work)
    writeFileSync(join(work, "app.js"), "export const message = 'prototype'\n")
    writeFileSync(join(output, "example.png"), fake ? "not a screenshot" : screenshot)
    return { screenshot: "example.png", verification: "The screenshot shows the new message." }
  }
  await assert.rejects(worker.prototype({ key: "example" }), /does not contain a supported image/)
  fake = false
  assert.deepEqual(await worker.prototype({ key: "example" }), {
    media: "[idea-example.png](https://example.org/run)",
    verification: "The screenshot shows the new message.",
  })
  assert.deepEqual(readFileSync(join(artifacts, "idea-example.png")), screenshot)
  assert.equal(readFileSync(join(dir, "app.js"), "utf8"), "export const message = 'original'\n")
  for (const work of workingCopies) assert.throws(() => readFileSync(join(work, "app.js")), { code: "ENOENT" })
})

test("GitHub App tokens are scoped, refreshed, and used without a machine account", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 })
  let now = Date.parse("2026-12-10T00:00:00Z")
  const secrets = []
  const login = "mova-afk[bot]"
  const { client, bot } = await connectGitHub(repo, {
    env: { AFK_APP_ID: "123", AFK_APP_PRIVATE_KEY: privateKey.export({ type: "pkcs1", format: "pem" }) },
    now: () => now,
    dryRun: true,
    onSecret: secret => secrets.push(secret),
    request: async (target, options) => {
      const path = new URL(target).pathname
      const token = options.headers.authorization.slice("Bearer ".length)
      if (path === "/app" || path.endsWith("/installation") || path.endsWith("/access_tokens")) {
        const [header, payload, signature] = token.split(".")
        assert.ok(verify("RSA-SHA256", Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, "base64url")))
        assert.equal(JSON.parse(Buffer.from(payload, "base64url")).iss, "123")
        if (path === "/app") return json({ id: 123, slug: "mova-afk" })
        if (path.endsWith("/installation")) return json({ id: 42, app_id: 123 })
        assert.equal(path, "/app/installations/42/access_tokens")
        assert.deepEqual(JSON.parse(options.body), {
          repositories: ["mova"],
          permissions: { contents: "write", discussions: "write", issues: "write", pull_requests: "write", metadata: "read" },
        })
        return json({ token: `installation-${secrets.length + 1}`, expires_at: new Date(now + 3_600_000).toISOString() })
      }
      assert.equal(token, secrets.at(-1))
      if (path === `/users/${encodeURIComponent(login)}`) return json({ login, id: 456, type: "Bot" })
      assert.equal(path, "/repos/ImDarkly/mova")
      return json({ default_branch: "main" })
    },
  })
  assert.equal(bot.login, login)
  assert.deepEqual(secrets, ["installation-1"])
  await client.repoInfo()
  assert.deepEqual(secrets, ["installation-1"])
  now += 3_550_000
  await Promise.all([client.repoInfo(), client.repoInfo()])
  assert.deepEqual(secrets, ["installation-1", "installation-2"])
  await assert.rejects(client.create_issue("a spec", "body"), /writes are disabled/)
})

test("local media uses a separate branch and produces an immutable review link", async () => {
  const calls = []
  const client = api((url, opts, data) => {
    calls.push({ path: url.pathname, method: opts.method, data })
    if (url.pathname.includes("/commits/")) return json({}, 404)
    if (url.pathname.endsWith("/blobs")) return json({ sha: "blob" })
    if (url.pathname.endsWith("/trees")) return json({ sha: "tree" })
    if (url.pathname.endsWith("/commits")) return json({ sha: "media-commit" })
    return json({})
  })
  const bot = { id: 12, login: "mova-afk[bot]" }
  const link = await client.publishMediaFile("20261210T000000Z/idea-room.png", Buffer.from("image"), bot, "main")
  assert.equal(link, "[idea-room.png](https://github.com/ImDarkly/mova/blob/media-commit/20261210T000000Z/idea-room.png)")
  assert.equal(calls[3].data.parents.length, 0)
  assert.equal(calls[3].data.author.name, bot.login)
  assert.deepEqual(calls.at(-1).data, { ref: "refs/heads/afk/media", sha: "media-commit" })
  await assert.rejects(client.publishMediaFile("20261210T000000Z/idea-room.png", Buffer.from("image"), bot, "afk/media"),
    /Invalid AFK media destination/)
})

test("the local model uses ChatGPT sign-in with a sandbox and excludes GitHub credentials", { skip: process.platform === "win32" }, async t => {
  const dir = mkdtempSync(join(tmpdir(), "afk-local-model-test-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const shim = join(dir, "codex")
  writeFileSync(shim, `#!/bin/sh
set -eu
[ -z "${"$"}{AFK_APP_PRIVATE_KEY:-}" ]
[ -z "${"$"}{CODEX_API_KEY:-}" ]
[ "$CODEX_HOME" != "$HOME" ]
for argument in "$@"; do
  case "$argument" in
    --dangerously-bypass-approvals-and-sandbox) exit 1 ;;
  esac
done
printf '%s\n' "$@"
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--output-last-message" ]; then
    printf '{"ok":true}' > "$2"
    exit 0
  fi
  shift
done
exit 1
`, { mode: 0o700 })
  const workerUrl = new URL("./worker.mjs", import.meta.url)
  const data = execFileSync(process.execPath, ["--input-type=module", "-e", `
    import { Worker } from ${JSON.stringify(workerUrl.href)}
    const worker = new Worker(".", null, null, null)
    console.log(JSON.stringify(worker.model(${JSON.stringify(dir)}, ${JSON.stringify(dir)}, "Work in /repo", {})))
  `], {
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, AFK_CODEX_HOME: join(dir, "session"),
      AFK_APP_PRIVATE_KEY: "test-private-key", CODEX_API_KEY: "test-api-key" },
    encoding: "utf8",
  })
  assert.deepEqual(JSON.parse(data), { ok: true })
})

test("Windows worker has an isolated Codex profile and requires no POSIX user IDs", () => {
  const home = "C:\\Users\\AFK User"
  const local = `${home}\\AppData\\Local`
  const work = `${local}\\Temp\\mova-afk\\repo`
  const output = `${local}\\Temp\\mova-afk\\output`
  const profile = `${local}\\mova-afk\\codex`
  const variables = {
    Path: "C:\\Tools;C:\\Windows\\System32",
    SystemRoot: "C:\\Windows", UserProfile: home, LOCALAPPDATA: local,
    AFK_CODEX_BIN: "C:\\Tools\\codex.exe", AFK_CODEX_HOME: profile,
    AFK_APP_PRIVATE_KEY: "github-key", CODEX_API_KEY: "openai-key",
  }
  const config = localModelConfig(work, output, { platform: "win32", source: variables, home })
  assert.equal(config.program, "C:\\Tools\\codex.exe")
  assert.equal(config.env.Path, variables.Path)
  assert.equal(config.env.SystemRoot, "C:\\Windows")
  assert.equal(config.env.TEMP, `${local}\\Temp\\mova-afk`)
  assert.equal(config.env.CODEX_HOME, profile)
  assert.equal(config.env.PLAYWRIGHT_BROWSERS_PATH, `${local}\\ms-playwright`)
  assert.equal(config.env.AFK_APP_PRIVATE_KEY, undefined)
  assert.equal(config.env.CODEX_API_KEY, undefined)
  assert.ok(config.config.includes('windows.sandbox="mxc"'))
  assert.ok(config.config.includes("windows.allow_mxc=true"))
  const elevated = localModelConfig(work, output, { platform: "win32", source: variables, home, windowsSandbox: "elevated" })
  assert.ok(elevated.config.includes('windows.sandbox="elevated"'))
  assert.ok(elevated.config.includes("windows.allow_mxc=false"))
  assert.ok(elevated.config.some(arg => arg.includes(`${JSON.stringify(profile)} = "deny"`)))
  assert.ok(config.config.some(arg => arg.includes(`${JSON.stringify(profile)} = "deny"`)))
  assert.deepEqual(dockerUserArgs("win32", {}), [])
  assert.deepEqual(hostEnvironment("win32", variables), {
    Path: variables.Path, SystemRoot: "C:\\Windows", UserProfile: home, LOCALAPPDATA: local,
  })
})

test("the local command loads saved credentials and defaults to a dry run", t => {
  const dir = mkdtempSync(join(tmpdir(), "afk-local-command-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const scripts = join(dir, "scripts", "afk")
  const local = process.platform === "win32" ? join(dir, "mova-afk") : join(dir, ".config/mova-afk")
  mkdirSync(scripts, { recursive: true })
  mkdirSync(local, { recursive: true })
  cpSync(join(import.meta.dirname, "local.mjs"), join(scripts, "local.mjs"))
  writeFileSync(join(local, "runner.env"), "AFK_APP_ID=123\nAFK_APP_PRIVATE_KEY=test\n")
  writeFileSync(join(scripts, "run.mjs"), `
    console.log(JSON.stringify({ args: process.argv.slice(2), appConfigured: !!process.env.AFK_APP_ID }))
  `)
  const env = { ...process.env, HOME: dir, LOCALAPPDATA: dir }
  delete env.AFK_APP_ID
  delete env.AFK_APP_PRIVATE_KEY
  const run = (...args) => JSON.parse(execFileSync(process.execPath, [join(scripts, "local.mjs"), ...args], {
    cwd: dir, env, encoding: "utf8",
  }))
  assert.deepEqual(run(), { args: ["all", "--dry-run"], appConfigured: true })
  assert.deepEqual(run("--live"), { args: ["all"], appConfigured: true })
})
