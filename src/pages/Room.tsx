import RoomLobby from "@/components/room/RoomLobby"
import { useRoomSession } from "@/hooks/room/useRoomSession"
import PlayerNameInput from "@/components/room/PlayerNameInput"
import BoardArt from "@/components/BoardArt"
import PageSplit from "@/components/PageSplit"
import { Button } from "@/components/ui/button"
import { getClientId } from "@/lib/clientId"
import { claimLobby } from "@/lib/lobbyLock"
import { getPlayerName, hasVisibleName, setPlayerName } from "@/lib/playerName"
import { useParams } from "react-router"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

export default function Room() {
  const { roomId } = useParams()
  const { t } = useTranslation("room")
  const [name, setName] = useState(() => getPlayerName()?.trim() ?? "")
  const [draft, setDraft] = useState("")

  const valid = hasVisibleName(draft)
  if (!roomId) return null
  if (hasVisibleName(name)) {
    const lockKey = JSON.stringify(["mova-lobby", roomId, getClientId()])
    return (
      <LobbyGate key={lockKey} roomId={roomId} name={name} lockKey={lockKey} />
    )
  }

  return (
    <PageSplit art={<BoardArt word={roomId} />}>
      <h1 className="page-heading">{t("labels.joinInvite", { roomId })}</h1>
      <form
        className="piece-card"
        onSubmit={(event) => {
          event.preventDefault()
          const value = draft.trim()
          if (!valid) return
          setPlayerName(value)
          setName(value)
        }}
      >
        <PlayerNameInput
          name={draft}
          onChange={setDraft}
          invalid={!!draft && !valid}
        />
        <Button type="submit" disabled={!valid}>
          {t("actions.joinRoom")}
        </Button>
      </form>
    </PageSplit>
  )
}

function LobbyGate({
  roomId,
  lockKey,
  name,
}: {
  roomId: string
  lockKey: string
  name: string
}) {
  const { t } = useTranslation("room")
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => claimLobby(lockKey, setAllowed), [lockKey, attempt])

  if (allowed === null) return null
  if (allowed) return <Lobby roomId={roomId} name={name} />
  return (
    <PageSplit art={<BoardArt word={roomId} />}>
      <div>
        <h1 className="page-heading">{t("duplicate.title")}</h1>
        <p className="page-copy">{t("duplicate.description", { roomId })}</p>
      </div>
      <Button className="page-action" onClick={() => setAttempt((n) => n + 1)}>
        {t("duplicate.retry")}
      </Button>
    </PageSplit>
  )
}

// Mount the socket only after the guest has a name and owns the lobby lock.
function Lobby({ roomId, name }: { roomId: string; name: string }) {
  const { players, send } = useRoomSession(roomId, name)
  return <RoomLobby players={players} send={send} roomId={roomId} />
}
