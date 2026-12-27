import type { Player } from "@/types/room"
import { useTranslation } from "react-i18next"
import PlayerAnimal from "@/components/PlayerAnimal"
export default function PlayerItem({
  player,
  isMe,
  index,
}: {
  player: Player
  isMe: boolean
  index: number
}) {
  const { t } = useTranslation("room")
  return (
    <div className="seat-row" style={{ opacity: player.connected ? 1 : 0.5 }}>
      <PlayerAnimal index={index} />
      <span className="min-w-0 wrap-anywhere">{player.name}</span>
      {isMe && <span className="you-pill">{t("labels.you")}</span>}
      <span
        className={`status-chip ${player.ready && player.connected ? "score-stick" : ""}`}
      >
        {t(
          !player.connected
            ? "player.away"
            : player.ready
              ? "player.ready"
              : "player.notReady"
        )}
      </span>
    </div>
  )
}
