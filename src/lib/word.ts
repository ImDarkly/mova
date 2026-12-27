import {
  calculateTurnScore,
  extractWordsFormed,
} from "../../party/lib/wordExtraction"
import { BOARD_SIZE } from "@/lib/board"
import type { TileType } from "@/types/game"

type Tiles = Partial<Record<string, TileType>>

// What the placed tiles spell and score, using the server's own rules.
// Null until they stand together in one word.
export function readWord(board: Tiles, placed: Tiles) {
  const grid = Array.from({ length: BOARD_SIZE }, (_, row) =>
    Array.from(
      { length: BOARD_SIZE },
      (_, col) => board[`${row},${col}`] ?? null
    )
  )
  const squares = Object.keys(placed)
  const placements = squares.map((square) => {
    const [row, col] = square.split(",").map(Number)
    return { row, col }
  })
  const tiles = Object.values(placed) as TileType[]
  const words = extractWordsFormed(placements, grid, tiles).map((w) => ({
    word: w.word,
    cells: w.tiles.map((t) => `${t.row},${t.col}`),
  }))
  const main = words[0]
  if (!main || !squares.every((square) => main.cells.includes(square)))
    return null
  return { ...main, words, points: calculateTurnScore(placements, grid, tiles) }
}
