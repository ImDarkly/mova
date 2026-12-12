import assert from "node:assert/strict"
import test from "node:test"
import { LABELS } from "./github.mjs"
import { nextStep, queue } from "./queue.mjs"

const item = (...names) => ({
  number: 133, state: "open", body: "Sounds good, afk-approved",
  labels: names.map(name => ({ name: "afk-" + name })),
})

test("approval and build use separate gates on the same issue", () => {
  assert.match(nextStep(item("idea", "build")), /Waiting for afk-approved/)
  assert.match(nextStep(item("idea", "approved")), /prepare spec/)
  assert.match(nextStep(item("spec", "approved")), /Waiting for afk-build/)
  assert.match(nextStep(item("spec", "build")), /linked PRs/)
  assert.match(nextStep(item("idea", "spec", "build")), /incomplete/)
})

test("closed, rejected, opted out and paused work cannot advance", () => {
  for (const labels of [["idea", "approved"], ["spec", "build"]]) {
    assert.equal(nextStep({ ...item(...labels), state: "closed" }), undefined)
    assert.equal(nextStep(item(...labels, "rejected")), undefined)
    assert.equal(nextStep(item(labels[1])), undefined)
    assert.match(nextStep(item(...labels, "needs-info")), /question/)
  }
})

test("read-only queue checks identity and labels and skips PRs across pages", () => {
  const read = path => {
    if (path === "user") return { login: "ImDarkly" }
    if (path.includes("/labels?")) return [Object.keys(LABELS).map(name => ({ name }))]
    assert.equal(path, "repos/ImDarkly/mova/issues?state=open&per_page=100")
    return [[{ ...item("idea"), pull_request: {} }], [item("idea")]]
  }
  assert.deepEqual(queue("ImDarkly/mova", read), [{ number: 133, step: "Waiting for afk-approved" }])
  assert.throws(() => queue("ImDarkly/mova", () => ({ login: "other" })), /identity/)
  assert.throws(() => queue("ImDarkly/mova", path => path === "user" ? read(path) : [[]]), /Missing labels/)
})
