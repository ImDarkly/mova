import { pathToFileURL } from "node:url"
import { command, repoFromOrigin } from "./git.mjs"
import { LABELS } from "./github.mjs"

export function nextStep(issue) {
  const labels = new Set(issue.labels.map(label => label.name))
  const idea = labels.has("afk-idea")
  const spec = labels.has("afk-spec")
  if (issue.pull_request || issue.state !== "open" || (!idea && !spec) || labels.has("afk-rejected")) return
  if (labels.has("afk-needs-info")) return "Check for a question or paused build"
  if (spec && idea) return "Check incomplete spec transition"
  if (spec) return labels.has("afk-build") ? "Check linked PRs and build eligibility" : "Waiting for afk-build"
  return labels.has("afk-approved") ? "Check approval and prepare spec" : "Waiting for afk-approved"
}

// Only read repository state. Never treat a queue entry as authorization to write.
export function queue(repo, read) {
  if (repo !== "ImDarkly/mova" || read("user").login !== "ImDarkly") throw new Error("Unexpected repository or GitHub identity")
  const list = path => read("repos/" + repo + "/" + path).flat()
  const labels = new Set(list("labels?per_page=100").map(label => label.name))
  const missing = Object.keys(LABELS).filter(name => !labels.has(name))
  if (missing.length) throw new Error("Missing labels " + missing.join(", "))
  return list("issues?state=open&per_page=100").flatMap(issue => {
    const step = nextStep(issue)
    return step ? [{ number: issue.number, step }] : []
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = queue(repoFromOrigin(process.cwd()), path => {
    const get = endpoint => JSON.parse(command("gh", ["api", endpoint]).toString())
    if (path === "user") return get(path)
    const pages = []
    do {
      pages.push(get(path + "&page=" + (pages.length + 1)))
    } while (pages.at(-1).length === 100)
    return pages
  })
  console.log(JSON.stringify(result, null, 2))
}
