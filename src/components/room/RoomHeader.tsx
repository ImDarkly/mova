import { Logo } from "@/components/PageSplit"
import type { ReactNode } from "react"
import LeaveRoomButton from "./LeaveRoomButton"
import RoomIdDisplay from "./RoomIdDisplay"
export default function RoomHeader({
  roomId,
  gameActions,
  onLeave,
}: {
  roomId: string
  gameActions?: ReactNode
  onLeave?: () => void
}) {
  return (
    <header className="room-header">
      <Logo />
      <RoomIdDisplay roomId={roomId} rejoin={Boolean(gameActions)} />
      {gameActions ? (
        <>
          <div className="hidden lg:block">
            <LeaveRoomButton onRequestLeave={onLeave} />
          </div>
          {gameActions}
        </>
      ) : (
        <LeaveRoomButton />
      )}
    </header>
  )
}
