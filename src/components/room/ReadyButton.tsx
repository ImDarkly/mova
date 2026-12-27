import { Button } from "@/components/ui/button"
import { useTranslation } from "react-i18next"
export default function ReadyButton({
  ready,
  toggle,
}: {
  ready: boolean
  toggle: () => void
}) {
  const { t } = useTranslation("room")
  return (
    <Button
      className="page-action"
      onClick={toggle}
      variant={ready ? "outline" : "default"}
    >
      {t(ready ? "player.notReady" : "actions.imReady")}
    </Button>
  )
}
