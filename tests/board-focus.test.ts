import { expect, test } from "vitest"
import { boardEntryIndex, BOARD_SIZE } from "../src/lib/board"

const entry = (active: number, ...available: number[]) =>
  boardEntryIndex(active, (index) => available.includes(index))

test("preserves an empty focus square and prefers the immediate right on a tie", () => {
  expect(entry(0, 0, 1)).toBe(0)
  expect(entry(16, 1, 15, 17, 31)).toBe(17)
})

test("does not wrap right across rows and breaks other ties in row order", () => {
  const edge = BOARD_SIZE - 1
  expect(entry(edge, edge + 1, edge + BOARD_SIZE)).toBe(edge + BOARD_SIZE)
  expect(entry(16, 1, 15, 31)).toBe(1)
})

test("searches beyond blocked neighbors and handles a full board", () => {
  expect(entry(0, 4, BOARD_SIZE + 1)).toBe(BOARD_SIZE + 1)
  expect(entry(0)).toBeUndefined()
})
