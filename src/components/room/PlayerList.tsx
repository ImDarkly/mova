import type { Player } from "@/types/room"
import PlayerItem from "./PlayerItem"
import { getClientId } from "@/lib/clientId"
import { MAX_PLAYERS } from "@/lib/room"
import { useTranslation } from "react-i18next"
import { Button } from "@/components/ui/button"
import { Copy } from "lucide-react"
export default function PlayerList({
  players,
  onInvite,
}: {
  players: Player[]
  onInvite: () => void
}) {
  const { t } = useTranslation("room")
  return (
    <div className="piece-card seat-list">
      {players.map((p, i) => (
        <PlayerItem
          key={p.id}
          player={p}
          isMe={p.id === getClientId()}
          index={i}
        />
      ))}
      {Array.from(
        { length: Math.max(0, MAX_PLAYERS - players.length) },
        (_, i) => (
          <div key={i} className="seat-row seat-empty">
            <span className="empty-seat" aria-hidden="true" />
            {t("labels.emptySeat")}
            {i === 0 && (
              <Button
                variant="ghost"
                className="text-button -mr-3 ml-auto"
                onClick={onInvite}
              >
                <Copy />
                {t("actions.copyRoomLink")}
              </Button>
            )}
          </div>
        )
      )}
    </div>
  )
}
