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
  viewport = { width: 375, height: 812 }
) {
  const context = await browser.newContext({
    viewport,
  })
  t.after(() => context.close())
  await context.addInitScript((id) => {
    localStorage.setItem("clientId", id)
    localStorage.setItem("playerName", "Emily")
  }, myId)
  let socket
  await context.routeWebSocket("**/parties/**", (ws) => {
    socket = ws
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
  return { page, emit, place }
}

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

test("room paste accepts only complete codes or local invite URLs", async () => {
  const { parseRoomPaste } = await server.ssrLoadModule("/src/lib/roomId.ts")
  const site = "https://mova.example"
  assert.deepEqual(parseRoomPaste("abc346", site), {
    code: "ABC346",
    fromLink: false,
  })
  assert.deepEqual(parseRoomPaste(site + "/room/abC346", site), {
    code: "ABC346",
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

test("pasting a link fills all slots and waits for a name and explicit join", async (t) => {
  const context = await browser.newContext({
    permissions: ["clipboard-read", "clipboard-write"],
  })
  t.after(() => context.close())
  let connections = 0
  await context.routeWebSocket("**/parties/**", (socket) => {
    connections++
    socket.send(JSON.stringify({ type: "ROOM_STATE", players }))
  })
  const page = await context.newPage()
  await page.goto(origin)
  const field = page.getByLabel("Room code or invite link")
  const paste = async (text) => {
    await page.evaluate((value) => navigator.clipboard.writeText(value), text)
    await field.press(process.platform === "darwin" ? "Meta+v" : "Control+v")
  }
  await field.fill("ab")
  await paste("https://other.example/room/ABC346")
  assert.equal(await field.inputValue(), "AB")
  await paste(origin + "/room/abc346")
  await page.getByRole("status").filter({ hasText: "Code filled" }).waitFor()
  assert.equal(await field.inputValue(), "ABC346")
  assert.ok(await page.getByRole("button", { name: "Join room" }).isDisabled())
  await field.press("Enter")
  await page.getByLabel("Your name").fill("Mia")
  assert.equal(page.url(), origin + "/")
  assert.equal(connections, 0)
  await field.press("Enter")
  await page.waitForURL(origin + "/room/ABC346")
  await page.getByText("James", { exact: true }).waitFor()
  assert.equal(connections, 1)
})
