import { afterEach, expect, test, vi } from "vitest"
import { claimLobby } from "../src/lib/lobbyLock"

afterEach(() => {
  vi.unstubAllGlobals()
})

test("keeps ownership until cleanup and ignores a late grant", async () => {
  const request = vi.fn()
  vi.stubGlobal("navigator", { locks: { request } })
  const result = vi.fn()
  const exit = claimLobby("room", result)
  await Promise.resolve()
  expect(request).toHaveBeenCalledWith(
    "room",
    { ifAvailable: true },
    expect.any(Function)
  )
  const grant = request.mock.calls[0][2]
  const released = vi.fn()
  const lifetime = grant({}).then(released)
  expect(result).toHaveBeenCalledWith(true)
  await Promise.resolve()
  expect(released).not.toHaveBeenCalled()
  exit()
  await lifetime
  expect(released).toHaveBeenCalledOnce()
  grant({})
  expect(result).toHaveBeenCalledOnce()
})

test("contention blocks joining but unavailable locks permit it", async () => {
  const result = vi.fn()
  const request = vi.fn()
  vi.stubGlobal("navigator", { locks: { request } })
  const exit = claimLobby("room", result)
  await Promise.resolve()
  request.mock.calls[0][2](null)
  expect(result).toHaveBeenCalledWith(false)
  exit()
  request.mockRejectedValueOnce(new Error("denied"))
  const cleanup = claimLobby("room", result)
  await Promise.resolve()
  await Promise.resolve()
  expect(result).toHaveBeenLastCalledWith(true)
  cleanup()
  vi.stubGlobal("navigator", {})
  const fallback = vi.fn()
  const leave = claimLobby("room", fallback)
  await Promise.resolve()
  leave()
  expect(fallback).toHaveBeenCalledWith(true)
})

test("an immediately discarded mount never competes with its replacement", async () => {
  const request = vi.fn()
  vi.stubGlobal("navigator", { locks: { request } })
  claimLobby("room", vi.fn())()
  const exit = claimLobby("room", vi.fn())
  await Promise.resolve()
  expect(request).toHaveBeenCalledOnce()
  exit()
})
