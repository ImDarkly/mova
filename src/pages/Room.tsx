import RoomLayout from "@/components/room/RoomLayout"
import RoomLobby from "@/components/room/RoomLobby"
import { useRoomSession } from "@/hooks/room/useRoomSession"
import PlayerNameInput from "@/components/room/PlayerNameInput"
import TitleTiles from "@/components/TitleTiles"
import { Button } from "@/components/ui/button"
import { getPlayerName, setPlayerName } from "@/lib/playerName"
import { useParams } from "react-router"
import { useState } from "react"
import { useTranslation } from "react-i18next"

export default function Room() {
  const { roomId } = useParams()
  const { t } = useTranslation("room")
  const [name, setName] = useState(() => getPlayerName()?.trim() ?? "")
  const [draft, setDraft] = useState("")

  if (!roomId) return null
  if (name) return <Lobby roomId={roomId} name={name} />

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
            if (!value) return
            setPlayerName(value)
            setName(value)
          }}
        >
          <PlayerNameInput name={draft} onChange={setDraft} />
          <Button type="submit" disabled={!draft.trim()}>
            {t("actions.joinRoom")}
          </Button>
        </form>
      </div>
    </main>
  )
}

// Mount the socket only once the guest has a name.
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
