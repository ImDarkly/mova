import { useTranslation } from "react-i18next"
import { toast } from "sonner"

export const useCopyRoomLink = (rejoin = false) => {
  const { t } = useTranslation("room")

  return async (roomId: string) => {
    const url = `${window.location.origin}/room/${roomId}`
    try {
      await navigator.clipboard.writeText(url)
      const action = rejoin ? "copyRejoin" : "copyRoomLink"
      toast.success(t(`status.success.${action}.title`), {
        description: t(`status.success.${action}.description`),
      })
    } catch {
      toast.error(t("errors.clipboard.copyRoomLink.title"), {
        description: t("errors.clipboard.copyRoomLink.description"),
      })
    }
  }
}
