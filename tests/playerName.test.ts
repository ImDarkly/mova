import { afterEach, expect, it, vi } from "vitest"
import { pendingNameReplacement } from "../src/lib/playerName"

afterEach(() => {
  vi.unstubAllGlobals()
})

it("allows restore only when there is no replacement", () => {
  const getItem = vi.fn().mockReturnValueOnce(null).mockReturnValueOnce(" Sam ")
  vi.stubGlobal("localStorage", { getItem })
  expect(pendingNameReplacement()).toBe("")
  expect(pendingNameReplacement()).toBe("Sam")
  getItem.mockImplementation(() => {
    throw new Error("blocked")
  })
  expect(pendingNameReplacement()).toBeNull()
})
