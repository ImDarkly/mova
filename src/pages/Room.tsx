import RoomLayout from "@/components/room/RoomLayout"
import RoomLobby from "@/components/room/RoomLobby"
import { useRoomSession } from "@/hooks/room/useRoomSession"
import { Button } from "@/components/ui/button"
import { getClientId } from "@/lib/clientId"
import { claimLobby } from "@/lib/lobbyLock"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router"

export default function Room() {
  const { roomId } = useParams<{ roomId: string }>()
  if (!roomId) return null
  const lockKey = JSON.stringify(["mova-lobby", roomId, getClientId()])
  return <LobbyGate key={lockKey} roomId={roomId} lockKey={lockKey} />
}

function LobbyGate({ roomId, lockKey }: { roomId: string; lockKey: string }) {
  const { t } = useTranslation("room")
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => claimLobby(lockKey, setAllowed), [lockKey, attempt])

  if (allowed === null) return null
  if (allowed) return <ConnectedLobby roomId={roomId} />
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

function ConnectedLobby({ roomId }: { roomId: string }) {
  const { players, send } = useRoomSession(roomId)
  return (
    <RoomLayout roomId={roomId}>
      <div className="flex min-h-0 w-full flex-1 flex-col gap-2">
        <RoomLobby players={players} send={send} roomId={roomId} />
      </div>
    </RoomLayout>
  )
}
