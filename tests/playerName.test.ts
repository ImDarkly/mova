import { afterEach, expect, it, vi } from "vitest"
import { hasVisibleName, pendingNameReplacement } from "../src/lib/playerName"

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

it("requires visible content without excluding joined names", () => {
  for (const value of ["", " \t", "\u200b", "\u200d", "\u0085\ufe0f\u2060 "])
    expect(hasVisibleName(value)).toBe(false)
  for (const value of ["Zoë", "李A", "👩‍💻", " آ\u200cب "])
    expect(hasVisibleName(value)).toBe(true)
})
