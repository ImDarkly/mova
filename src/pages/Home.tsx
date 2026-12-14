import PlayerNameInput from "@/components/room/PlayerNameInput"
import CreateRoomButton from "@/components/room/CreateRoomButton"
import JoinRoomInput from "@/components/room/JoinRoomInput"
import TitleTiles from "@/components/TitleTiles"
import { getPlayerName, setPlayerName } from "@/lib/playerName"
import { useState } from "react"
import { useTranslation } from "react-i18next"
export default function Home() {
  const { t } = useTranslation("common")
  const [name, setName] = useState(getPlayerName() ?? "")
  return (
    <main className="page-shell">
      <div className="page-column">
        <header>
          <h1 className="sr-only">mova</h1>
          <TitleTiles word="MOVA" />
          <p className="page-copy">{t("tagline")}</p>
        </header>
        <section className="piece-card">
          <PlayerNameInput
            name={name}
            onChange={(value) => {
              setName(value)
              if (value.trim()) setPlayerName(value)
            }}
          />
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
