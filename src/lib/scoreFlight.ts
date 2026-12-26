const middle = (el: Element) => {
  const r = el.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
}

// The word's tiles leap in turn, then its points fly to the player who scored.
export function flyScore(
  cells: string[],
  playerId: string,
  from: number,
  to: number
) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return
  const seat = document.querySelector(`[data-player="${CSS.escape(playerId)}"]`)
  const stick = seat?.querySelector<HTMLElement>(".player-points")
  const animal = seat?.querySelector<HTMLElement>(".animal")
  const squares = cells.map((cell) => {
    const [row, col] = cell.split(",")
    return document.querySelector(`[data-row="${row}"][data-col="${col}"]`)
      ?.parentElement
  })
  const last = squares.at(-1)
  if (!stick || !animal || !last) return

  // React already shows the new score. Hold the old one until the points land.
  stick.textContent = String(from)
  squares.forEach((square, n) =>
    square
      ?.querySelector(".game-tile")
      ?.animate(
        [
          { scale: "1" },
          { scale: "1.1 .86", offset: 0.14 },
          { translate: "0 -32%", scale: ".94 1.1", offset: 0.45 },
          { translate: "0 0", scale: "1.12 .86", offset: 0.78 },
          { scale: "1" },
        ],
        { duration: 500, delay: n * 130, easing: "ease-out" }
      )
  )

  const start = middle(last)
  const end = middle(stick)
  const lift = 34
  const dx = end.x - start.x
  const dy = end.y - start.y + lift
  const far = Math.hypot(dx, dy) || 1
  // Bow the path upwards when it runs across, towards the middle when it runs up.
  const inward = Math.sign(innerWidth / 2 - (start.x + end.x) / 2)
  const bow = Math.min(120, far * 0.45) * (dx + inward * dy > 0 ? 1 : -1)
  const bend = {
    x: dx / 2 + (dy / far) * bow,
    y: dy / 2 - lift - (dx / far) * bow,
  }
  const at = (t: number) => ({
    x: 2 * t * (1 - t) * bend.x + t * t * dx,
    y:
      (1 - t) * (1 - t) * -lift +
      2 * t * (1 - t) * bend.y +
      t * t * (end.y - start.y),
  })
  const path = Array.from({ length: 13 }, (_, n) => {
    const s = n / 12
    return at(s < 0.5 ? 2 * s * s : 1 - 2 * (1 - s) * (1 - s))
  })
  const move = (x: number, y: number, scale: number | string) =>
    `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${scale})`
  const add = (className: string, text = "") => {
    const el = document.createElement("span")
    el.className = className
    el.textContent = text
    el.setAttribute("aria-hidden", "true")
    el.style.left = `${start.x}px`
    el.style.top = `${start.y}px`
    document.body.append(el)
    return el
  }

  const wait = cells.length * 130
  const duration = 600
  // Sparks run the same path a moment later, so the trail bends with the flight.
  for (let n = 1; n <= 14; n++) {
    const spark = add("score-spark")
    const wobble = (n % 2 ? 1 : -1) * (2 + n * 0.5)
    spark.animate(
      path.map(({ x, y }, step) => ({
        transform: move(x + wobble, y + wobble, 1 - n * 0.05),
        opacity: step === 0 || step === 12 ? 0 : 1 - n * 0.055,
      })),
      { duration, delay: wait + 500 + n * 32, fill: "both" }
    ).onfinish = () => spark.remove()
  }
  const chip = add("score-chip", `+${to - from}`)
  chip.animate(
    [
      { transform: move(0, 8, 0.2), opacity: 0 },
      { transform: move(0, -42, "1.1, 1.3"), opacity: 1, offset: 0.45 },
      { transform: move(0, -32, "1.12, .92"), offset: 0.7 },
      { transform: move(0, -lift, 1), opacity: 1 },
    ],
    { duration: 500, delay: wait, easing: "ease-out", fill: "both" }
  )
  chip.animate(
    path.map(({ x, y }, n) => ({ transform: move(x, y, 1 - n / 60) })),
    { duration, delay: wait + 500 }
  ).onfinish = () => {
    chip.remove()
    stick.animate(
      [
        { scale: "1" },
        { scale: "1.32 .74", offset: 0.2 },
        { scale: ".9 1.18", offset: 0.5 },
        { scale: "1.05 .96", offset: 0.75 },
        { scale: "1" },
      ],
      { duration: 460, easing: "ease-out" }
    )
    countUp(stick, from, to)
    const mood = animal.dataset.mood
    animal.dataset.mood = "joy"
    window.setTimeout(() => {
      if (animal.dataset.mood !== "joy") return
      if (mood) animal.dataset.mood = mood
      else delete animal.dataset.mood
    }, 1550)
  }
}

function countUp(el: HTMLElement, from: number, to: number) {
  const began = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - began) / 420)
    el.textContent = String(Math.round(from + (to - from) * (1 - (1 - t) ** 3)))
    if (t < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
