import { createHash } from "node:crypto"
import { BOT, CATEGORY, hasLabel, search_duplicates } from "./github.mjs"

const ratings = { low: 1, medium: 2, high: 3 }
const ideaMarker = key => `<!-- afk-idea:${key} -->`
const pendingLabel = "<!-- afk-idea-label-pending -->"
const specMarker = number => `<!-- afk-spec:${number} -->`
const digest = value => createHash("sha256").update(value).digest("hex").slice(0, 20)

export function approvedIdea(discussion) {
  return !discussion.closed && hasLabel(discussion, "afk-idea") &&
    hasLabel(discussion, "afk-approved") && !hasLabel(discussion, "afk-rejected")
}

export function readyToBuild(issue, gate) {
  return issue.state === "open" && hasLabel(issue, "afk-spec") &&
    !hasLabel(issue, "afk-needs-info") && (!gate || hasLabel(issue, "afk-build"))
}

export function branchName(issue) {
  const slug = issue.title.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "")
  return `afk/${issue.number}-${slug || "implementation"}`
}

function text(value, field) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Missing ${field}`)
  return value.trim()
}

function list(value, field) {
  if (!Array.isArray(value) || !value.length) throw new Error(`Missing ${field}`)
  return value.map(item => text(item, field))
}

function formatIdea(candidate) {
  const title = text(candidate.title, "idea title").replace(/[\r\n]+/g, " ")
  if (title.length > 200) throw new Error("Idea title exceeds 200 characters")
  const { impact, effort } = candidate
  if (!Object.hasOwn(ratings, impact) || !Object.hasOwn(ratings, effort)) {
    throw new Error("Impact and effort must each be low, medium, or high")
  }
  const problem = text(candidate.problem, "problem")
  const evidence = text(candidate.evidence, "evidence")
  const proposal = text(candidate.proposal, "proposal")
  const justification = text(candidate.justification, "impact and effort justification")
  return {
    ...candidate, title, problem, evidence, proposal, justification,
    key: digest(title.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim() || title),
    score: ratings[impact] / ratings[effort],
    body: `${problem}\n\n${evidence}\n\n${proposal}`,
  }
}

function discussionBody(idea, media, evidenceMedia) {
  return [
    ideaMarker(idea.key), pendingLabel, "## Problem", idea.problem, "## Evidence",
    [idea.evidence, ...evidenceMedia].join("\n\n"), "## Proposal", idea.proposal,
    "## Prototype", media, "## Impact / effort",
    `Impact **${idea.impact}**, effort **${idea.effort}**. ${idea.justification}`,
  ].join("\n\n")
}

function issueBody(discussion, spec) {
  const bullets = (value, field, prefix = "- ") =>
    list(value, field).map(line => prefix + line.replace(/\s+/g, " ")).join("\n")
  return [
    specMarker(discussion.number), "## Context", `[${discussion.title}](${discussion.url})\n\n${text(spec.context, "context")}`,
    "## Requirements", bullets(spec.requirements, "requirements"),
    "## Acceptance criteria", bullets(spec.acceptance, "acceptance criteria", "- [ ] "),
    "## Files likely touched (guess)", bullets(spec.files, "files"),
    "## Test plan", ["unit", "integration", "manual"]
      .map(kind => `- **${kind}** — ${text(spec.testPlan?.[kind], kind + " test plan")}`).join("\n"),
    "## Out of scope", bullets(spec.outOfScope, "out of scope"),
  ].join("\n\n")
}

function linkedIssue(discussion, issues) {
  return issues.find(issue => issue.body?.includes(specMarker(discussion.number)) ||
    (hasLabel(issue, "afk-spec") && (issue.body ?? "").split(/[^\w:/.-]+/)
      .some(word => word.replace(/[./]+$/, "") === discussion.url)))
}

export class Pipeline {
  constructor({ client, worker, info, labels, config, log, cwd, botLogin = BOT }) {
    Object.assign(this, { client, worker, info, labels, config, log, cwd, botLogin })
    this.plannedIssues = []
    this.failed = false
  }

  async tryItem(description, run) {
    try {
      await run()
    } catch (error) {
      this.failed = true
      this.log(`${description} failed. ${error.message}`)
    }
  }

  add(item, label) {
    return this.client.add_label(item, this.labels[label])
  }

  remove(item, label) {
    return this.client.remove_label(item, this.labels[label])
  }

  async ideate(reportPath) {
    const { client, config, info } = this
    const [discussions, issues] = await Promise.all([client.list_discussions(), client.listIssues()])
    const pool = [...discussions, ...issues].filter(item =>
      hasLabel(item, "afk-idea") || hasLabel(item, "afk-spec") ||
      (item.author?.login === this.botLogin && /^<!-- afk-idea:[a-f0-9]{20} -->/.test(item.body)),
    )
    for (const discussion of discussions.filter(item => item.author?.login === this.botLogin &&
      /^<!-- afk-idea:[a-f0-9]{20} -->/.test(item.body) && !item.closed &&
      item.body.includes(pendingLabel) && !hasLabel(item, "afk-rejected") && !hasLabel(item, "afk-spec"))) {
      await this.tryItem(`Repair discussion #${discussion.number}`, async () => {
        if (!config.dryRun) {
          if (!hasLabel(discussion, "afk-idea")) await this.add(discussion, "afk-idea")
          await client.updateDiscussionBody(discussion, discussion.body.replace(pendingLabel + "\n\n", ""))
        }
        this.log(`${config.dryRun ? "Would restore" : "Restored"} afk-idea on #${discussion.number}`)
      })
    }
    await this.worker.scan(reportPath, async (report, mediaDir, prototype) => {
      for (const [field, prefix] of [["coverage", "Scan"], ["deferred", "Deferred"]]) {
        for (const note of Array.isArray(report?.[field]) ? report[field] : []) {
          if (typeof note === "string") this.log(`${prefix}: ${note.slice(0, 600)}`)
        }
      }
      if (!Array.isArray(report?.ideas)) throw new Error("Scan must return an ideas array")
      const ideas = []
      for (const candidate of report.ideas) {
        await this.tryItem("Invalid scan candidate", async () => ideas.push(formatIdea(candidate)))
      }
      ideas.sort((a, b) => b.score - a.score)
      const category = config.maxIdeas && info.has_discussions && ideas.length
        ? (await client.categories()).find(item => item.name === CATEGORY && !item.isAnswerable)
        : null
      if (config.maxIdeas && ideas.length && !category) {
        if (!config.dryRun) throw new Error("AFK Ideas discussion category is missing")
        this.log("AFK Ideas discussion category is missing. Run setup before publishing.")
      }
      let attempts = 0
      for (const idea of ideas) {
        await this.tryItem(`Idea “${idea.title}”`, async () => {
          const duplicate = pool.find(item => item.body?.includes(ideaMarker(idea.key))) ?? search_duplicates(idea, pool)
          if (duplicate) {
            this.log(`Skipped duplicate “${idea.title}” (matches “${duplicate.title}”)`)
            return
          }
          if (attempts >= config.maxIdeas) {
            this.log(`Skipped “${idea.title}” at the idea cap`)
            return
          }
          const files = idea.evidenceMedia ?? []
          if (!Array.isArray(files)) throw new Error("Expected an array of evidence media filenames")
          const evidenceMedia = []
          for (const [index, file] of files.entries()) {
            evidenceMedia.push(await this.worker.publishMedia(mediaDir, text(file, "evidence media filename"),
              `evidence-${idea.key}-${index + 1}`, config.dryRun))
          }
          attempts++
          // Include attempted writes even if GitHub accepted the create before a network failure.
          pool.push(idea)
          let media
          if (!prototype) {
            media = await this.worker.publishMedia(mediaDir, text(idea.prototype, "prototype"), `idea-${idea.key}`, config.dryRun, true)
          } else if (!config.dryRun) {
            const result = await prototype(idea)
            media = `${result.media}\n\n${result.verification}`
          }
          if (config.dryRun) {
            this.log(`Would create Discussion “${idea.title}” in AFK Ideas with afk-idea${prototype ? " after capturing its prototype screenshot" : ""}`)
            return
          }
          const body = discussionBody(idea, media, evidenceMedia)
          const discussion = await client.create_discussion(info.node_id, category.id, idea.title, body)
          await this.add(discussion, "afk-idea")
          await client.updateDiscussionBody(discussion, body.replace(pendingLabel + "\n\n", ""))
          this.log(`Created Discussion #${discussion.number} “${idea.title}”`)
        })
      }
      if (!ideas.length) this.log("No valid ideas from the scan")
    }, async () => {
      const summarize = items => items.slice(0, 30).map(item => ({
        title: item.title, url: item.html_url ?? item.url, body: item.body?.slice(0, 1000),
      }))
      let pulls = []
      try {
        pulls = await client.restPages("/pulls", { state: "open" })
      } catch {
        this.log("Scan: Open pull request metadata was unavailable")
      }
      return {
        discussions: summarize(discussions), issues: summarize(issues.filter(issue => issue.state === "open")),
        pullRequests: summarize(pulls), openBranches: pulls.map(pr => pr.head.ref).slice(0, 30),
      }
    })
  }

  async spec() {
    const { client, config } = this
    const [discussions, issues] = await Promise.all([client.list_discussions(), client.listIssues()])
    for (const discussion of discussions.filter(item => !item.closed && hasLabel(item, "afk-idea") &&
      !hasLabel(item, "afk-rejected") && hasLabel(item, "afk-needs-info"))) {
      await this.tryItem(`Questions on Discussion #${discussion.number}`, () => this.answer(discussion))
    }
    const approved = discussions.filter(approvedIdea)
    if (!approved.length) this.log("No approved ideas")
    for (const entry of approved) {
      await this.tryItem(`Spec for Discussion #${entry.number}`, async () => {
        const discussion = await client.discussion(entry.number)
        if (!discussion || !approvedIdea(discussion)) {
          this.log(`Skipped #${entry.number} after its approval state changed`)
          return
        }
        let issue = linkedIssue(discussion, issues)
        const marker = `<!-- afk-spec-link:${discussion.number} -->`
        const comments = await client.discussionComments(discussion.id)
        const previousLink = comments.find(comment =>
          comment.body?.includes(marker) && comment.author?.login === this.botLogin)
        if (previousLink && !issue) {
          this.log(`Skipped #${discussion.number} because a previous spec link exists`)
          return
        }
        if (config.dryRun) {
          this.log(issue
            ? `Would reconcile #${discussion.number} with existing spec Issue #${issue.number}`
            : `Would create spec Issue “${discussion.title}” for Discussion #${discussion.number}`)
          if (!issue) this.plannedIssues.push(discussion)
          return
        }
        if (!issue) {
          const body = issueBody(discussion, await this.worker.spec(discussion))
          const latest = await client.discussion(discussion.number)
          if (!latest || !approvedIdea(latest)) {
            this.log(`Skipped #${discussion.number} after its approval state changed`)
            return
          }
          issue = await client.create_issue(discussion.title, body)
          issues.push(issue)
          this.log(`Created spec Issue #${issue.number} for Discussion #${discussion.number}`)
        }
        if (!hasLabel(issue, "afk-spec")) await this.add(issue, "afk-spec")
        if (!previousLink && !comments.some(comment => comment.body?.includes(issue.html_url))) {
          await client.comment(discussion, `Spec issue [#${issue.number}](${issue.html_url}).\n\n${marker}`)
        }
        await this.add(discussion, "afk-spec")
        await this.remove(discussion, "afk-approved")
        this.log(`Linked Discussion #${discussion.number} to Issue #${issue.number} and replaced afk-approved with afk-spec`)
      })
    }
  }

  async answer(discussion) {
    const { client, config } = this
    const comments = await client.discussionComments(discussion.id, true)
    const answered = new Set(comments.filter(comment => comment.author?.login === this.botLogin).flatMap(comment =>
      [...(comment.body ?? "").matchAll(/<!-- afk-answered:([a-f0-9]{20}) -->/g)].map(match => match[1])))
    const human = comments.filter(comment => comment.author?.login && comment.author.login !== this.botLogin &&
      !comment.author.login.endsWith("[bot]") && comment.body?.trim())
    const questions = human.filter(comment => !answered.has(digest(comment.id + comment.body)))
    if (!human.length) {
      this.log(`Skipped questions on Discussion #${discussion.number} while waiting for a comment`)
      return
    }
    if (config.dryRun) {
      this.log(`Would handle afk-needs-info on Discussion #${discussion.number}`)
      return
    }
    if (questions.length) {
      const result = await this.worker.answer(discussion, questions.map(comment => comment.body))
      const marker = questions.map(comment => `<!-- afk-answered:${digest(comment.id + comment.body)} -->`).join("\n")
      const latest = await client.discussion(discussion.number)
      if (!latest || latest.closed || hasLabel(latest, "afk-rejected") || !hasLabel(latest, "afk-needs-info")) return
      await client.comment(discussion, `${text(result.answer, "answer")}\n\n${marker}`)
    }
    await this.remove(discussion, "afk-needs-info")
    this.log(`Handled afk-needs-info on Discussion #${discussion.number}`)
  }

  async build() {
    const { client, config, info } = this
    const issues = (await client.listIssues()).filter(issue => hasLabel(issue, "afk-spec"))
      .sort((a, b) => a.number - b.number)
    if (!issues.length && !this.plannedIssues.length) this.log("No spec issues")
    let attempts = 0
    for (const issue of issues) {
      await this.tryItem(`Build for Issue #${issue.number}`, async () => {
        if (!readyToBuild(issue, config.gate)) {
          this.log(`Skipped Issue #${issue.number} (closed, blocked, or waiting for the build label)`)
          return
        }
        if (attempts >= config.maxPrs) {
          this.log(`Skipped Issue #${issue.number} at the PR cap`)
          return
        }
        const preferred = branchName(issue)
        if (await client.linkedPr(issue, preferred)) {
          this.log(`Skipped Issue #${issue.number} with a linked PR`)
          return
        }
        attempts++
        const { branch, existing } = await client.implementationBranch(issue.number, preferred)
        if (config.dryRun) {
          this.log(`Would open PR “${issue.title}” for #${issue.number} from ${branch}`)
          return
        }
        let body
        if (existing) {
          const marker = `<!-- afk-build:${issue.number} -->\n\n`
          const [subject, savedBody] = existing.commit.message.split(marker)
          if (existing.author?.login !== this.botLogin || subject !== `AFK: implement issue #${issue.number}\n\n` || !savedBody?.startsWith(`Fixes #${issue.number}\n`)) {
            throw new Error("The existing branch is missing the AFK build record")
          }
          body = savedBody
        } else {
          let result
          try {
            result = await this.worker.build(issue)
          } catch (error) {
            const marker = `<!-- afk-build-failure:${digest(issue.body ?? "")} -->`
            const comments = await client.restPages(`/issues/${issue.number}/comments`)
            if (!comments.some(comment => comment.user?.login === this.botLogin && comment.body?.includes(marker))) {
              await client.comment(issue, `AFK attempted the implementation.\n\n${error.message.replace(/\.?$/, ".")}\n\nUpdate the spec as needed and remove afk-needs-info to retry.\n\n${marker}`)
            }
            await this.add(issue, "afk-needs-info")
            throw error
          }
          if (!readyToBuild(await client.issue(issue.number), config.gate)) {
            this.log(`Skipped Issue #${issue.number} after its build state changed`)
            return
          }
          await client.pushBranch(this.cwd, result.commit, branch, info.default_branch)
          body = result.body
        }
        if (!readyToBuild(await client.issue(issue.number), config.gate) || await client.linkedPr(issue, branch)) {
          this.log(`Skipped PR for Issue #${issue.number} after its state changed`)
          return
        }
        if ((await client.repoInfo()).default_branch !== info.default_branch) throw new Error("The default branch changed during the run")
        const pr = await client.create_pr(issue.title, body, branch, info.default_branch)
        this.log(`Opened PR #${pr.number} for Issue #${issue.number}`)
      })
    }
    for (const discussion of this.plannedIssues) {
      if (config.gate) {
        this.log(`Would wait for afk-build on the planned Issue for Discussion #${discussion.number}`)
      } else if (attempts++ < config.maxPrs) {
        this.log(`Would open PR “${discussion.title}” after the planned Issue receives a number`)
      } else {
        this.log(`Would defer the planned Issue for Discussion #${discussion.number} at the PR cap`)
      }
    }
  }
}
