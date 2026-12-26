import { describe, expect, it } from "vitest"
import { emptyBoard, tiles } from "./testUtils"
import { calculateTurnScore, extractWordsFormed } from "./wordExtraction"

describe("extractWordsFormed", () => {
  it("finds the word a single tile makes with a tile already on the board", () => {
    // Board already has "AT" across row 7.
    const board = emptyBoard()
    board[7][7] = { letter: "A", points: 1 }
    board[7][8] = { letter: "T", points: 1 }

    // Put "C" above "A": the new tile forms "CA" going down.
    const words = extractWordsFormed(
      [{ row: 6, col: 7 }],
      board,
      tiles("C")
    ).map((w) => w.word)

    expect(words).toContain("CA")
  })

  it("extends an existing word through the tiles already on the board", () => {
    const board = emptyBoard()
    board[7][7] = { letter: "A", points: 1 }
    board[7][8] = { letter: "T", points: 1 }

    const words = extractWordsFormed(
      [
        { row: 7, col: 6 },
        { row: 7, col: 9 },
      ],
      board,
      tiles("CS")
    ).map((w) => w.word)

    expect(words).toEqual(["CATS"])
  })

  it("finds the main word and every cross-word a move creates", () => {
    // "HE" is on row 7; playing "AT" right under it also forms "HA" and "ET".
    const board = emptyBoard()
    board[7][7] = { letter: "H", points: 1 }
    board[7][8] = { letter: "E", points: 1 }

    const words = extractWordsFormed(
      [
        { row: 8, col: 7 },
        { row: 8, col: 8 },
      ],
      board,
      tiles("AT")
    ).map((w) => w.word)

    expect(words).toEqual(["AT", "HA", "ET"])
  })

  it("does not mutate the real board while checking a move", () => {
    const board = emptyBoard()
    extractWordsFormed(
      [
        { row: 7, col: 7 },
        { row: 7, col: 8 },
      ],
      board,
      tiles("HI")
    )
    expect(board[7][7]).toBeNull()
    expect(board[7][8]).toBeNull()
  })
})

describe("calculateTurnScore", () => {
  it("sums tile points of every word formed, including old tiles", () => {
    const board = emptyBoard()
    board[7][7] = { letter: "Q", points: 10 }

    // Placing "I" after "Q" forms "QI": 10 + 1.
    const score = calculateTurnScore([{ row: 7, col: 8 }], board, [
      { letter: "I", points: 1 },
    ])
    expect(score).toBe(11)
  })

  it("multiplies a letter on double and triple letter squares", () => {
    // Row 6, col 6 is double letter; row 5, col 5 is triple letter.
    const h = { letter: "H", points: 4 }
    const i = { letter: "I", points: 1 }
    const at = (row: number, col: number) => [
      { row, col },
      { row, col: col + 1 },
    ]

    expect(calculateTurnScore(at(6, 6), emptyBoard(), [h, i])).toBe(4 * 2 + 1)
    expect(calculateTurnScore(at(5, 5), emptyBoard(), [h, i])).toBe(4 * 3 + 1)
  })

  it("doubles the word on a double word square, counting letters already there", () => {
    // V lands on the double word square at row 1, col 1; W is already down.
    const board = emptyBoard()
    board[1][3] = { letter: "W", points: 4 }

    const score = calculateTurnScore(
      [
        { row: 1, col: 1 },
        { row: 1, col: 2 },
      ],
      board,
      [
        { letter: "V", points: 4 },
        { letter: "E", points: 1 },
      ]
    )
    expect(score).toBe((4 + 1 + 4) * 2)
  })

  it("doubles the opening word on the center and triples on triple word", () => {
    const hi = [
      { letter: "H", points: 4 },
      { letter: "I", points: 1 },
    ]
    const at = (row: number, col: number) => [
      { row, col },
      { row, col: col + 1 },
    ]

    expect(calculateTurnScore(at(7, 7), emptyBoard(), hi)).toBe(5 * 2)
    expect(calculateTurnScore(at(0, 0), emptyBoard(), hi)).toBe(5 * 3)
  })

  it("applies letter bonuses before word bonuses and stacks word bonuses", () => {
    // Row 0 has triple word at cols 0 and 7 and double letter at col 3.
    const placements = Array.from({ length: 8 }, (_, col) => ({ row: 0, col }))
    const score = calculateTurnScore(
      placements,
      emptyBoard(),
      placements.map(() => ({ letter: "A", points: 1 }))
    )
    expect(score).toBe((7 + 1 * 2) * 3 * 3)
  })

  it("does not reuse a bonus square covered on an earlier turn", () => {
    // "HI" already covers the center; adding "T" must not double it again.
    const board = emptyBoard()
    board[7][7] = { letter: "H", points: 4 }
    board[7][8] = { letter: "I", points: 1 }

    const score = calculateTurnScore([{ row: 7, col: 9 }], board, [
      { letter: "T", points: 1 },
    ])
    expect(score).toBe(6)
  })

  it("counts a new tile's bonus in both words it forms", () => {
    // A on the double word square at row 1, col 1 joins one letter each way.
    const board = emptyBoard()
    board[1][2] = { letter: "T", points: 1 }
    board[2][1] = { letter: "N", points: 1 }

    const score = calculateTurnScore([{ row: 1, col: 1 }], board, [
      { letter: "A", points: 1 },
    ])
    expect(score).toBe(2 * 2 + 2 * 2)
  })

  it("keeps a blank at zero points but still applies its word bonus", () => {
    const score = calculateTurnScore(
      [
        { row: 7, col: 7 },
        { row: 7, col: 8 },
      ],
      emptyBoard(),
      [
        { letter: "H", points: 0 },
        { letter: "I", points: 1 },
      ]
    )
    expect(score).toBe(2)
  })
})
