import { useTranslation } from "react-i18next"

export default function PlayerNameInput({
  name,
  onChange,
}: {
  name: string
  onChange: (name: string) => void
}) {
  const { t } = useTranslation("common")
  return (
    <div>
      <label htmlFor="player-name">{t("nameInput")}</label>
      <input
        id="player-name"
        required
        autoComplete="nickname"
        placeholder={t("namePlaceholder")}
        value={name}
        onChange={(event) => onChange(event.target.value)}
        maxLength={20}
        aria-describedby="name-helper"
      />
      <p id="name-helper" className="card-helper">
        {t("nameHelper")}
      </p>
    </div>
  )
}
