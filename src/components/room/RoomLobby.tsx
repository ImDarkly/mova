import PlayerList from "./PlayerList"
import type { Player } from "@/types/room"
import ReadyButton from "./ReadyButton"
import { useReadyState } from "@/hooks/room/useReadyState"
import { useCopyRoomLink } from "@/hooks/room/useCopyRoomLink"
import { getClientId } from "@/lib/clientId"
import { useTranslation } from "react-i18next"
import BoardArt from "@/components/BoardArt"
import PageSplit from "@/components/PageSplit"
import RoomHeader from "./RoomHeader"
import { MAX_PLAYERS } from "@/lib/room"
export default function RoomLobby({
  players,
  send,
  roomId,
}: {
  players: Player[]
  roomId: string
  send: (data: { type: "READY" } | { type: "UNREADY" }) => boolean
}) {
  const { t } = useTranslation("room")
  const { t: common } = useTranslation("common")
  const { ready, toggle } = useReadyState(send)
  const copy = useCopyRoomLink()
  const waiting = players
    .filter((p) => p.id !== getClientId() && !p.ready)
    .map((p) => p.name)
  const names =
    waiting.length > 1
      ? waiting.slice(0, -1).join(", ") + ` ${common("and")} ` + waiting.at(-1)
      : waiting[0]
  return (
    <PageSplit
      header={<RoomHeader roomId={roomId} />}
      art={<BoardArt word={roomId} />}
    >
      <div>
        <h1 className="page-heading">{t("labels.gather")}</h1>
        <div className="page-copy" aria-live="polite">
          {players.length >= MAX_PLAYERS && (
            <p>
              {t("labels.full", {
                occupied: players.length,
                total: MAX_PLAYERS,
              })}
            </p>
          )}
          <p>
            {ready && waiting.length
              ? t("labels.waiting", { names })
              : t("labels.startsReady")}
          </p>
        </div>
      </div>
      <PlayerList players={players} onInvite={() => copy(roomId)} />
      <ReadyButton ready={ready} toggle={toggle} />
    </PageSplit>
  )
}
