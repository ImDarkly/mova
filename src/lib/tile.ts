import { TILE_DISTRIBUTION } from "../../party/constants"

const POINTS = new Map(TILE_DISTRIBUTION.map((t) => [t.letter, t.points]))

// Digits in a room code have no points.
export const letterPoints = (letter: string) => POINTS.get(letter)

// The ink says how much a letter is worth before the number is read.
export function tileInk(points = 0) {
  if (points >= 8) return "tile-gold"
  if (points >= 4) return "tile-red"
  if (points >= 2) return "tile-blue"
  return ""
}
