import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { chromium } from "playwright"
import { createServer } from "vite"
import { createServer as createPortReservation } from "node:net"

let server
let browser
let origin
const myId = "review-emily"
const friendId = "review-james"
const players = [myId, friendId].map((id, index) => ({
  id,
  name: index ? "James" : "Emily",
  ready: false,
  connected: true,
  score: 0,
}))
const tiles = [..."SOABCDE"].map((letter) => ({ letter, points: 1 }))

before(
  async () => {
    const reservation = createPortReservation()
    await new Promise((resolve) => reservation.listen(0, "127.0.0.1", resolve))
    const port = reservation.address().port
    await new Promise((resolve) => reservation.close(resolve))
    server = await createServer({
      cacheDir: "node_modules/.vite-review-tests",
      server: { host: "127.0.0.1", port, strictPort: true },
    })
    await server.listen()
    origin = `http://127.0.0.1:${server.httpServer.address().port}`
    browser = await chromium.launch({
      channel: process.platform === "win32" ? "chrome" : undefined,
    })
  },
  { timeout: 60000 }
)
after(async () => {
  await browser?.close()
  await server?.close()
})

async function openGame(
  t,
  currentTurn = myId,
  viewport = { width: 375, height: 812 },
  context
) {
  context ??= await browser.newContext({ viewport })
  t.after(() => context.close())
  await context.addInitScript((id) => {
    localStorage.setItem("clientId", id)
    localStorage.setItem("playerName", "Emily")
  }, myId)
  let socket
  const sent = []
  await context.routeWebSocket("**/parties/**", (ws) => {
    socket = ws
    ws.onMessage((data) => sent.push(JSON.parse(data)))
    for (const message of [
      { type: "ROOM_STATE", players },
      { type: "RACK_STATE", tiles },
      { type: "GAME_START", currentTurn, scores: {} },
      { type: "BOARD_STATE", board: {} },
    ])
      ws.send(JSON.stringify(message))
  })
  const page = await context.newPage()
  await page.goto(`${origin}/game/ABC123`, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  })
  await page
    .getByRole("button", { name: "Tile S, 1 point", exact: true })
    .waitFor({ timeout: 60000 })
  const emit = async (message) => {
    socket.send(JSON.stringify(message))
    await page.waitForTimeout(100)
  }
  const place = async () => {
    await page
      .getByRole("button", { name: "Tile S, 1 point", exact: true })
      .click()
    await page
      .getByRole("button", {
        name: "Row 8, column 8, centre star",
        exact: true,
      })
      .click()
    await page
      .getByRole("button", { name: "Tile O, 1 point", exact: true })
      .click()
    await page
      .getByRole("button", {
        name: "Row 8, column 9, empty square",
        exact: true,
      })
      .click()
  }
  return { page, emit, place, sent }
}

async function confirmSkip(page) {
  await page.getByRole("alertdialog").waitFor({ state: "detached" })
  const more = page.getByRole("button", { name: "More" })
  if (await more.isVisible()) {
    await more.click()
    await page.getByRole("menuitem", { name: "Skip turn" }).click()
  } else {
    await page.getByRole("button", { name: "Skip turn" }).click()
  }
  await page
    .getByRole("alertdialog")
    .getByText("Skip turn", { exact: true })
    .click()
}

test("a pass locks moves through unrelated snapshots until a fresh turn", async (t) => {
  const { page, emit, place, sent } = await openGame(t)
  await place()
  await confirmSkip(page)
  await page.getByText("Skipping turn…").waitFor()
  assert.equal(await page.locator(".pending").count(), 0)
  await emit({ type: "BOARD_STATE", board: {} })
  await emit({ type: "RACK_STATE", tiles })
  const tile = page.getByRole("button", { name: "Tile S, 1 point" })
  assert.ok(await tile.isDisabled())
  assert.ok(await page.locator(".skip-button").isDisabled())
  await page.getByRole("button", { name: "More" }).click()
  const skip = page.getByRole("menuitem", { name: "Skip turn" })
  await skip.waitFor()
  assert.ok(await skip.isDisabled())
  await page.keyboard.press("Escape")
  assert.equal(sent.filter((m) => m.type === "SKIP_TURN").length, 1)
  await emit({ type: "TURN_CHANGE", currentTurn: myId, scores: {} })
  assert.ok(await tile.isEnabled())
  await confirmSkip(page)
  await emit({ type: "TURN_CHANGE", currentTurn: friendId, scores: {} })
  assert.ok(await tile.isDisabled())
  assert.match(await page.innerText(".game-status"), /James is playing/)
})

test("a lost skip reply offers recovery without resending", async (t) => {
  const { page, emit, sent } = await openGame(t, myId, {
    width: 1280,
    height: 800,
  })
  await page.clock.install()
  await confirmSkip(page)
  await page.getByText("Skipping turn…").waitFor()
  await page.clock.fastForward(10_001)
  const reload = page.getByRole("button", { name: "Reload game" })
  await reload.waitFor()
  assert.ok(await page.locator(".skip-button").isDisabled())
  assert.equal(sent.filter((m) => m.type === "SKIP_TURN").length, 1)
  await emit({ type: "TURN_CHANGE", currentTurn: myId, scores: {} })
  assert.equal(await reload.count(), 0)
  assert.ok(await page.locator(".skip-button").isEnabled())
})

test("cancelling or failing a pass keeps the draft available for retry", async (t) => {
  const { page, place, sent } = await openGame(t, myId, {
    width: 1280,
    height: 800,
  })
  await place()
  await page.locator(".skip-button").click()
  await page.getByRole("button", { name: "Keep playing" }).click()
  assert.equal(await page.locator(".pending").count(), 2)
  await page.evaluate(() => {
    const original = WebSocket.prototype.send
    WebSocket.prototype.send = function (message) {
      if (JSON.parse(message).type === "SKIP_TURN") {
        WebSocket.prototype.send = original
        throw new Error("Simulated send failure")
      }
      return original.call(this, message)
    }
  })
  await confirmSkip(page)
  await page.getByText("Failed to skip turn").waitFor({ timeout: 5000 })
  assert.equal(await page.locator(".pending").count(), 2)
  assert.ok(await page.locator(".skip-button").isEnabled())
  await confirmSkip(page)
  await page.getByText("Skipping turn…").waitFor()
  assert.equal(sent.filter((m) => m.type === "SKIP_TURN").length, 1)
})

test("accepted word clears submission and old placements when the same player plays again", async (t) => {
  const { page, emit, place } = await openGame(t)
  await place()
  await page.getByRole("button", { name: "Play word", exact: true }).click()
  assert.ok(
    await page
      .getByRole("button", { name: "Playing\u2026", exact: true })
      .isDisabled()
  )
  // Disconnect/reconnect broadcasts can repeat the same turn before the submit succeeds.
  await emit({ type: "TURN_CHANGE", currentTurn: myId, scores: {} })
  assert.equal(
    await page.locator(".pending").count(),
    2,
    "unacknowledged draft must be preserved"
  )
  assert.ok(
    await page
      .getByRole("button", { name: "Playing\u2026", exact: true })
      .isDisabled()
  )
  await emit({
    type: "RACK_STATE",
    tiles: [..."RSTUVWX"].map((letter) => ({ letter, points: 1 })),
  })
  await emit({
    type: "BOARD_STATE",
    board: { "7,7": tiles[0], "7,8": tiles[1] },
  })
  await emit({ type: "TURN_CHANGE", currentTurn: myId, scores: { [myId]: 2 } })
  assert.equal(
    await page.locator(".pending").count(),
    0,
    "accepted placements must not overlay replacement rack tiles"
  )
  assert.equal(
    await page
      .getByRole("button", { name: "Playing\u2026", exact: true })
      .count(),
    0,
    "accepted submit must leave checking state"
  )
  assert.ok(
    await page
      .getByRole("button", { name: "Tile R, 1 point", exact: true })
      .isEnabled()
  )
  await page.getByRole("button", { name: "More", exact: true }).click()
  assert.ok(
    await page
      .getByRole("menuitem", { name: "Skip turn", exact: true })
      .isEnabled()
  )
})

test("rejected words retain their placements and permit correction and resubmission", async (t) => {
  const { page, emit, place } = await openGame(t)
  await place()
  await page.getByRole("button", { name: "Play word", exact: true }).click()
  await emit({
    type: "SUBMIT_ERROR",
    valid: false,
    error: "INVALID_WORD",
    invalidWords: ["SO"],
  })
  assert.equal(await page.locator(".pending").count(), 2)
  assert.ok(
    await page
      .getByRole("button", { name: "Play word", exact: true })
      .isEnabled()
  )
  await page
    .getByRole("button", { name: "Return tiles to rack", exact: true })
    .click()
  assert.equal(await page.locator(".pending").count(), 0)
})

test("leave confirmation survives an opponent finishing a turn", async (t) => {
  const { page, emit } = await openGame(t, friendId)
  await page.getByRole("button", { name: "More", exact: true }).click()
  await page
    .getByRole("menuitem", { name: "Leave game\u2026", exact: true })
    .click()
  await page.getByRole("alertdialog").waitFor()
  await emit({
    type: "TURN_CHANGE",
    currentTurn: myId,
    scores: { [friendId]: 2 },
  })
  assert.ok(
    await page.getByRole("alertdialog").isVisible(),
    "turn changes must not dismiss leave confirmation"
  )
  await page.getByRole("button", { name: "Stay", exact: true }).click()
  await page.getByRole("alertdialog").waitFor({ state: "detached" })
})

async function inviteBrowser(t) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  })
  t.after(() => context.close())
  const connections = []
  await context.routeWebSocket("**/parties/**", (ws) => {
    connections.push(ws)
    const name = new URL(ws.url()).searchParams.get("name")
    ws.send(
      JSON.stringify({ type: "ROOM_STATE", players: [{ ...players[0], name }] })
    )
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  return { page, connections }
}

test("invite warns when pasted names exceed the available selection", async (t) => {
  const { page, connections } = await inviteBrowser(t)
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto(origin + "/room/ABC346")
  const input = page.getByLabel("Your name")
  const helper = page.locator("#name-helper")
  const paste = async (text) => {
    await page.evaluate((value) => navigator.clipboard.writeText(value), text)
    await input.press(process.platform === "darwin" ? "Meta+v" : "Control+v")
  }
  const full = "Alexandra Montgomery"
  const warning = /shortened.*20-character/
  await paste(full + " A")
  assert.equal(await input.inputValue(), full)
  assert.match(await helper.innerText(), warning)
  assert.equal(await input.getAttribute("aria-describedby"), "name-helper")
  assert.equal(await helper.getAttribute("role"), "status")
  assert.ok(await input.evaluate((el) => el === document.activeElement))
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 720 })
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme })
      for (const control of [
        helper,
        page.getByRole("button", { name: "Join room" }),
      ]) {
        const box = await control.boundingBox()
        assert.ok(
          box.x >= 0 &&
            box.x + box.width <= width &&
            box.y >= 0 &&
            box.y + box.height <= 720
        )
      }
    }
  }
  await input.selectText()
  await paste(full + " B")
  assert.equal(await input.inputValue(), full)
  assert.match(await helper.innerText(), warning)
  await input.selectText()
  await paste(full)
  assert.doesNotMatch(await helper.innerText(), warning)
  await input.press("End")
  await paste("X")
  assert.match(await helper.innerText(), warning)
  await input.evaluate((el) => el.setSelectionRange(18, 20))
  await paste("xy")
  assert.doesNotMatch(await helper.innerText(), warning)
  await input.evaluate((el) => el.setSelectionRange(18, 20))
  await paste("xyz")
  assert.match(await helper.innerText(), warning)
  await input.fill("Alex B")
  assert.doesNotMatch(await helper.innerText(), warning)
  assert.equal(connections.length, 0)
  await input.press("Enter")
  await page.getByText("Alex B", { exact: true }).waitFor()
  assert.equal(connections.length, 1)
  assert.equal(new URL(connections[0].url()).searchParams.get("name"), "Alex B")
})

test("an invite waits for a name before connecting and remembers it on refresh", async (t) => {
  const { page, connections } = await inviteBrowser(t)
  const url = origin + "/room/ABC346"
  await page.goto(url)
  const input = page.getByLabel("Your name")
  await page.getByRole("heading", { name: "Join room ABC346" }).waitFor()
  assert.equal(await input.getAttribute("maxlength"), "20")
  assert.ok(await input.evaluate((field) => field.required))
  await input.fill("   ")
  assert.ok(await page.getByRole("button", { name: "Join room" }).isDisabled())
  await input.press("Enter")
  assert.equal(connections.length, 0)
  await input.fill(" Mia ")
  await input.press("Enter")
  await page.getByText("Mia", { exact: true }).waitFor()
  assert.equal(page.url(), url)
  assert.equal(connections.length, 1)
  const first = new URL(connections[0].url())
  assert.match(first.pathname, /\/ABC346$/)
  assert.equal(first.searchParams.get("name"), "Mia")
  const id = await page.evaluate(() => localStorage.getItem("clientId"))
  assert.ok(id)
  await page.reload()
  await page.getByText("Mia", { exact: true }).waitFor()
  assert.equal(await input.count(), 0)
  assert.equal(await page.evaluate(() => localStorage.getItem("clientId")), id)
})

test("a blank saved name prompts and a full room still returns to Home", async (t) => {
  const { page, connections } = await inviteBrowser(t)
  await page.addInitScript(() => localStorage.setItem("playerName", "   "))
  await page.goto(origin + "/room/ABC346")
  await page.getByLabel("Your name").fill("Mia")
  assert.equal(connections.length, 0)
  await page.getByRole("button", { name: "Join room" }).click()
  await page.getByText("Mia", { exact: true }).waitFor()
  connections[0].send(JSON.stringify({ type: "ROOM_FULL" }))
  await page.getByRole("button", { name: "Create a room" }).waitFor()
  assert.equal(page.url(), origin + "/")
})

test("a guest can join with storage blocked", async (t) => {
  const { page, connections } = await inviteBrowser(t)
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage disabled", "SecurityError")
      },
    })
  })
  await page.goto(origin + "/room/ABC346")
  await page.getByLabel("Your name").fill("Mia")
  await page.getByRole("button", { name: "Join room" }).click()
  await page.getByText("Mia", { exact: true }).waitFor()
  assert.equal(new URL(connections[0].url()).searchParams.get("name"), "Mia")
})

test("forgetting a visit-only name clears it for the next invite", async (t) => {
  const { page, connections } = await inviteBrowser(t)
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === "playerName") throw new Error("denied")
      return setItem.call(this, key, value)
    }
  })
  await page.goto(origin + "/room/ABC346")
  await page.getByLabel("Your name").fill("Mia")
  await page.getByRole("button", { name: "Join room" }).click()
  await page.getByText("Mia", { exact: true }).waitFor()
  connections[0].send(JSON.stringify({ type: "ROOM_FULL" }))
  const field = page.getByLabel("Your name")
  await field.waitFor()
  assert.equal(await field.inputValue(), "Mia")
  await page.getByRole("button", { name: "Forget name" }).click()
  await page.goBack()
  await page.getByRole("heading", { name: "Join room ABC346" }).waitFor()
  assert.equal(connections.length, 1)
})

test("short-screen Home keeps the join controls reachable by scrolling", async (t) => {
  const context = await browser.newContext({
    viewport: { width: 667, height: 375 },
  })
  t.after(() => context.close())
  const page = await context.newPage()
  await page.goto(origin)
  const shell = page.locator(".page-shell")
  await shell.waitFor()
  await shell.hover()
  await page.mouse.wheel(0, 1000)
  await page.waitForTimeout(150)
  const state = await shell.evaluate((el) => ({
    top: el.scrollTop,
    overflow: getComputedStyle(el).overflowY,
  }))
  assert.ok(
    ["auto", "scroll"].includes(state.overflow),
    "entry shell must allow user scrolling"
  )
  assert.ok(state.top > 0, "wheel scroll must reveal lower entry controls")
  const join = await page
    .getByRole("button", { name: "Join room", exact: true })
    .boundingBox()
  assert.ok(
    join.y >= 0 && join.y + join.height <= 375,
    "Join room must be inside the visible scrolled viewport"
  )
})

test("room copy button includes its visible room label in its accessible name", async (t) => {
  const { page } = await openGame(t)
  const room = page
    .locator("button.room-chip")
    .filter({ hasText: "Room ABC123" })
  assert.match(await room.getAttribute("aria-label"), /Room ABC123/)
})

test("selected board has one tab stop and supports arrow-key placement and return", async (t) => {
  const { page } = await openGame(t)
  await page
    .getByRole("button", { name: "Tile S, 1 point", exact: true })
    .focus()
  await page.keyboard.press("Enter")
  assert.equal(
    await page.locator('.board-cell[tabindex="0"]').count(),
    1,
    "the board should not add 225 tab stops"
  )
  await page.keyboard.press("Shift+Tab")
  assert.match(
    await page.locator(":focus").getAttribute("aria-label"),
    /Row 8, column 8/
  )
  await page.keyboard.press("ArrowRight")
  assert.match(
    await page.locator(":focus").getAttribute("aria-label"),
    /Row 8, column 9/
  )
  await page.keyboard.press("Enter")
  assert.equal(await page.locator(".pending").count(), 1)
  await page
    .getByRole("button", {
      name: "Return tile S, 1 point to rack",
      exact: true,
    })
    .focus()
  await page.keyboard.press("Enter")
  assert.equal(await page.locator(".pending").count(), 0)
})

test("desktop leave confirmation survives a fresh rack snapshot", async (t) => {
  const { page, emit } = await openGame(t, myId, { width: 1440, height: 900 })
  await page.getByRole("button", { name: "Leave", exact: true }).click()
  await page.getByRole("alertdialog").waitFor()
  await emit({ type: "RACK_STATE", tiles })
  assert.ok(await page.getByRole("alertdialog").isVisible())
  await page.getByRole("button", { name: "Stay", exact: true }).click()
  await page.getByRole("alertdialog").waitFor({ state: "detached" })
})

test("keyboard entry stays beside a draft and skips occupied neighbors", async (t) => {
  const { page, emit } = await openGame(t)
  const entry = page.locator('.board-cell[tabindex="0"]')
  const tile = (letter) =>
    page.getByRole("button", { name: `Tile ${letter}, 1 point`, exact: true })
  assert.equal(await entry.count(), 0)
  await tile("S").press("Enter")
  await page.keyboard.press("Shift+Tab")
  assert.match(
    await page.locator(":focus").getAttribute("aria-label"),
    /Row 8, column 8,/
  )
  await page.keyboard.press("Enter")
  await tile("O").press("Enter")
  assert.ok(await tile("O").evaluate((el) => el === document.activeElement))
  assert.equal(await entry.count(), 1)
  for (
    let i = 0;
    i < 3 && !(await entry.evaluate((el) => el === document.activeElement));
    i++
  ) {
    await page.keyboard.press("Shift+Tab")
  }
  assert.match(
    await page.locator(":focus").getAttribute("aria-label"),
    /Row 8, column 9,/
  )
  assert.equal(await page.locator(".pending").count(), 1)
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  assert.equal(await page.locator(".pending").count(), 2)
  await emit({ type: "BOARD_STATE", board: { "8,9": tiles[2] } })
  await page.locator(".board-square .game-tile:not(.pending)").waitFor()
  await tile("B").press("Enter")
  assert.match(await entry.getAttribute("aria-label"), /Row 8, column 9,/)
  await emit({ type: "TURN_CHANGE", currentTurn: friendId, scores: {} })
  await entry.waitFor({ state: "detached" })
  assert.equal(await entry.count(), 0)
})

test("draft bonuses follow the board and disappear on return or confirmation", async (t) => {
  const { page, emit } = await openGame(t)
  const badges = page.locator(".draft-bonus")
  const put = async (letter, row, col) => {
    await page
      .getByRole("button", { name: `Tile ${letter}, 1 point`, exact: true })
      .click()
    await page.locator(`[data-row="${row}"][data-col="${col}"]`).click()
  }
  await put("S", 7, 7)
  await put("O", 7, 8)
  assert.equal(await badges.count(), 0)
  await put("A", 7, 11)
  await put("B", 1, 5)
  await put("C", 1, 1)
  await put("D", 0, 14)
  assert.deepEqual(await badges.allTextContents(), ["3W", "2W", "3L", "2L"])
  const pendingA = page.getByRole("button", {
    name: "Return tile A, 1 point to rack",
  })
  assert.equal(await pendingA.getAttribute("aria-description"), "double letter")
  await pendingA.press("Enter")
  assert.equal(await badges.count(), 3)
  await put("A", 7, 9)
  assert.equal(await pendingA.getAttribute("aria-description"), null)
  assert.equal(await badges.count(), 3)
  await page.getByRole("button", { name: "Return tiles to rack" }).click()
  assert.equal(await badges.count(), 0)
  await put("E", 7, 11)
  assert.equal(await badges.innerText(), "2L")
  await emit({ type: "BOARD_STATE", board: { "7,11": tiles[6] } })
  await emit({ type: "RACK_STATE", tiles: tiles.slice(0, 6) })
  await page.locator(".board-square .pending").waitFor({ state: "detached" })
  assert.equal(await badges.count(), 0)
  assert.equal(
    await page.locator(".board-square .tile-letter").innerText(),
    "E"
  )
})

test("lobby names wrap without clipping the status or pushing controls off screen", async (t) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 720 } })
  t.after(() => page.close())
  await page.addInitScript((id) => {
    localStorage.setItem("clientId", id)
    localStorage.setItem("playerName", "Mia")
  }, myId)
  let socket
  const roster = [
    { ...players[0], name: "Mia" },
    { ...players[1], name: "Alexandria Parker A" },
    { ...players[1], id: "third", name: "Alexandria Parker B" },
  ]
  const send = () =>
    socket.send(JSON.stringify({ type: "ROOM_STATE", players: roster }))
  await page.routeWebSocket("**/parties/**", (ws) => {
    socket = ws
    send()
  })
  await page.goto(origin + "/room/ABC123")
  await page.getByText("Alexandria Parker B").waitFor()
  const checkFit = async () => {
    const rows = page.locator(".seat-row:not(.seat-empty)")
    assert.ok(
      await rows.evaluateAll((list) =>
        list.every((row) =>
          [row, ...row.children].every(
            (el) =>
              el.scrollWidth <= el.clientWidth &&
              el.scrollHeight <= el.clientHeight
          )
        )
      )
    )
  }
  await checkFit()
  const ready = page.getByRole("button", { name: "I'm ready" })
  const box = await ready.boundingBox()
  assert.ok(box.y + box.height <= 720)
  await page.setViewportSize({ width: 320, height: 520 })
  roster.push({ ...players[1], id: "fourth" })
  roster[0].name = "W".repeat(20)
  for (const label of ["Not ready", "Ready", "Away"]) {
    roster[0].ready = label === "Ready"
    roster[0].connected = label !== "Away"
    send()
    await page.getByText(roster[0].name).waitFor()
    await page
      .locator(".seat-row")
      .first()
      .getByText(label, { exact: true })
      .waitFor()
    await checkFit()
  }
  await ready.scrollIntoViewIfNeeded()
  const scrolled = await ready.boundingBox()
  assert.ok(scrolled.y >= 0 && scrolled.y + scrolled.height <= 520)
})

test("blank tiles have names in the rack, status and return action", async (t) => {
  const { page, emit } = await openGame(t, myId, { width: 375, height: 760 })
  await emit({
    type: "RACK_STATE",
    tiles: ["S", "T", "", "O", "N", "E", "A"].map((letter) => ({
      letter,
      points: letter ? 1 : 0,
    })),
  })
  const button = (name) => page.getByRole("button", { name, exact: true })
  const blank = button("Blank tile, 0 points")
  const status = page.locator(".game-status")
  const selected = "Your turn · Blank tile selected"
  assert.equal(await blank.locator(".tile-letter").textContent(), "")
  await blank.click()
  assert.equal(await status.innerText(), selected)
  assert.ok(await status.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await page.keyboard.press("Escape")
  assert.match(await status.innerText(), /Tap a tile/)
  await button("Tile S, 1 point").click()
  await button("Row 8, column 8, centre star").click()
  await blank.press("Enter")
  assert.equal(await status.innerText(), selected)
  await button("Row 8, column 9, empty square").click()
  const pending = button("Return blank tile, 0 points to rack")
  assert.equal(await pending.locator(".tile-letter").textContent(), "")
  await pending.press("Enter")
  assert.ok(await blank.isVisible())
})

test("rack selection takes priority over play hints until cleared or replaced", async (t) => {
  const { page, emit } = await openGame(t)
  const status = page.locator(".game-status")
  const tile = (letter) =>
    page.getByRole("button", { name: `Tile ${letter}, 1 point`, exact: true })
  const selected = async (letter) =>
    assert.equal(await status.innerText(), `Your turn · ${letter} selected`)

  await tile("S").press("Enter")
  await selected("S")
  await page.keyboard.press("Escape")
  assert.match(await status.innerText(), /Tap a tile/)
  await tile("S").click()
  await page
    .getByRole("button", { name: "Row 8, column 8, centre star" })
    .click()
  assert.match(await status.innerText(), /Press Play word/)
  await tile("A").click()
  await selected("A")
  await tile("O").click()
  await selected("O")
  await tile("O").click()
  assert.match(await status.innerText(), /Press Play word/)
  await tile("O").click()
  await emit({ type: "RACK_STATE", tiles: [tiles[0], tiles[0]] })
  assert.match(await status.innerText(), /Tap a tile/)
  await tile("S").first().click()
  const previous = await status.locator("strong").elementHandle()
  await tile("S").last().click()
  await selected("S")
  assert.equal(await previous.evaluate((node) => node.isConnected), false)
  await emit({ type: "TURN_CHANGE", currentTurn: friendId, scores: {} })
  assert.match(await status.innerText(), /James is playing/)
  await emit({ type: "TURN_CHANGE", currentTurn: myId, scores: {} })
  assert.match(await status.innerText(), /Tap a tile/)
})

test("another tab's saved name survives Undo even before notification", async (t) => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 720 },
  })
  t.after(() => context.close())
  const a = await context.newPage()
  const b = await context.newPage()
  await Promise.all([a.goto(origin), b.goto(origin)])
  const field = a.getByLabel("Your name")
  const forget = a.getByRole("button", { name: "Forget name" })
  const undo = a.getByRole("button", { name: "Undo" })
  await field.fill("Mia")
  await forget.click()
  await b.evaluate(() => localStorage.setItem("unrelated", "ok"))
  await undo.waitFor()
  await b.getByLabel("Your name").fill("Sam")
  await a.getByText("Name updated in another tab.").waitFor()
  assert.equal(await field.inputValue(), "Sam")
  assert.equal(await undo.count(), 0)
  await a.reload()
  assert.equal(await field.inputValue(), "Sam")
  await forget.click()
  await undo.press("Enter")
  assert.equal(await field.inputValue(), "Sam")
  await a.evaluate(() =>
    window.addEventListener(
      "storage",
      (e) => e.stopImmediatePropagation(),
      true
    )
  )
  await forget.click()
  await b.getByLabel("Your name").fill("Alex")
  await undo.click()
  assert.equal(await field.inputValue(), "Alex")
  assert.equal(
    await b.evaluate(() => localStorage.getItem("playerName")),
    "Alex"
  )
})

test("Undo reports a failed storage read without writing", async (t) => {
  const page = await browser.newPage()
  t.after(() => page.close())
  await page.goto(origin)
  const field = page.getByLabel("Your name")
  await field.fill("Mia")
  await page.getByText("Forget name").click()
  await page.evaluate(() => {
    Storage.prototype.getItem = () => {
      throw new Error("blocked")
    }
  })
  await page.getByText("Undo").click()
  await page.getByText(/Couldn’t update/).waitFor()
  assert.equal(await field.inputValue(), "")
  assert.equal(await page.evaluate(() => localStorage.playerName), undefined)
  await field.fill("Alex")
  assert.equal(await field.inputValue(), "Alex")
})

test("forgetting a name is explicit, reversible and keeps the client ID", async (t) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 720 } })
  t.after(() => page.close())
  await page.goto(origin)
  const field = page.getByLabel("Your name")
  const forget = page.getByRole("button", { name: "Forget name" })
  const undo = page.getByRole("button", { name: "Undo" })
  await field.waitFor()
  assert.equal(await forget.count(), 0)
  await page.evaluate(() => localStorage.setItem("clientId", "same"))
  await field.fill(" Mia ")
  await field.fill("  ")
  assert.ok(await page.getByText("Create a room").isDisabled())
  await page.reload()
  assert.equal(await field.inputValue(), "Mia")
  await forget.press("Enter")
  assert.equal(await field.inputValue(), "")
  assert.equal(
    await page.evaluate(() => localStorage.getItem("playerName")),
    null
  )
  assert.equal(
    await page.evaluate(() => localStorage.getItem("clientId")),
    "same"
  )
  await undo.press("Space")
  assert.equal(await field.inputValue(), "Mia")
  assert.equal(
    await page.evaluate(() => localStorage.getItem("playerName")),
    "Mia"
  )
  await forget.click()
  await field.fill("Sam")
  assert.equal(await undo.count(), 0)
  await page.reload()
  assert.equal(await field.inputValue(), "Sam")
  await page.evaluate(() => {
    Storage.prototype.removeItem = () => {
      throw new Error("denied")
    }
  })
  await forget.click()
  assert.match(await page.locator("#name-helper").innerText(), /Try again/)
  assert.equal(await field.inputValue(), "Sam")
  await page.reload()
  await forget.click()
  await page.reload()
  assert.equal(await field.inputValue(), "")
  assert.equal(await undo.count(), 0)
})

test("blocked storage keeps name editing available without claiming success", async (t) => {
  const page = await browser.newPage()
  t.after(() => page.close())
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("denied")
      },
    })
  })
  await page.goto(origin)
  await page.getByLabel("Your name").fill("Mia")
  assert.match(await page.locator("#name-helper").innerText(), /Try again/)
  assert.ok(await page.getByText("Create a room").isEnabled())
  assert.equal(await page.getByText("Forget name").count(), 0)
})

test("lobby replaces invitations while every seat is occupied", async (t) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    permissions: ["clipboard-read", "clipboard-write"],
  })
  t.after(() => context.close())
  await context.addInitScript((id) => {
    localStorage.setItem("clientId", id)
    localStorage.setItem("playerName", "Emily")
  }, myId)
  const roster = [
    ...players,
    ...["Mia", "Alex", "Sam"].map((name) => ({
      ...players[1],
      name,
      id: name,
    })),
  ]
  let socket
  const update = (count) =>
    socket.send(
      JSON.stringify({ type: "ROOM_STATE", players: roster.slice(0, count) })
    )
  await context.routeWebSocket("**/parties/**", (ws) => {
    socket = ws
    update(3)
  })
  const page = await context.newPage()
  const url = origin + "/room/ABC123"
  await page.goto(url)
  await page.getByText("Mia", { exact: true }).waitFor()
  const copy = page.getByRole("button", { name: "Copy link", exact: true })
  await copy.click()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url)
  update(4)
  const full = page.getByText("Room full · 4 of 4")
  await full.waitFor()
  assert.equal(await copy.count(), 0)
  assert.equal(
    await page.getByText("Invite a friend", { exact: true }).count(),
    0
  )
  assert.ok(await page.getByRole("button", { name: /Room ABC123/ }).isEnabled())
  await page.getByRole("button", { name: "I'm ready" }).click()
  const unready = page.getByRole("button", { name: "Not ready", exact: true })
  await unready.waitFor()
  roster[3].connected = false
  update(4)
  await page.getByText("Away").waitFor()
  assert.ok(await full.isVisible())
  update(5)
  await page.getByText("Room full · 5 of 4").waitFor()
  await page.setViewportSize({ width: 1280, height: 800 })
  update(3)
  await copy.waitFor()
  assert.ok(await unready.isEnabled())
  await page.evaluate(() => navigator.clipboard.writeText(""))
  await copy.click()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url)
})

test("confirmed lobby exits remove only the current lobby history entry", async (t) => {
  const page = await browser.newPage()
  t.after(() => page.close())
  let connections = 0
  await page.routeWebSocket("**/parties/**", (ws) => {
    connections++
    ws.send(JSON.stringify({ type: "ROOM_STATE", players }))
  })
  const leave = async (action) => {
    await page.getByRole("button", { name: "Leave", exact: true }).click()
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: action, exact: true })
      .click()
    await page.getByRole("alertdialog").waitFor({ state: "detached" })
  }
  const url = origin + "/room/ABC346"
  await page.goto(origin)
  await page.getByLabel("Your name").fill("Emily")
  const join = async () => {
    await page.locator("#room-code").fill("ABC346")
    await page.getByText("Join room", { exact: true }).click()
    await page.getByText("James", { exact: true }).waitFor()
  }
  await join()
  await leave("Stay")
  assert.equal(page.url(), url)
  assert.equal(connections, 1)
  await leave("Leave")
  await page.getByLabel("Your name").waitFor()
  await page.goBack()
  assert.equal(page.url(), origin + "/")
  await join()
  assert.equal(connections, 2)
  await page.goto(origin + "/previous")
  await page.goto(url)
  await page.getByText("James", { exact: true }).waitFor()
  await leave("Leave")
  await page.getByLabel("Your name").waitFor()
  await page.goBack()
  assert.equal(page.url(), origin + "/previous")
  assert.equal(connections, 3)
})

test("leaving a game keeps the previous game history entry", async (t) => {
  const { page } = await openGame(t, myId, { width: 1280, height: 800 })
  await page.getByRole("button", { name: "Leave", exact: true }).click()
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Leave", exact: true })
    .click()
  await page.getByLabel("Your name").waitFor()
  await page.goBack()
  await page.waitForURL(origin + "/game/ABC123")
})

test("winner card keeps the full name, score and remaining ranks on narrow screens", async (t) => {
  const { page, emit } = await openGame(t, myId, { width: 320, height: 812 })
  const finish = async (name) => {
    await emit({
      type: "ROOM_STATE",
      players: [players[0], { ...players[1], name }],
    })
    await emit({
      type: "GAME_OVER",
      winnerIds: [friendId],
      scores: { [myId]: 21, [friendId]: 32 },
    })
    await page.getByText(name, { exact: true }).waitFor()
    const card = page.locator(".winner-card")
    assert.match(await card.innerText(), /32 points/)
    assert.ok(await card.evaluate((el) => el.scrollWidth <= el.clientWidth))
    assert.deepEqual(await page.locator(".rank-number").allTextContents(), [
      "2",
    ])
    assert.equal(await page.getByText(name, { exact: true }).count(), 1)
  }
  await finish("MIDNIGHTWORDCHAMPION")
  await page.getByText("You finished 2nd with 21 points.").waitFor()
  await page.setViewportSize({ width: 320, height: 300 })
  await finish("W".repeat(20))
  await page.getByRole("button", { name: "Back to home" }).click()
  await page.getByLabel("Your name").waitFor()
})

test("ties keep shared ranks and a solo win has no empty standings", async (t) => {
  const { page, emit } = await openGame(t)
  await emit({
    type: "ROOM_STATE",
    players: [...players, { ...players[1], id: "third", name: "Sam" }],
  })
  await emit({
    type: "GAME_OVER",
    winnerIds: [myId, friendId],
    scores: { [myId]: 5, [friendId]: 5, third: 3 },
  })
  await page.getByText("It's a tie").waitFor()
  assert.deepEqual(await page.locator(".rank-number").allTextContents(), [
    "1",
    "1",
    "3",
  ])
  await emit({ type: "ROOM_STATE", players: [players[0]] })
  await emit({ type: "GAME_OVER", winnerIds: [myId], scores: { [myId]: 1 } })
  await page.getByText("You win", { exact: true }).waitFor()
  await page.getByText("1 point", { exact: true }).waitFor()
  assert.equal(await page.locator(".piece-card").count(), 0)
})

test("duplicate lobby waits for the original tab before opening a socket", async (t) => {
  const context = await browser.newContext()
  t.after(() => context.close())
  await context.addInitScript(
    (id) => localStorage.setItem("clientId", id),
    myId
  )
  let connections = 0
  await context.routeWebSocket("**/parties/**", (socket) => {
    connections++
    socket.send(JSON.stringify({ type: "ROOM_STATE", players }))
  })
  const url = origin + "/room/ABC123"
  const first = await context.newPage()
  const seated = (page) => page.getByText("Emily", { exact: true }).waitFor()
  await first.goto(url)
  const name = first.getByLabel("Your name")
  await name.waitFor()
  assert.equal(connections, 0)
  await name.fill("Emily")
  await first.getByRole("button", { name: "Join room", exact: true }).click()
  await seated(first)
  await first.reload()
  await seated(first)
  const other = await context.newPage()
  await other.goto(origin + "/room/DEF456")
  await seated(other)
  const duplicate = await context.newPage()
  const initial = connections
  await duplicate.goto(url)
  await duplicate.getByText(/Room ABC123 is open/).waitFor()
  const retry = duplicate.getByRole("button", { name: "Try again" })
  await retry.click()
  await retry.click()
  await duplicate.waitForTimeout(250)
  assert.equal(connections, initial)
  await first.close()
  await retry.click()
  await seated(duplicate)
  assert.equal(connections, initial + 1)
})

test("an unavailable lock manager still allows joining a lobby", async (t) => {
  const page = await browser.newPage()
  t.after(() => page.context().close())
  await page.addInitScript((id) => {
    Object.defineProperty(navigator, "locks", { value: undefined })
    localStorage.setItem("clientId", id)
    localStorage.setItem("playerName", "Emily")
  }, myId)
  await page.routeWebSocket("**/parties/**", (socket) => {
    socket.send(JSON.stringify({ type: "ROOM_STATE", players }))
  })
  await page.goto(origin + "/room/ABC123")
  await page.getByText("Emily", { exact: true }).waitFor()
})

test("game links explain rejoining and confirm only successful copies", async (t) => {
  const { page } = await openGame(t)
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  const header = page.getByRole("button", {
    name: "Room ABC123 — Copy rejoin link",
  })
  await header.waitFor()
  await page.getByRole("button", { name: "More" }).click()
  const menu = page.getByRole("menuitem", { name: /Copy rejoin link/ })
  assert.match(await menu.innerText(), /Only current players can return/)
  for (const control of [menu, header]) {
    if (control === header)
      await page.setViewportSize({ width: 1280, height: 800 })
    await page.evaluate(() => navigator.clipboard.writeText("reset"))
    await control.click()
    const success = page.getByText("Rejoin link copied", { exact: true })
    await success.waitFor()
    assert.equal(
      await page.evaluate(() => navigator.clipboard.readText()),
      origin + "/room/ABC123"
    )
    await page.getByText(/same browser profile/).waitFor()
    await success.waitFor({ state: "detached" })
  }
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw new Error("denied")
    }
  })
  await header.click()
  await page.getByText("Could not copy link").waitFor()
  assert.equal(await page.getByText("Rejoin link copied").count(), 0)
})

test("bulk return restores exact duplicate slots once and expires on board change", async (t) => {
  const { page, emit } = await openGame(t)
  await emit({ type: "RACK_STATE", tiles: [...tiles.slice(0, 6), tiles[0]] })
  const slots = page.locator(".rack-slot")
  const cells = page.locator(".board-cell")
  const undo = page.getByRole("button", { name: "Undo", exact: true })
  const bulk = page.locator(".rack-return")
  const place = async (index, cell) => {
    await slots.nth(index).locator("button").click()
    await cells.nth(cell).click()
  }
  await place(6, 112)
  await place(1, 113)
  await bulk.click()
  await page.getByText("2 tiles returned to rack").waitFor()
  assert.equal(await slots.locator("button").count(), 7)
  await undo.press("Enter")
  assert.equal(await undo.count(), 0)
  assert.equal(await slots.nth(0).locator("button").count(), 1)
  assert.equal(await slots.nth(6).locator(".empty-slot").count(), 1)
  for (const [cell, letter] of [
    [112, "S"],
    [113, "O"],
  ]) {
    assert.equal(
      await page
        .locator(".board-square")
        .nth(cell)
        .locator(".pending .tile-letter")
        .textContent(),
      letter
    )
  }
  assert.ok(await page.locator(".play-button").isEnabled())
  await bulk.click()
  await place(0, 112)
  assert.equal(await undo.count(), 0)
  await bulk.click()
  await page.getByText("1 tile returned to rack").waitFor()
  await emit({ type: "BOARD_STATE", board: { "7,7": tiles[1] } })
  assert.equal(await undo.count(), 0)
})

for (const blocked of [false, true]) {
  test(`code first asks for a name before connecting (storage blocked: ${blocked})`, async (t) => {
    const { page, connections } = await inviteBrowser(t)
    await page.context().grantPermissions(["clipboard-write", "clipboard-read"])
    if (blocked)
      await page.addInitScript(() => {
        Object.defineProperty(window, "localStorage", {
          get() {
            throw new Error("blocked")
          },
        })
      })
    await page.setViewportSize({ width: 320, height: 390 })
    await page.goto(origin)
    const name = page.getByLabel("Your name")
    const code = page.getByLabel("Room code or invite link")
    const join = page.getByRole("button", { name: "Join room", exact: true })
    await name.fill("Sam")
    await name.fill("  ")
    await code.fill("ABC34")
    assert.ok(await join.isDisabled())
    await code.fill("ABC346")
    await join.click()
    const next = page.getByRole("button", { name: "Continue" })
    await next.waitFor()
    assert.equal(await name.inputValue(), "")
    assert.equal(await name.getAttribute("maxlength"), "20")
    assert.ok(await name.evaluate((el) => el === document.activeElement))
    await name.fill("   ")
    assert.ok(await next.isDisabled())
    await name.press("Enter")
    await page.getByRole("button", { name: "Back" }).click()
    assert.equal(await code.inputValue(), "ABC346")
    assert.equal(connections.length, 0)
    if (!blocked) {
      await page.evaluate(
        (url) => navigator.clipboard.writeText(url),
        origin + "/room/abC346"
      )
      await code.press(process.platform === "darwin" ? "Meta+v" : "Control+v")
    }
    await code.press("Enter")
    const room = blocked ? "ABC346" : "abC346"
    await page.getByRole("heading", { name: "Join room " + room }).waitFor()
    assert.equal(connections.length, 0)
    await name.fill(" Mia ")
    if (blocked) await next.click()
    else await name.press("Enter")
    await page.getByText("Mia", { exact: true }).waitFor()
    assert.equal(connections.length, 1)
    const url = new URL(connections[0].url())
    assert.equal(url.pathname.split("/").at(-1), room)
    assert.equal(url.searchParams.get("name"), "Mia")
  })
}

test("room paste accepts only complete codes or local invite URLs", async () => {
  const { parseRoomPaste } = await server.ssrLoadModule("/src/lib/roomId.ts")
  const site = "https://mova.example"
  assert.deepEqual(parseRoomPaste("abc346", site), {
    code: "ABC346",
    fromLink: false,
  })
  assert.deepEqual(parseRoomPaste(site + "/room/abC346", site), {
    code: "abC346",
    fromLink: true,
  })
  for (const value of [
    "https://mova.example.other/room/ABC346",
    "https://user@mova.example/room/ABC346",
    "http://mova.example/room/ABC346",
    "/room/ABC346",
    site + "/game/ABC346",
    site + "/room/ABC346/more",
    site + "/room/ABC346?x=1",
    site + "/room/ABC-46",
    site + "/room/ABC34",
    site + "/room/ABC3467",
  ])
    assert.equal(parseRoomPaste(value, site), null, value)
})

for (const method of ["Enter", "click", "edit"]) {
  test(`pasting a mixed-case invite joins the right room via ${method}`, async (t) => {
    const context = await browser.newContext({
      permissions: ["clipboard-read", "clipboard-write"],
    })
    t.after(() => context.close())
    const rooms = []
    await context.routeWebSocket("**/parties/**", (socket) => {
      rooms.push(new URL(socket.url()).pathname.split("/").at(-1))
      socket.send(JSON.stringify({ type: "ROOM_STATE", players }))
    })
    const page = await context.newPage()
    await page.goto(origin)
    const field = page.getByLabel("Room code or invite link")
    const join = page.getByRole("button", { name: "Join room", exact: true })
    const paste = async (text) => {
      await page.evaluate((value) => navigator.clipboard.writeText(value), text)
      await field.press(process.platform === "darwin" ? "Meta+v" : "Control+v")
    }
    const help = page.locator("#room-code-help")
    const warning = "Paste not accepted. The room code hasn’t changed."
    await paste(origin + "/room/ABC346/extra")
    assert.equal(await field.inputValue(), "")
    assert.equal(await help.textContent(), warning)
    assert.ok(await join.isDisabled())
    await field.fill("ab")
    await paste("https://other.example/room/ABC346")
    assert.equal(await field.inputValue(), "AB")
    assert.equal(await help.textContent(), warning)
    assert.ok(await join.isDisabled())
    await paste(origin + "/room/XYZ479")
    await paste("https://other.example/room/ABC346")
    assert.equal(await help.textContent(), warning)
    assert.equal(await field.inputValue(), "XYZ479")
    await paste("abc346")
    assert.match(await help.textContent(), /Type six characters/)
    assert.equal(await field.inputValue(), "ABC346")
    await paste("invalid!")
    assert.equal(await help.textContent(), warning)
    await paste(origin + "/room/abC346")
    await page.getByRole("status").filter({ hasText: "Code filled" }).waitFor()
    assert.equal(await field.inputValue(), "ABC346")
    assert.ok(await join.isEnabled())
    await field.press("Enter")
    await page.getByRole("heading", { name: "Join room abC346" }).waitFor()
    assert.deepEqual(rooms, [])
    await page.getByRole("button", { name: "Back" }).click()
    await page.getByLabel("Your name").fill("Mia")
    assert.equal(page.url(), origin + "/")
    assert.deepEqual(rooms, [])

    await paste("https://other.example/room/XYZ479")
    assert.equal(await help.textContent(), warning)
    assert.equal(await field.inputValue(), "ABC346")
    assert.ok(await join.isEnabled())
    assert.deepEqual(rooms, [])

    const expected = method === "edit" ? "ABC347" : "abC346"
    if (method === "edit") {
      await field.press("End")
      await field.press("Backspace")
      assert.match(await help.textContent(), /Type six characters/)
      await field.press("7")
      assert.equal(await field.inputValue(), expected)
    }
    if (method === "Enter") await field.press("Enter")
    else await join.click()
    await page.waitForURL(origin + "/room/" + expected)
    await page.getByText("James", { exact: true }).waitFor()
    assert.deepEqual(rooms, [expected])
  })
}

test("landscape phones keep all squares playable and retain drafts on rotation", async (t) => {
  const { page, emit } = await openGame(t)
  await emit({
    type: "ROOM_STATE",
    players: [
      ...players,
      { ...players[0], id: "third", name: "MIDNIGHTWORDCHAMPION" },
      { ...players[1], id: "fourth", name: "Sam" },
    ],
  })
  await emit({
    type: "TURN_CHANGE",
    currentTurn: myId,
    scores: { [myId]: 18, [friendId]: 25, third: 11, fourth: 8 },
  })
  const cells = page.locator(".board-cell")
  const scores = page.locator(".player-points")
  assert.equal(await scores.count(), 4)
  for (const [width, height] of [
    [667, 375],
    [740, 360],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height })
    const board = await page.locator(".game-board").boundingBox()
    assert.equal(board.width, board.height)
    assert.equal(await cells.count(), 225)
    assert.ok(
      await cells.evaluateAll(
        (buttons, box) =>
          buttons.every((el) => {
            const r = el.getBoundingClientRect()
            return (
              r.width > 0 &&
              r.height > 0 &&
              r.left >= box.x &&
              r.top >= box.y &&
              r.right <= box.x + box.width &&
              r.bottom <= box.y + box.height &&
              el.contains(
                document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
              )
            )
          }),
        board
      )
    )
    const controls = page.locator(
      ".room-header, .players-panel, .game-status, .rack-slot, .rack-return, .play-button"
    )
    assert.equal(await controls.count(), 12)
    assert.ok(
      await controls.evaluateAll(
        (items, edge) =>
          items.every((el) => {
            const r = el.getBoundingClientRect()
            return (
              r.left >= edge &&
              r.right <= innerWidth &&
              r.top >= 0 &&
              r.bottom <= innerHeight
            )
          }),
        board.x + board.width
      )
    )
  }
  const tile = page.getByRole("button", {
    name: "Tile S, 1 point",
    exact: true,
  })
  await tile.click()
  await cells.first().click()
  await page.locator(".rack-return").click()
  const undo = page.getByRole("button", { name: "Undo", exact: true })
  await undo.waitFor()
  await tile.press("Enter")
  assert.equal(await undo.count(), 0)
  assert.equal(await page.locator('.board-cell[tabindex="0"]').count(), 1)
  await page.keyboard.press("Shift+Tab")
  assert.equal(await page.locator(":focus").getAttribute("data-col"), "0")
  await page.keyboard.press("ArrowRight")
  assert.equal(await page.locator(":focus").getAttribute("data-col"), "1")
  await cells.nth(112).click()
  const standings = ["18", "25", "11", "8"]
  assert.deepEqual(await scores.allTextContents(), standings)
  await page.setViewportSize({ width: 375, height: 812 })
  assert.equal(await page.locator(".pending").count(), 1)
  assert.deepEqual(await scores.allTextContents(), standings)
  assert.ok(await page.locator(".play-button").isEnabled())
})

test("compact scores identify the local seat by ID across turns and rotation", async (t) => {
  const { page, emit } = await openGame(t, friendId)
  const cards = page.locator(".player-score")
  const names = cards.locator(".player-name")
  assert.equal(await names.first().innerText(), "You")

  await emit({
    type: "ROOM_STATE",
    players: [
      { ...players[1], name: "Mia" },
      { ...players[1], id: "other", name: "Alex" },
      { ...players[0], name: "Alex" },
      { ...players[1], id: "leo", name: "Leo", connected: false },
    ],
  })
  const scores = { [friendId]: 7, other: 12, [myId]: 28, leo: 9 }
  await emit({ type: "TURN_CHANGE", currentTurn: friendId, scores })
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme })
    for (const [width, height] of [
      [320, 640],
      [390, 844],
      [667, 375],
      [1023, 780],
    ]) {
      await page.setViewportSize({ width, height })
      assert.equal(await names.nth(1).innerText(), "Alex")
      assert.equal(await names.nth(2).innerText(), "You")
      assert.deepEqual(await cards.locator(".player-points").allInnerTexts(), [
        "7",
        "12",
        "28",
        "9",
      ])
      assert.doesNotMatch(await cards.nth(2).ariaSnapshot(), /Alex/)
      assert.match(await cards.last().ariaSnapshot(), /Disconnected/i)
    }
  }
  await emit({ type: "TURN_CHANGE", currentTurn: myId, scores })
  assert.equal(await cards.nth(2).getAttribute("aria-current"), "step")
  assert.equal(await names.nth(2).innerText(), "You")
  await page.setViewportSize({ width: 1024, height: 780 })
  assert.match(await names.nth(2).innerText(), /Alex\s+You/)
  assert.equal(
    (await page.locator(".players-list").ariaSnapshot()).match(/\bYou\b/g)
      ?.length,
    1
  )
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await names.nth(2).innerText(), "You")
})

test("short landscape keeps every square and Play reachable with a draft", async (t) => {
  const { page, emit } = await openGame(t, myId, { width: 375, height: 760 })
  await emit({
    type: "ROOM_STATE",
    players: [
      ...players,
      { ...players[0], id: "third", name: "MIDNIGHTWORDCHAMPION" },
      { ...players[1], id: "fourth", name: "Sam" },
    ],
  })
  const slots = page.locator(".rack-slot")
  const rack = await slots.allTextContents()
  const squares = page.locator(".board-square")
  await slots.first().locator("button").click()
  await page.locator(".board-cell").nth(112).click()
  const draft = await slots.allTextContents()
  for (const [width, height] of [
    [667, 375],
    [667, 260],
    [740, 270],
    [844, 290],
    [740, 360],
    [844, 390],
    [568, 320],
    [667, 250],
  ]) {
    await page.setViewportSize({ width, height })
    await page.locator(".game-board").boundingBox()
    assert.equal(await squares.count(), 225)
    assert.ok(
      await squares.evaluateAll((items) =>
        items.every((el) => {
          const r = el.getBoundingClientRect()
          return el.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          )
        })
      ),
      String(height)
    )
    const play = await page.locator(".play-button").boundingBox()
    assert.ok(
      play.height >= 44 && play.y >= 0 && play.y + play.height <= height,
      JSON.stringify(play)
    )
    assert.equal(await page.locator(".player-points:visible").count(), 4)
    assert.ok(await page.locator(".self-marker").isVisible())
    assert.equal(await squares.nth(112).locator(".pending").count(), 1)
    assert.deepEqual(await slots.allTextContents(), draft)
  }
  await slots.nth(1).locator("button").click()
  await page.locator(".board-cell").nth(224).click()
  assert.equal(await page.locator(".pending").count(), 2)
  await page.locator(".rack-return").click()
  await page.setViewportSize({ width: 375, height: 760 })
  assert.deepEqual(await slots.allTextContents(), rack)
  assert.equal(await page.locator(".pending").count(), 0)
})

test("the word being played shows its score and marks a refused word", async (t) => {
  const { page, emit, place } = await openGame(t)
  await place()
  const line = page.locator(".word-line")
  // S and O are worth one point each; the centre star doubles the word.
  assert.match(await line.innerText(), /SO\s+4/)
  await page.getByRole("button", { name: "Play word", exact: true }).click()
  await emit({
    type: "SUBMIT_ERROR",
    valid: false,
    error: "INVALID_WORD",
    invalidWords: ["SO"],
  })
  assert.equal(await page.locator(".wrong.pending").count(), 2)
  assert.match(await line.innerText(), /Not in the dictionary: SO/)
  await page
    .getByRole("button", { name: "Return tile O, 1 point to rack" })
    .click()
  assert.equal(await page.locator(".wrong").count(), 0)
})

test("a dragged tile lands under itself, not under the finger", async (t) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  })
  const { page } = await openGame(t, myId, undefined, context)
  const touch = await context.newCDPSession(page)
  const send = (type, touchPoints) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints })
  const middle = async (locator) => {
    const box = await locator.boundingBox()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  // The finger aims 50px below the square, which is outside the board here.
  const drag = async (from, row, col) => {
    const start = await middle(from)
    const end = await middle(
      page.locator(`[data-row="${row}"][data-col="${col}"]`)
    )
    await send("touchStart", [start])
    for (let i = 1; i <= 5; i++) {
      await send("touchMove", [
        {
          x: start.x + ((end.x - start.x) * i) / 5,
          y: start.y + ((end.y + 50 - start.y) * i) / 5,
        },
      ])
      await page.waitForTimeout(30)
    }
    // The tile in hand is drawn, right over the square that lights up.
    const target = await middle(page.locator(".drop-hover"))
    const held = await middle(page.locator(".floating-tile .game-tile"))
    assert.ok(Math.hypot(held.x - target.x, held.y - target.y) < 6)
    await send("touchEnd", [])
  }
  await page.waitForTimeout(1300)
  await drag(page.getByRole("button", { name: "Tile S, 1 point" }), 14, 14)
  const placed = page.locator(".board-square").nth(224).locator(".pending")
  await placed.waitFor()
  await page.waitForTimeout(500)
  await drag(placed, 14, 3)
  await page.locator(".board-square").nth(213).locator(".pending").waitFor()
  assert.equal(await page.locator(".pending").count(), 1)
})

test("a scored word ends on the server's score and cleans up after itself", async (t) => {
  const { page, emit } = await openGame(t)
  const points = page.locator(".player-points").first()
  await emit({
    type: "TURN_CHANGE",
    currentTurn: myId,
    scores: { [myId]: 10, [friendId]: 0 },
  })
  await emit({
    type: "BOARD_STATE",
    board: { "7,7": tiles[0], "7,8": tiles[1] },
  })
  await emit({
    type: "TURN_CHANGE",
    currentTurn: friendId,
    scores: { [myId]: 14, [friendId]: 0 },
  })
  assert.equal(await page.locator(".score-chip").innerText(), "+4")
  assert.equal(await points.innerText(), "10")
  await page.locator(".score-chip").waitFor({ state: "detached" })
  await page.waitForTimeout(700)
  assert.equal(await points.innerText(), "14")
  assert.equal(await page.locator(".score-spark").count(), 0)
})

test("a dropped tile settles from where it was released", async (t) => {
  const { page } = await openGame(t, myId, {
    width: 1280,
    height: 800,
  })
  await page.waitForTimeout(1300)
  const middle = async (locator) => {
    const box = await locator.boundingBox()
    return [box.x + box.width / 2, box.y + box.height / 2]
  }
  const [x, y] = await middle(page.locator('[data-row="5"][data-col="5"]'))
  await page.mouse.move(
    ...(await middle(page.getByRole("button", { name: "Tile S, 1 point" })))
  )
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 8 })
  await page.waitForTimeout(250)
  // Follow whichever tile is on screen, frame by frame, across the release.
  const path = page.evaluate(
    () =>
      new Promise((done) => {
        const frames = []
        const end = performance.now() + 700
        const step = () => {
          const tile = document.querySelector(
            ".game-tile.lifted, .board-square .pending:not(.invisible)"
          )
          const box = tile?.getBoundingClientRect()
          if (box) frames.push([box.y + box.height / 2, box.width])
          if (performance.now() < end) requestAnimationFrame(step)
          else done(frames)
        }
        step()
      })
  )
  await page.waitForTimeout(60)
  await page.mouse.up()
  const frames = await path
  const held = frames[0]
  for (const [centre, width] of frames) {
    assert.ok(Math.abs(centre - held[0]) < 6, `moved ${centre - held[0]}px`)
    assert.ok(width <= held[1] + 1, `grew from ${held[1]} to ${width}`)
  }
})

test("the page art drops its letters in a new order on every visit", async (t) => {
  const context = await browser.newContext()
  t.after(() => context.close())
  const page = await context.newPage()
  const orders = new Set()
  for (let visit = 0; visit < 4; visit++) {
    await page.goto(origin)
    const order = await page
      .locator(".board-art .game-tile")
      .evaluateAll((tiles) =>
        tiles.map((tile) => Number(tile.style.getPropertyValue("--n")))
      )
    assert.deepEqual([...order].sort(), [0, 1, 2, 3, 4, 5, 6])
    orders.add(order.join())
  }
  assert.ok(orders.size > 1)
})

test("the page art shows the whole room code and fills its space", async (t) => {
  const context = await browser.newContext()
  t.after(() => context.close())
  const page = await context.newPage()
  for (const [width, height] of [
    [1040, 992],
    [1024, 1366],
    [1440, 900],
    [740, 360],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    await page.goto(`${origin}/room/ABC123`)
    const { art, grid, tiles } = await page.evaluate(() => {
      const box = (el) => {
        const { left, right, top, bottom } = el.getBoundingClientRect()
        return { left, right, top, bottom }
      }
      document.getAnimations().forEach((animation) => animation.finish())
      return {
        art: box(document.querySelector(".board-art")),
        grid: box(document.querySelector(".board-art-grid")),
        tiles: [...document.querySelectorAll(".board-art .game-tile")].map(box),
      }
    })
    const size = `${width}x${height}`
    assert.equal(tiles.length, 6, size)
    for (const tile of tiles)
      assert.ok(tile.left >= art.left && tile.right <= art.right, size)
    assert.ok(grid.top <= art.top && grid.bottom >= art.bottom, size)
  }
})

test("no board square is painted over a moving tile", async (t) => {
  // List the points of a moving tile that have a square above them.
  const covered = (page, name, times) =>
    page.evaluate(
      ({ name, times }) => {
        const style = document.createElement("style")
        style.textContent = ".game-tile { pointer-events: auto !important }"
        document.head.append(style)
        const moves = document
          .getAnimations()
          .filter(
            (a) =>
              a.effect.target.matches?.(".game-tile") &&
              (!name || a.animationName === name)
          )
        const bad = []
        for (const time of times) {
          moves.forEach((a) => {
            a.pause()
            a.currentTime = time
          })
          for (const tile of new Set(moves.map((a) => a.effect.target))) {
            const box = tile.getBoundingClientRect()
            for (let i = 0; i < 400; i++) {
              const stack = document.elementsFromPoint(
                box.left + (box.width * ((i % 20) + 0.5)) / 20,
                box.top + (box.height * (Math.floor(i / 20) + 0.5)) / 20
              )
              const top = stack.find((el) =>
                el.closest(".board-cell, .game-tile")
              )
              if (stack.includes(tile) && !top.closest(".game-tile"))
                bad.push(`${tile.textContent} at ${time}ms`)
            }
          }
        }
        return { moving: moves.length, bad: [...new Set(bad)] }
      },
      { name, times }
    )
  const times = Array.from({ length: 24 }, (_, i) => i * 50)

  const context = await browser.newContext({
    viewport: { width: 1200, height: 800 },
  })
  t.after(() => context.close())
  const home = await context.newPage()
  await home.goto(origin)
  await home.locator(".board-art .game-tile").first().waitFor()
  assert.deepEqual(await covered(home, "drop", times), { moving: 7, bad: [] })

  // The same goes for a word that scores on the real board.
  const { page, emit } = await openGame(t)
  const scores = (mine) => ({
    type: "TURN_CHANGE",
    currentTurn: friendId,
    scores: { [myId]: mine, [friendId]: 0 },
  })
  await emit(scores(10))
  await emit({
    type: "BOARD_STATE",
    board: { "7,7": tiles[0], "7,8": tiles[1] },
  })
  await emit(scores(14))
  assert.deepEqual(await covered(page, "", times), { moving: 2, bad: [] })
})

for (const guest of ["Zoë", "👩‍💻"]) {
  test(
    "invisible invite names wait for a visible guest " + guest,
    async (t) => {
      const { page, connections } = await inviteBrowser(t)
      await page
        .context()
        .grantPermissions(["clipboard-read", "clipboard-write"])
      await page.setViewportSize({ width: 320, height: 640 })
      await page.goto(origin + "/room/ABC346")
      const input = page.getByLabel("Your name")
      const join = page.getByRole("button", { name: "Join room" })
      const helper = page.locator("#name-helper")
      for (const value of ["\u200b", "\u200d", " \u2060\ufe0f "]) {
        await input.selectText()
        await page.evaluate(
          (text) => navigator.clipboard.writeText(text),
          value
        )
        await input.press(
          process.platform === "darwin" ? "Meta+v" : "Control+v"
        )
        assert.ok(await join.isDisabled())
        assert.equal(
          await input.getAttribute("aria-describedby"),
          "name-helper"
        )
        assert.match(await helper.innerText(), /visible character/)
        await input.press("Enter")
        assert.equal(
          await page.evaluate(() => localStorage.getItem("playerName")),
          null
        )
      }
      await page.evaluate(() => localStorage.setItem("playerName", "\u200b"))
      await page.reload()
      await input.waitFor()
      assert.equal(connections.length, 0)
      await input.fill(" " + guest + " ")
      assert.doesNotMatch(await helper.innerText(), /visible character/)
      if (guest === "Zoë") await input.press("Enter")
      else await join.click()
      await page.getByText(guest, { exact: true }).waitFor()
      assert.equal(connections.length, 1)
      assert.equal(
        new URL(connections[0].url()).searchParams.get("name"),
        guest
      )
      assert.equal(
        await page.evaluate(() => localStorage.getItem("playerName")),
        guest
      )
      await page.reload()
      await page.getByText(guest, { exact: true }).waitFor()
      assert.equal(connections.length, 2)
    }
  )
}
