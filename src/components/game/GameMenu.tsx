import { Menu } from "@base-ui/react/menu"
import { Ellipsis, SkipForward, Copy, LogOut } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useCopyRoomLink } from "@/hooks/room/useCopyRoomLink"
import { useTranslation } from "react-i18next"
export default function GameMenu({
  roomId,
  disabled,
  onSkip,
  onLeave,
}: {
  roomId: string
  disabled: boolean
  onSkip: () => void
  onLeave: () => void
}) {
  const { t } = useTranslation("game")
  const { t: room } = useTranslation("room")
  const copy = useCopyRoomLink(true)
  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="room-chip lg:hidden"
            aria-label={t("actions.more")}
          />
        }
      >
        <Ellipsis size={18} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          sideOffset={14}
          collisionPadding={16}
          align="end"
          className="z-40"
        >
          <Menu.Popup className="board-frame game-menu">
            <Menu.Item disabled={disabled} onClick={onSkip}>
              <SkipForward />
              {t("actions.skip")}
            </Menu.Item>
            <Menu.Item onClick={() => copy(roomId)}>
              <Copy />
              <span>
                {room("actions.copyRejoin")}
                <small className="block text-sm text-muted-foreground">
                  {room("labels.rejoinOnly")}
                </small>
              </span>
            </Menu.Item>
            <Menu.Separator className="my-1 h-px bg-border" />
            <Menu.Item className="text-destructive" onClick={onLeave}>
              <LogOut />
              {t("actions.leave")}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
