import { useJoinRoom } from "@/hooks/room/useJoinRoom"
import PlayerNameInput from "./PlayerNameInput"
import { setPlayerName } from "@/lib/playerName"
import { useState, useEffect, type ReactNode } from "react"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp"
import { Button } from "@/components/ui/button"
import { useTranslation } from "react-i18next"
import { REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp"
import { parseRoomPaste, ROOM_CODE_LENGTH } from "@/lib/roomId"
export default function JoinRoomInput({
  needsName,
  children,
}: {
  needsName: boolean
  children: ReactNode
}) {
  const { t } = useTranslation("room")
  const [joining, setJoining] = useState(false)
  const [code, setCode] = useState("")
  const [inviteRoomId, setInviteRoomId] = useState<string | null>(null)
  const [pasteRejected, setPasteRejected] = useState(false)
  const joinRoom = useJoinRoom()
  const submit = () => {
    if (code.length !== ROOM_CODE_LENGTH) return
    if (needsName) setJoining(true)
    else joinRoom(inviteRoomId ?? code)
  }
  if (joining) {
    const roomId = inviteRoomId ?? code
    return (
      <NameStep
        roomId={roomId}
        back={() => setJoining(false)}
        join={() => joinRoom(roomId)}
      />
    )
  }
  return (
    <section className="piece-card">
      {children}
      <div className="flex flex-col gap-3">
        <label htmlFor="room-code">{t("labels.roomCode")}</label>
        <InputOTP
          id="room-code"
          maxLength={ROOM_CODE_LENGTH}
          value={code}
          aria-describedby="room-code-help"
          onPasteCapture={(event) => {
            const text = event.clipboardData.getData("text/plain")
            // Preserve native editing when pasting part of a code.
            if (/^[a-zA-Z0-9]+$/.test(text) && text.length < ROOM_CODE_LENGTH)
              return
            event.preventDefault()
            event.stopPropagation()
            const result = parseRoomPaste(text, window.location.origin)
            setPasteRejected(!result)
            if (!result) return
            setCode(result.code.toUpperCase())
            setInviteRoomId(result.fromLink ? result.code : null)
          }}
          onChange={(v) => {
            setPasteRejected(false)
            setInviteRoomId(null)
            setCode(v.toUpperCase())
          }}
          pattern={REGEXP_ONLY_DIGITS_AND_CHARS}
          inputMode="text"
          containerClassName="w-full"
          onKeyDown={(e) => {
            if (e.key === "Enter") submit()
          }}
        >
          <InputOTPGroup className="otp-group">
            {Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => (
              <InputOTPSlot key={i} index={i} />
            ))}
          </InputOTPGroup>
        </InputOTP>
        <p
          id="room-code-help"
          className={pasteRejected || inviteRoomId ? "card-helper" : "sr-only"}
          role="status"
        >
          {t(
            pasteRejected
              ? "labels.pasteRejected"
              : inviteRoomId
                ? "labels.inviteFilled"
                : "labels.roomCodeHelp"
          )}
        </p>
        <Button
          variant="outline"
          disabled={code.length !== ROOM_CODE_LENGTH}
          onClick={submit}
        >
          {t("actions.joinRoom")}
        </Button>
      </div>
    </section>
  )
}

function NameStep({
  roomId,
  back,
  join,
}: {
  roomId: string
  back: () => void
  join: () => void
}) {
  const { t } = useTranslation("room")
  const [draft, setDraft] = useState("")
  useEffect(() => {
    document.getElementById("player-name")?.focus()
  }, [])
  return (
    <form
      className="piece-card"
      onSubmit={(event) => {
        event.preventDefault()
        if (!draft.trim()) return
        setPlayerName(draft.trim())
        join()
      }}
    >
      <h2 className="page-heading">{t("labels.joinInvite", { roomId })}</h2>
      <PlayerNameInput name={draft} onChange={setDraft} />
      <Button type="submit" disabled={!draft.trim()}>
        {t("actions.continue")}
      </Button>
      <Button type="button" variant="outline" onClick={back}>
        {t("actions.back")}
      </Button>
    </form>
  )
}
