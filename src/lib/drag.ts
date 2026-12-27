import type { CollisionDetection, Modifier } from "@dnd-kit/core"
import { getEventCoordinates } from "@dnd-kit/utilities"

const FINGER_LIFT = 50

export const liftFor = (event: Event) =>
  event.type === "touchstart" ? FINGER_LIFT : 0

// The tile is centred on the pointer, and floats above a finger so it stays visible.
export const holdTile: Modifier = ({
  activatorEvent,
  activeNodeRect,
  transform,
}) => {
  const pointer = activatorEvent && getEventCoordinates(activatorEvent)
  if (!pointer || !activeNodeRect) return transform
  const { left, top, width, height } = activeNodeRect
  return {
    ...transform,
    x: transform.x + pointer.x - left - width / 2,
    y: transform.y + pointer.y - top - height / 2 - liftFor(activatorEvent),
  }
}

// You aim with the tile, not the pointer: the nearest free square within three
// quarters of a square. Away from the board, the tile goes back to the rack.
export const aimWithTile =
  (lift: number): CollisionDetection =>
  ({ active, pointerCoordinates, droppableContainers, droppableRects }) => {
    if (!pointerCoordinates) return []
    const { x } = pointerCoordinates
    const y = pointerCoordinates.y - lift
    let nearest = Infinity
    let best = 0.75
    let target
    for (const { id, data } of droppableContainers) {
      const rect = droppableRects.get(id)
      if (id === "rack" || !rect) continue
      const distance =
        Math.hypot(
          x - rect.left - rect.width / 2,
          y - rect.top - rect.height / 2
        ) / rect.width
      nearest = Math.min(nearest, distance)
      const { taken, rackIndex } = data.current ?? {}
      const free = !taken || rackIndex === active.data.current?.rackIndex
      if (free && distance < best) {
        best = distance
        target = id
      }
    }
    if (target !== undefined) return [{ id: target }]
    return nearest > 1.2 ? [{ id: "rack" }] : []
  }

// Where the held tile is on screen, read before it is let go.
export const releasePoint = () =>
  document.querySelector(".floating-tile .game-tile")?.getBoundingClientRect()

// Carry a dropped tile from where it was released to where it now lies.
export function settleTile(rackIndex: number, from: DOMRect) {
  const tile = document.querySelector(`[data-tile="${rackIndex}"]`)
  if (!tile || matchMedia("(prefers-reduced-motion: reduce)").matches) return
  // A tapped tile falls onto the board. This one is already there.
  tile.getAnimations().forEach((animation) => animation.finish())
  const to = tile.getBoundingClientRect()
  const x = from.x + from.width / 2 - to.x - to.width / 2
  const y = from.y + from.height / 2 - to.y - to.height / 2
  tile.animate(
    [
      {
        transform: `translate(${x}px, ${y}px) scale(${from.width / to.width}, ${from.height / to.height})`,
      },
      { transform: "scale(.95)", offset: 0.65 },
      { transform: "none" },
    ],
    { duration: Math.min(340, 170 + Math.hypot(x, y) / 2), easing: "ease-out" }
  )
}
