import { flyScore } from "@/lib/scoreFlight"
import { readWord } from "@/lib/word"
import type { TileType } from "@/types/game"
import { useLayoutEffect, useRef } from "react"

// The server sends the new board first and the new scores right after it.
export function useScoreFlight(
  board: Record<string, TileType>,
  scores: Record<string, number>
) {
  const seenBoard = useRef(board)
  const seenScores = useRef(scores)
  const word = useRef<string[]>([])

  useLayoutEffect(() => {
    const placed = Object.fromEntries(
      Object.entries(board).filter(([square]) => !(square in seenBoard.current))
    )
    seenBoard.current = board
    word.current = readWord(board, placed)?.cells ?? Object.keys(placed)
  }, [board])

  useLayoutEffect(() => {
    const before = seenScores.current
    const cells = word.current
    seenScores.current = scores
    word.current = []
    const scorer = Object.keys(scores).find(
      (id) => id in before && scores[id] > before[id]
    )
    if (scorer && cells.length)
      flyScore(cells, scorer, before[scorer], scores[scorer])
  }, [scores])
}
