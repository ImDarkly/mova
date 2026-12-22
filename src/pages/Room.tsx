import RoomLayout from "@/components/room/RoomLayout"
import RoomLobby from "@/components/room/RoomLobby"
import { useRoomSession } from "@/hooks/room/useRoomSession"
import PlayerNameInput from "@/components/room/PlayerNameInput"
import TitleTiles from "@/components/TitleTiles"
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
    return <LobbyGate key={lockKey} roomId={roomId} name={name} lockKey={lockKey} />
  }

  return (
    <main className="page-shell">
      <div className="page-column">
        <header>
          <TitleTiles word="MOVA" />
          <h1 className="page-heading">{t("labels.joinInvite", { roomId })}</h1>
        </header>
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
      </div>
    </main>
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
    <main className="page-shell">
      <div className="page-column">
        <h1 className="page-heading">{t("duplicate.title")}</h1>
        <p className="page-copy">{t("duplicate.description", { roomId })}</p>
        <Button
          className="page-action"
          onClick={() => setAttempt((n) => n + 1)}
        >
          {t("duplicate.retry")}
        </Button>
      </div>
    </main>
  )
}

// Mount the socket only after the guest has a name and owns the lobby lock.
function Lobby({ roomId, name }: { roomId: string; name: string }) {
  const { players, send } = useRoomSession(roomId, name)
  return (
    <RoomLayout roomId={roomId}>
      <div className="flex min-h-0 w-full flex-1 flex-col gap-2">
        <RoomLobby players={players} send={send} roomId={roomId} />
      </div>
    </RoomLayout>
  )
}
