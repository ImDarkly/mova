import { getClientId } from "@/lib/clientId"
import type { TileType } from "@/types/game"
import type { ServerMessage } from "@/types/messages"
import type { Player } from "@/types/room"
import usePartySocket from "partysocket/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import { getPlayerName } from "@/lib/playerName"

export function useGameSession(roomId: string) {
  const { t } = useTranslation("game")
  const navigate = useNavigate()
  const [tiles, setTiles] = useState<TileType[]>([])
  const [rackRevision, setRackRevision] = useState(0)
  const intentionalClose = useRef(false)
  const myId = getClientId()
  const [currentTurn, setCurrentTurn] = useState<string>("")
  const [players, setPlayers] = useState<Player[]>([])
  const [boardTiles, setBoardTiles] = useState<Record<string, TileType>>({})
  const [scores, setScores] = useState<Record<string, number>>({})
  const [gameOver, setGameOver] = useState<{
    winnerIds: string[]
    scores: Record<string, number>
  } | null>(null)
  const [lastError, setLastError] = useState<ServerMessage | null>(null)

  // Rack snapshots remount GameTurn. Keep a pending pass with the session.
  const skipping = useRef(false)
  const [skipState, setSkipState] = useState<"idle" | "pending" | "delayed">(
    "idle"
  )
  const finishSkip = () => {
    skipping.current = false
    setSkipState("idle")
  }

  useEffect(() => {
    if (skipState !== "pending") return
    const timeout = window.setTimeout(() => {
      if (skipping.current) setSkipState("delayed")
    }, 10_000)
    return () => window.clearTimeout(timeout)
  }, [skipState])

  const socket = usePartySocket({
    host:
      import.meta.env.VITE_PARTYKIT_HOST ?? `${window.location.hostname}:1999`,
    room: roomId,
    id: myId,
    query: {
      name: getPlayerName() ?? "",
    },
    onMessage(event) {
      try {
        const msg = JSON.parse(event.data) as ServerMessage
        switch (msg.type) {
          case "RACK_STATE":
            setTiles(msg.tiles)
            // The server sends a fresh rack after accepting a word, even for the same player.
            setRackRevision((revision) => revision + 1)
            break
          case "TURN_CHANGE":
            finishSkip()
            setCurrentTurn(msg.currentTurn)
            setScores(msg.scores)
            break
          case "ROOM_STATE":
            setPlayers(msg.players)
            break
          case "GAME_START":
            setCurrentTurn(msg.currentTurn)
            setScores(msg.scores)
            break
          case "BOARD_STATE":
            setBoardTiles(msg.board)
            break
          case "SUBMIT_ERROR": {
            const title = t(
              `errors.submit.${msg.error}.title`,
              "Submission Error"
            )
            const invalidWords = msg.invalidWords ?? []
            const description =
              invalidWords.length > 0
                ? t(
                    `errors.submit.${msg.error}.description`,
                    "An error occurred while submitting.",
                    { words: invalidWords.join(", ") }
                  )
                : "The words you placed are not in our dictionary."

            toast.error(title, { description })
            setLastError(msg)
            break
          }
          case "GAME_OVER":
            finishSkip()
            setGameOver({ winnerIds: msg.winnerIds, scores: msg.scores })
            break
        }
      } catch {
        console.log("non-JSON message:", event.data)
      }
    },
    onError() {
      intentionalClose.current = true
      toast.error(t("errors.connection.failed.title"), {
        description: t("errors.connection.failed.description"),
      })
      navigate("/")
    },
    onClose() {
      if (intentionalClose.current) return
      intentionalClose.current = true
      toast.error(t("errors.connection.lost.title"), {
        description: t("errors.connection.lost.description"),
      })
      navigate("/")
    },
  })

  const send = useCallback(
    (data: object) => socket.send(JSON.stringify(data)),
    [socket]
  )

  const skipTurn = () => {
    if (skipping.current) return false
    skipping.current = true
    try {
      if (socket.readyState !== WebSocket.OPEN)
        throw new Error("Socket unavailable")
      send({ type: "SKIP_TURN" })
      setSkipState("pending")
      return true
    } catch {
      finishSkip()
      toast.error(t("errors.skip.failed.title"), {
        description: t("errors.skip.failed.description"),
      })
      return false
    }
  }

  const isMyTurn = currentTurn === myId

  return {
    tiles,
    rackRevision,
    players,
    currentTurn,
    isMyTurn,
    skipTurn,
    skipState,
    boardTiles,
    send,
    scores,
    gameOver,
    lastError,
  }
}
