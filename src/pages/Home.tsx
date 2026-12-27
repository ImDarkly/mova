import CreateRoomButton from "@/components/room/CreateRoomButton"
import JoinRoomInput from "@/components/room/JoinRoomInput"
import BoardArt from "@/components/BoardArt"
import PageSplit from "@/components/PageSplit"
import {
  forgetPlayerName,
  getPlayerName,
  pendingNameReplacement,
  onNameSaved,
  setPlayerName,
} from "@/lib/playerName"
import { useLayoutEffect, useState } from "react"
import { useTranslation } from "react-i18next"
export default function Home() {
  const { t } = useTranslation("common")
  const [saved, setSaved] = useState(() => getPlayerName()?.trim() ?? "")
  const [name, setName] = useState(saved)
  const [removed, setRemoved] = useState("")
  const [error, setError] = useState(false)

  const [replaced, setReplaced] = useState(false)

  function reconcileName() {
    const replacement = pendingNameReplacement()
    if (replacement === null) {
      setError(true)
      return false
    }
    if (!replacement) return true
    setSaved(replacement)
    setName(replacement)
    setRemoved("")
    setError(false)
    setReplaced(true)
    return false
  }

  useLayoutEffect(() => {
    if (!removed) return
    return onNameSaved(reconcileName)
  }, [removed])

  function edit(value: string) {
    setReplaced(false)
    setName(value)
    setRemoved("")
    const trimmed = value.trim()
    const failed = !!trimmed && !setPlayerName(trimmed)
    setError(failed)
    if (trimmed && !failed) setSaved(trimmed)
  }

  function toggleSavedName() {
    setReplaced(false)
    if (removed) {
      if (!reconcileName()) return
      if (!setPlayerName(removed)) return setError(true)
      setSaved(removed)
      setName(removed)
      setRemoved("")
    } else {
      if (!forgetPlayerName()) return setError(true)
      setRemoved(saved)
      setSaved("")
      setName("")
    }
    setError(false)
  }
  return (
    <PageSplit
      art={
        <BoardArt word="MOVA" down={{ "7,3": "W", "9,3": "R", "10,3": "D" }} />
      }
    >
      <div>
        <h1 className="page-heading">{t("title")}</h1>
        <p className="page-copy">{t("tagline")}</p>
      </div>
      <JoinRoomInput needsName={!name.trim()}>
        <div>
          <label htmlFor="player-name">{t("nameInput")}</label>
          <input
            id="player-name"
            autoComplete="nickname"
            placeholder={t("namePlaceholder")}
            value={name}
            onChange={(event) => edit(event.target.value)}
            maxLength={20}
            aria-describedby="name-helper"
          />
          <div className="flex items-center gap-2">
            <p
              id="name-helper"
              role="status"
              className={
                error || removed || replaced ? "card-helper flex-1" : "sr-only"
              }
            >
              {t(
                error
                  ? "storageError"
                  : removed
                    ? "forgotten"
                    : replaced
                      ? "nameReplaced"
                      : "nameHelper"
              )}
            </p>
            {(saved || removed) && (
              <button
                type="button"
                className="text-button"
                onClick={toggleSavedName}
              >
                {t(removed ? "undo" : "forgetName")}
              </button>
            )}
          </div>
        </div>
        <CreateRoomButton disabled={!name.trim()} />
        <div className="card-divider">{t("orJoin")}</div>
      </JoinRoomInput>
    </PageSplit>
  )
}
