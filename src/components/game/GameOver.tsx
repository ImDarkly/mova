import type { Player } from "@/types/room"
import { getClientId } from "@/lib/clientId"
import Pawn from "@/components/Pawn"
import { Button } from "@/components/ui/button"
import { Crown, House } from "lucide-react"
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
    <main className="page-shell">
      <div className="page-column">
        <Crown className="mx-auto size-11 text-[#ffc074]" aria-hidden="true" />
        {winner ? (
          <div className="winner-card">
            <h1>
              <span className="block text-xs font-black tracking-widest uppercase">
                {t(
                  winner.id === me
                    ? "labels.gameOver.win"
                    : "labels.gameOver.winner"
                )}
              </span>
              <span className="my-1 block text-lg font-black wrap-anywhere">
                {winner.name}
              </span>
            </h1>
            <p>
              {t("labels.gameOver.points", {
                count: result.scores[winner.id] ?? 0,
              })}
            </p>
          </div>
        ) : (
          <h1 className="page-heading">{t("labels.gameOver.tie")}</h1>
        )}
        <p className="page-copy">
          {t("labels.gameOver.finished", { place: ordinal, count: score })}
        </p>
        {remaining.length > 0 && (
          <div className="piece-card">
            {remaining.map((p) => {
              const points = result.scores[p.id] ?? 0
              const rank =
                1 +
                sorted.filter(
                  (other) => (result.scores[other.id] ?? 0) > points
                ).length
              return (
                <div
                  key={p.id}
                  className={`seat-row ranking-row ${result.winnerIds.includes(p.id) ? "winner-row" : ""} ${p.id === me ? "my-ranking" : ""}`}
                >
                  <span className="rank-number">{rank}</span>
                  <Pawn
                    index={players.findIndex((other) => other.id === p.id)}
                  />
                  <span className="truncate">
                    {p.id === me ? t("labels.you") : p.name}
                  </span>
                  <span className="ml-auto text-lg font-semibold tabular-nums">
                    {points}
                  </span>
                </div>
              )
            })}
          </div>
        )}
        <Button className="page-action" onClick={() => navigate("/")}>
          <House size={18} />
          {t("labels.gameOver.goHome")}
        </Button>
      </div>
    </main>
  )
}
