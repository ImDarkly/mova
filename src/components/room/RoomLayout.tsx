import type { ReactNode } from "react"
import RoomHeader from "./RoomHeader"
export default function RoomLayout({
  roomId,
  children,
  gameActions,
  entering,
  onLeave,
}: {
  roomId: string
  children: ReactNode
  gameActions?: ReactNode
  entering?: boolean
  onLeave?: () => void
}) {
  return (
    <div className={`room-layout ${entering ? "entering" : ""}`}>
      <RoomHeader roomId={roomId} gameActions={gameActions} onLeave={onLeave} />
      {children}
    </div>
  )
}
