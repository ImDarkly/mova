import type { CSSProperties } from "react"
import { letterPoints, tileInk } from "@/lib/tile"

const COLS = 8
const ROWS = 9
const MIDDLE = 4
const BONUS: Record<string, [className: string, label: string]> = {
  "1,1": ["cell-dl", "2L"],
  "1,6": ["cell-dl", "2L"],
  "2,2": ["cell-dw", "2W"],
  "2,5": ["cell-dw", "2W"],
  "3,0": ["cell-tl", "3L"],
  "3,7": ["cell-tl", "3L"],
  "5,0": ["cell-tl", "3L"],
  "5,7": ["cell-tl", "3L"],
  "6,2": ["cell-dw", "2W"],
  "6,5": ["cell-dw", "2W"],
  "7,1": ["cell-dl", "2L"],
  "7,6": ["cell-dl", "2L"],
}

// A piece of the board beside a page. It spells the word across the middle row;
// a space leaves a square empty. `down` crosses it with letters above and below.
export default function BoardArt({
  word,
  down = {},
}: {
  word: string
  down?: Record<string, string>
}) {
  const letters: Record<string, string> = { ...down }
  const start = Math.floor((COLS - word.length) / 2)
  ;[...word].forEach((letter, i) => {
    if (letter !== " ") letters[`${MIDDLE},${start + i}`] = letter
  })
  const order = Object.keys(letters)
  return (
    <div className="board-art" aria-hidden="true">
      <div className="board-art-grid">
        {Array.from({ length: ROWS * COLS }, (_, i) => {
          const at = `${Math.floor(i / COLS)},${i % COLS}`
          const letter = letters[at]
          if (!letter) {
            const [className, label] = BONUS[at] ?? ["", ""]
            return (
              <span key={i} className={`board-cell ${className}`}>
                <span>{label}</span>
              </span>
            )
          }
          const points = letterPoints(letter.toUpperCase())
          return (
            <span key={i} className="board-cell">
              <span
                className={`game-tile ${tileInk(points)}`}
                style={{ "--n": order.indexOf(at) } as CSSProperties}
              >
                <span className="tile-letter">{letter}</span>
                {points !== undefined && (
                  <span className="tile-points">{points}</span>
                )}
              </span>
            </span>
          )
        })}
      </div>
    </div>
  )
}
