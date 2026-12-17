import { useJoinRoom } from "@/hooks/room/useJoinRoom"
import { useState } from "react"
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp"
import { Button } from "@/components/ui/button"
import { useTranslation } from "react-i18next"
import { REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp"
import { parseRoomPaste, ROOM_CODE_LENGTH } from "@/lib/roomId"
export default function JoinRoomInput({ disabled }: { disabled?: boolean }) {
  const { t } = useTranslation("room")
  const [code, setCode] = useState("")
  const [fromLink, setFromLink] = useState(false)
  const joinRoom = useJoinRoom()
  return (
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
          if (!result) return
          setCode(result.code)
          setFromLink(result.fromLink)
        }}
        onChange={(v) => {
          setFromLink(false)
          setCode(v.toUpperCase())
        }}
        pattern={REGEXP_ONLY_DIGITS_AND_CHARS}
        inputMode="text"
        containerClassName="w-full"
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            !disabled &&
            code.length === ROOM_CODE_LENGTH
          )
            joinRoom(code)
        }}
      >
        <InputOTPGroup className="otp-group">
          {Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => (
            <InputOTPSlot key={i} index={i} />
          ))}
        </InputOTPGroup>
      </InputOTP>
      <p id="room-code-help" className="card-helper" role="status">
        {t(fromLink ? "labels.inviteFilled" : "labels.roomCodeHelp")}
      </p>
      <Button
        className="card-secondary"
        disabled={disabled || code.length !== ROOM_CODE_LENGTH}
        onClick={() => joinRoom(code)}
      >
        {t("actions.joinRoom")}
      </Button>
    </div>
  )
}
