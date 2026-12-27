import { getCellType, type CellType } from "../../src/lib/board"
import type { Tile } from "./types"

type Board = (Tile | null)[][]
type Placement = { row: number; col: number }

type PlacedTile = Tile & Placement

export type FormedWord = { word: string; tiles: PlacedTile[] }

const LETTER_BONUS: Partial<Record<CellType, number>> = {
  doubleLetter: 2,
  tripleLetter: 3,
}
const WORD_BONUS: Partial<Record<CellType, number>> = {
  center: 2,
  doubleWord: 2,
  tripleWord: 3,
}

export function extractWordsFormed(
  placements: Placement[],
  board: Board,
  newTiles: Tile[]
): FormedWord[] {
  // Reject invalid state transitions early.
  if (placements.length === 0 || placements.length !== newTiles.length)
    return []

  // Isolate board state to permit speculative scoring without
  // side effects on the actual game state.
  const tempBoard = board.map((row) => [...row])

  // Ensure all placements fall within board boundaries.
  const isAnyInvalid = placements.some(
    (p) =>
      p.row < 0 ||
      p.row >= tempBoard.length ||
      p.col < 0 ||
      p.col >= tempBoard[p.row].length
  )

  if (isAnyInvalid) return []

  // Apply pending tiles to the simulation board.
  placements.forEach((p, i) => {
    tempBoard[p.row][p.col] = newTiles[i]
  })

  // Collect every formed word, including repeated letter sequences
  // at distinct board positions, so each occurrence is scored.
  const words: FormedWord[] = []

  const isHorizontal = placements.every((p) => p.row === placements[0].row)
  const isVertical = placements.every((p) => p.col === placements[0].col)

  if (!isHorizontal && !isVertical) return []

  // Encapsulate tile collection and word string generation to
  // avoid repeated traversal logic.
  const addWord = (dx: number, dy: number, row: number, col: number) => {
    const tiles = getWordTilesAt(tempBoard, row, col, dx, dy)
    // Standard Scrabble rules: words must contain 2+ tiles.
    if (tiles.length >= 2) {
      const word = tiles
        .map((t) => t.letter)
        .join("")
        .toUpperCase()
      words.push({ word, tiles })
    }
  }

  // Capture primary word based on move orientation.
  if (isHorizontal) {
    addWord(0, 1, placements[0].row, placements[0].col)
  } else if (isVertical) {
    addWord(1, 0, placements[0].row, placements[0].col)
  }

  // Capture secondary/perpendicular words created by the new tiles.
  placements.forEach((p) => {
    const dx = isHorizontal ? 1 : 0
    const dy = isHorizontal ? 0 : 1
    addWord(dx, dy, p.row, p.col)
  })

  return words
}

export function getWordTilesAt(
  board: Board,
  row: number,
  col: number,
  dx: number,
  dy: number
): PlacedTile[] {
  // Invalid direction: must traverse in at least one axis
  if (dx === 0 && dy === 0) return []

  let r = row
  let c = col

  // Backtrack to find the true beginning of the word
  while (
    r - dx >= 0 &&
    r - dx < board.length &&
    c - dy >= 0 &&
    c - dy < board[r - dx].length &&
    board[r - dx][c - dy] !== null
  ) {
    r -= dx
    c -= dy
  }

  // Iterate forward to collect all tiles
  const tiles: PlacedTile[] = []
  while (
    r < board.length &&
    board[r] &&
    c >= 0 &&
    c < board[r].length &&
    board[r][c] !== null
  ) {
    tiles.push({ ...board[r][c]!, row: r, col: c })
    r += dx
    c += dy
  }

  return tiles
}

export function calculateTurnScore(
  placements: Placement[],
  board: Board,
  newTiles: Tile[]
): number {
  const formedWords = extractWordsFormed(placements, board, newTiles)

  return formedWords.reduce((totalScore, formedWord) => {
    let wordScore = 0
    let wordBonus = 1

    for (const { row, col, points } of formedWord.tiles) {
      // A bonus square only counts on the turn a tile covers it.
      const isNew = placements.some((p) => p.row === row && p.col === col)
      const cellType = isNew ? getCellType(row, col) : "normal"
      wordScore += points * (LETTER_BONUS[cellType] ?? 1)
      wordBonus *= WORD_BONUS[cellType] ?? 1
    }

    return totalScore + wordScore * wordBonus
  }, 0)
}
