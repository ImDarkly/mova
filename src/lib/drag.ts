import {
  getClientRect,
  type CollisionDetection,
  type MeasuringConfiguration,
  type Modifier,
} from "@dnd-kit/core"
import { getEventCoordinates } from "@dnd-kit/utilities"

const FINGER_LIFT = 50

// The tile is centred on the pointer, and floats above a finger so it stays visible.
export const holdTile: Modifier = ({
  activatorEvent,
  activeNodeRect,
  transform,
}) => {
  const pointer = activatorEvent && getEventCoordinates(activatorEvent)
  if (!pointer || !activeNodeRect) return transform
  const { left, top, width, height } = activeNodeRect
  const lift = activatorEvent.type === "touchstart" ? FINGER_LIFT : 0
  return {
    ...transform,
    x: transform.x + pointer.x - left - width / 2,
    y: transform.y + pointer.y - top - height / 2 - lift,
  }
}

// The floating tile is already moved when it is first measured; leave that move out,
// or it is counted twice when looking for the square below it.
export const measuring: MeasuringConfiguration = {
  dragOverlay: {
    measure: (element) => getClientRect(element, { ignoreTransform: true }),
  },
}

// You aim with the tile, not the pointer: the nearest free square within three
// quarters of a square. Away from the board, the tile goes back to the rack.
export const aimWithTile: CollisionDetection = ({
  active,
  collisionRect,
  droppableContainers,
  droppableRects,
}) => {
  const x = collisionRect.left + collisionRect.width / 2
  const y = collisionRect.top + collisionRect.height / 2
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
