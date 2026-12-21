import CreateRoomButton from "@/components/room/CreateRoomButton"
import JoinRoomInput from "@/components/room/JoinRoomInput"
import TitleTiles from "@/components/TitleTiles"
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
    <main className="page-shell">
      <div className="page-column">
        <header>
          <h1 className="sr-only">mova</h1>
          <TitleTiles word="MOVA" />
          <p className="page-copy">{t("tagline")}</p>
        </header>
        <section className="piece-card">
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
              <p id="name-helper" role="status" className="card-helper flex-1">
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
                  className="min-h-11 min-w-11 text-sm font-semibold underline underline-offset-4"
                  onClick={toggleSavedName}
                >
                  {t(removed ? "undo" : "forgetName")}
                </button>
              )}
            </div>
          </div>
          <CreateRoomButton disabled={!name.trim()} />
          <div className="card-divider">{t("orJoin")}</div>
          <JoinRoomInput disabled={!name.trim()} />
        </section>
      </div>
      <div className="loose-tiles" aria-hidden="true">
        {["W", "R", "D"].map((l) => (
          <span key={l} className="title-tile">
            {l}
            <small>{l === "W" ? 4 : l === "D" ? 2 : 1}</small>
          </span>
        ))}
      </div>
    </main>
  )
}
