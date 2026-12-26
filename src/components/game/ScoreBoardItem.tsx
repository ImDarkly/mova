import type { Player } from "@/types/room"
import { useTranslation } from "react-i18next"
import PlayerAnimal from "@/components/PlayerAnimal"
export default function ScoreBoardItem({
  player,
  isMe,
  currentTurn,
  score,
  index,
  refused,
}: {
  player: Player
  isMe: boolean
  currentTurn?: string
  score: number
  index: number
  refused: boolean
}) {
  const { t } = useTranslation("game")
  const turn = player.id === currentTurn
  return (
    <div
      className={`player-score ${turn ? "current-player" : ""}`}
      data-player={player.id}
      aria-current={turn ? "step" : undefined}
    >
      <PlayerAnimal
        index={index}
        mood={turn ? (refused ? "sad" : "turn") : undefined}
      />
      <div className="player-name">
        <span
          className={isMe ? "self-name truncate" : "block truncate"}
          style={{ opacity: player.connected ? 1 : 0.5 }}
        >
          {player.name}
        </span>
        {!player.connected && (
          <span className="sr-only">{t("labels.disconnected")}</span>
        )}
        {isMe && <span className="self-marker">{t("labels.you")}</span>}
        {turn && <span className="playing-label">{t("labels.playing")}</span>}
      </div>
      <span className="score-stick player-points">{score}</span>
    </div>
  )
}
