import { tileInk } from "@/lib/tile"
import { cn } from "@/lib/utils"
import type { TileType } from "@/types/game"
import { useDraggable } from "@dnd-kit/core"
import type { CSSProperties } from "react"
import { useTranslation } from "react-i18next"
interface TileProps {
  tile: TileType
  rackIndex?: number
  disabled?: boolean
  hidePoints?: boolean
  isPending?: boolean
  bonus?: { label: string; name: string }
  wrong?: boolean
  cameBack?: number
  selected?: boolean
  lifted?: boolean
  onClick?: () => void
}
export default function Tile({
  tile,
  rackIndex,
  disabled,
  hidePoints,
  isPending,
  bonus,
  wrong,
  cameBack = -1,
  selected,
  lifted,
  onClick,
}: TileProps) {
  const { t } = useTranslation("game")
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `rack-${rackIndex}`,
    disabled: disabled || rackIndex === undefined,
    data: { rackIndex, tile },
  })
  const face = (
    <>
      {isPending && bonus && (
        <span className="draft-bonus" aria-hidden="true">
          {bonus.label}
        </span>
      )}
      <span className="tile-letter">{tile.letter}</span>{" "}
      {!hidePoints && <span className="tile-points">{tile.points}</span>}
    </>
  )
  const className = cn(
    "game-tile",
    tileInk(tile.points),
    isPending && "pending",
    wrong && "wrong",
    cameBack >= 0 && "came-back",
    selected && "selected",
    lifted && "lifted",
    isDragging && "invisible"
  )
  if (rackIndex === undefined) return <span className={className}>{face}</span>
  return (
    <button
      type="button"
      ref={setNodeRef}
      data-tile={rackIndex}
      {...attributes}
      {...listeners}
      className={className}
      style={{ "--n": cameBack } as CSSProperties}
      disabled={disabled}
      aria-disabled={disabled}
      aria-description={isPending ? bonus?.name : undefined}
      aria-pressed={!isPending ? !!selected : undefined}
      aria-label={t(isPending ? "tile.return" : "tile.label", {
        letter: tile.letter,
        context: tile.letter ? undefined : "blank",
        count: tile.points,
      })}
      onClick={onClick}
    >
      {face}
    </button>
  )
}
