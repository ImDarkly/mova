import { useState } from "react"
import { useTranslation } from "react-i18next"

export default function PlayerNameInput({
  name,
  onChange,
}: {
  name: string
  onChange: (name: string) => void
}) {
  const { t } = useTranslation("common")
  const [shortened, setShortened] = useState(false)
  return (
    <div>
      <label htmlFor="player-name">{t("nameInput")}</label>
      <input
        id="player-name"
        required
        autoComplete="nickname"
        placeholder={t("namePlaceholder")}
        value={name}
        onPaste={(event) => {
          const { value, maxLength, selectionStart, selectionEnd } =
            event.currentTarget
          const selected = (selectionEnd ?? 0) - (selectionStart ?? 0)
          const pasted = event.clipboardData
            .getData("text/plain")
            .replace(/[\r\n]/g, "")
          setShortened(pasted.length > maxLength - value.length + selected)
        }}
        onChange={(event) => {
          if ((event.nativeEvent as InputEvent).inputType !== "insertFromPaste")
            setShortened(false)
          onChange(event.target.value)
        }}
        maxLength={20}
        aria-describedby="name-helper"
      />
      <p
        role="status"
        id="name-helper"
        className={shortened ? "card-helper" : "sr-only"}
      >
        {t(shortened ? "nameShortened" : "nameHelper")}
      </p>
    </div>
  )
}
