import type { Player } from "@/types/room"
import { getClientId } from "@/lib/clientId"
import BoardArt from "@/components/BoardArt"
import PageSplit from "@/components/PageSplit"
import PlayerAnimal from "@/components/PlayerAnimal"
import { Button } from "@/components/ui/button"
import { Crown } from "lucide-react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router"
export default function GameOver({
  players,
  result,
}: {
  players: Player[]
  result: { winnerIds: string[]; scores: Record<string, number> }
}) {
  const { t, i18n } = useTranslation("game")
  const navigate = useNavigate()
  const seat = (player: Player) => players.indexOf(player)
  const me = getClientId()
  const sorted = [...players].sort(
    (a, b) => (result.scores[b.id] ?? 0) - (result.scores[a.id] ?? 0)
  )
  const score = result.scores[me] ?? 0
  const place =
    1 + players.filter((p) => (result.scores[p.id] ?? 0) > score).length
  const category = new Intl.PluralRules(i18n.resolvedLanguage ?? "en", {
    type: "ordinal",
  }).select(place)
  const ordinal = t(`labels.gameOver.ordinal_${category}`, { count: place })
  const winner =
    result.winnerIds.length === 1
      ? players.find((player) => player.id === result.winnerIds[0])
      : undefined
  const remaining = sorted.filter((player) => player !== winner)
  return (
    <PageSplit
      art={
        <BoardArt
          word={[...(winner?.name ?? t("labels.gameOver.tieArt"))]
            .slice(0, 6)
            .join("")
            .toUpperCase()}
        />
      }
    >
      <div>
        <h1 className="page-heading">
          {!winner
            ? t("labels.gameOver.tie")
            : winner.id === me
              ? t("labels.gameOver.win")
              : t("labels.gameOver.wins", { name: winner.name })}
        </h1>
        <p className="page-copy">
          {t("labels.gameOver.finished", { place: ordinal, count: score })}
        </p>
      </div>
      {winner && (
        <div className="winner-card">
          <Crown size={20} aria-hidden="true" />
          <PlayerAnimal index={seat(winner)} mood="joy" />
          <span className="min-w-0 wrap-anywhere">{winner.name}</span>
          <span className="score-stick">
            {t("labels.gameOver.points", {
              count: result.scores[winner.id] ?? 0,
            })}
          </span>
        </div>
      )}
      {remaining.length > 0 && (
        <div className="piece-card seat-list">
          {remaining.map((p) => {
            const points = result.scores[p.id] ?? 0
            const rank =
              1 +
              sorted.filter((other) => (result.scores[other.id] ?? 0) > points)
                .length
            const won = result.winnerIds.includes(p.id)
            return (
              <div
                key={p.id}
                className={`seat-row ranking-row ${won ? "winner-row" : ""}`}
              >
                <span className="rank-number">{rank}</span>
                <PlayerAnimal index={seat(p)} mood={won ? "joy" : undefined} />
                <span className="truncate">
                  {p.id === me ? t("labels.you") : p.name}
                </span>
                <span className="score-stick">{points}</span>
              </div>
            )
          })}
        </div>
      )}
      <Button className="page-action" onClick={() => navigate("/")}>
        {t("labels.gameOver.goHome")}
      </Button>
    </PageSplit>
  )
}
