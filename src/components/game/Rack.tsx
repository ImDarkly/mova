import Tile from "./Tile"
import type { TileType } from "@/types/game"
import { useDroppable } from "@dnd-kit/core"
interface RackProps {
  tiles: (TileType | null)[]
  disabled: boolean
  selected: number | null
  onSelect: (index: number) => void
  cameBack: number[]
}
export default function Rack({
  tiles,
  disabled,
  selected,
  onSelect,
  cameBack,
}: RackProps) {
  const { setNodeRef, isOver } = useDroppable({ id: "rack", disabled })
  return (
    <div
      ref={setNodeRef}
      className={`rack-stand ${isOver ? "rack-hover" : ""} ${disabled ? "rack-disabled" : ""}`}
    >
      <div className="rack-slots">
        {tiles.map((tile, i) => (
          <div className="rack-slot" key={i}>
            {tile ? (
              <Tile
                tile={tile}
                rackIndex={i}
                disabled={disabled}
                selected={selected === i}
                cameBack={cameBack.indexOf(i)}
                onClick={() => onSelect(i)}
              />
            ) : (
              <div className="empty-slot" />
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
