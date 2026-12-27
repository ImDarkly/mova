import Board from "@/components/game/Board"
import Rack from "@/components/game/Rack"
import ScoreBoardList from "@/components/game/ScoreBoardList"
import Tile from "@/components/game/Tile"
import GameOver from "@/components/game/GameOver"
import GameMenu from "@/components/game/GameMenu"
import RoomLayout from "@/components/room/RoomLayout"
import LeaveRoomButton from "@/components/room/LeaveRoomButton"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog"
import { useGameSession } from "@/hooks/game/useGameSession"
import { useScoreFlight } from "@/hooks/game/useScoreFlight"
import { useTileAssignment } from "@/hooks/game/useTileAssignment"
import {
  aimWithTile,
  holdTile,
  liftFor,
  releasePoint,
  settleTile,
} from "@/lib/drag"
import { readWord } from "@/lib/word"
import type { TileType } from "@/types/game"
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDndContext,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import { LoaderCircle, Undo2 } from "lucide-react"
import { useEffect, useLayoutEffect, useState, type CSSProperties } from "react"
import { useParams } from "react-router"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
function GameTurn({
  roomId,
  session,
  entering,
  onLeave,
}: {
  roomId: string
  entering: boolean
  session: ReturnType<typeof useGameSession>
  onLeave: () => void
}) {
  const { t } = useTranslation("game")
  const {
    tiles,
    players,
    currentTurn,
    isMyTurn,
    skipState,
    skipTurn,
    boardTiles,
    send,
    scores,
    lastError,
  } = session
  const {
    rack,
    assignTile,
    pendingTiles,
    returnTile,
    isOccupied,
    assignments,
  } = useTileAssignment(tiles)
  const [selected, setSelected] = useState<number | null>(null)
  const [activeTile, setActiveTile] = useState<{
    tile: TileType
    squareSize: number
    lift: number
  } | null>(null)
  const [dropped, setDropped] = useState<{
    index: number
    from: DOMRect
  } | null>(null)
  const [submission, setSubmission] = useState<{
    error: typeof lastError
  } | null>(null)
  const [returned, setReturned] = useState<{
    draft: typeof assignments
    board: typeof boardTiles
  } | null>(null)
  // Tiles that just went back to the rack, in the order they land there.
  const [cameBack, setCameBack] = useState<number[]>([])
  const [skipOpen, setSkipOpen] = useState(false)
  const submitting = submission !== null && submission.error === lastError
  const disabled = !isMyTurn || submitting || skipState !== "idle"
  const hasPlacements = Object.keys(assignments).length > 0
  const word = readWord({ ...boardTiles, ...pendingTiles }, pendingTiles)
  const refusedWords =
    submission && !submitting && lastError?.type === "SUBMIT_ERROR"
      ? (lastError.invalidWords ?? [])
      : []
  const wrongCells =
    word?.words
      .filter((w) => refusedWords.includes(w.word))
      .flatMap((w) => w.cells) ?? []
  const refused = refusedWords.length > 0
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { distance: 10 } })
  )
  useEffect(() => {
    const clear = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null)
    }
    window.addEventListener("keydown", clear)
    return () => window.removeEventListener("keydown", clear)
  }, [])
  const takeBack = (indexes: number[]) => {
    indexes.forEach(returnTile)
    setCameBack(indexes)
    setSubmission(null)
  }
  const takeAllBack = () => takeBack(Object.keys(assignments).map(Number))
  const clear = () => {
    setReturned(null)
    takeAllBack()
    setSelected(null)
  }
  const place = (index: number, row: number, col: number) => {
    if (disabled || isOccupied(row, col) || boardTiles[`${row},${col}`]) return
    setReturned(null)
    assignTile(index, { row, col })
    setCameBack([])
    setSubmission(null)
    setSelected(null)
  }
  // The turn key resets rack changes. Board updates can arrive independently.
  const canUndo = returned && returned.board === boardTiles && !disabled
  const undoReturn = () => {
    if (!canUndo) return
    for (const [index, position] of Object.entries(returned.draft)) {
      if (position) assignTile(Number(index), position)
    }
    setSelected(null)
    setReturned(null)
  }
  const dragStart = (event: DragStartEvent) => {
    if (disabled) return
    setSelected(null)
    const data = event.active.data.current as { tile?: TileType } | undefined
    const square = document.querySelector(".board-square")
    if (data?.tile && square)
      setActiveTile({
        tile: data.tile,
        squareSize: square.clientWidth,
        lift: liftFor(event.activatorEvent),
      })
  }
  useLayoutEffect(() => {
    if (dropped) settleTile(dropped.index, dropped.from)
  }, [dropped])
  const dragEnd = (event: DragEndEvent) => {
    const from = releasePoint()
    setActiveTile(null)
    const index = event.active.data.current?.rackIndex
    const over = event.over
    if (typeof index !== "number") return
    if (from) setDropped({ index, from })
    if (disabled || !over) return
    if (over.id === "rack") {
      if (index in assignments) takeBack([index])
      return
    }
    const { row, col } = over.data.current ?? {}
    if (typeof row === "number" && typeof col === "number")
      place(index, row, col)
  }
  const submit = () => {
    if (disabled || !hasPlacements) return
    setSelected(null)
    setSubmission({ error: lastError })
    try {
      send({
        type: "SUBMIT_TURN",
        placements: Object.entries(assignments).flatMap(([index, coord]) =>
          coord
            ? [{ rackIndex: Number(index), row: coord.row, col: coord.col }]
            : []
        ),
      })
    } catch {
      setSubmission(null)
      toast.error(t("errors.connection.failed.title"))
    }
  }
  const skip = () => {
    setSkipOpen(false)
    if (!disabled && skipTurn()) clear()
  }
  const selectedTile = selected === null ? null : rack[selected]
  const turnName = players.find((p) => p.id === currentTurn)?.name ?? ""
  return (
    <DndContext
      sensors={sensors}
      modifiers={[holdTile]}
      collisionDetection={aimWithTile(activeTile?.lift ?? 0)}
      onDragStart={dragStart}
      onDragEnd={dragEnd}
      onDragCancel={() => setActiveTile(null)}
    >
      <RoomLayout
        roomId={roomId}
        entering={entering}
        onLeave={onLeave}
        gameActions={
          <GameMenu
            roomId={roomId}
            disabled={disabled}
            onSkip={() => setSkipOpen(true)}
            onLeave={onLeave}
          />
        }
      >
        <div className="game-layout">
          <ScoreBoardList
            players={players}
            currentTurn={currentTurn}
            scores={scores}
            refused={refused}
          />
          <main className="game-main">
            <div className="board-space @container-[size]">
              <Board
                boardTiles={{ ...boardTiles, ...pendingTiles }}
                assignments={assignments}
                disabled={disabled}
                selecting={selected !== null}
                wrongCells={wrongCells}
                onPlace={(row, col) => {
                  if (selected !== null) place(selected, row, col)
                }}
                onReturn={(index) => takeBack([index])}
              />
            </div>
            <div className="game-dock">
              <div className="word-line">
                {word && (
                  <>
                    <b className={refused ? "wrong" : undefined}>{word.word}</b>
                    {!refused && <strong>{word.points}</strong>}
                  </>
                )}
                <p
                  className="game-status"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {skipState === "delayed" ? (
                    t("skip.delayed")
                  ) : skipState === "pending" ? (
                    t("skip.pending")
                  ) : submitting ? (
                    t("status.checking")
                  ) : isMyTurn && selectedTile ? (
                    <strong key={selected}>
                      {t("status.selected", {
                        letter: selectedTile.letter || t("tile.blank"),
                      })}
                    </strong>
                  ) : refused ? (
                    t("status.refused", { words: refusedWords.join(", ") })
                  ) : canUndo ? (
                    <>
                      {t("status.returned", {
                        count: Object.keys(returned.draft).length,
                      })}
                      <Button variant="ghost" onClick={undoReturn}>
                        {t("actions.undo")}
                      </Button>
                    </>
                  ) : isMyTurn ? (
                    <>
                      <strong>{t("status.yourTurn")}</strong>{" "}
                      {hasPlacements ? (
                        t("status.ready")
                      ) : (
                        <>
                          <span className="lg:hidden">{t("status.tap")}</span>
                          <span className="hidden lg:inline">
                            {t("status.tapOrDrag")}
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <>{t("status.playing", { name: turnName })}</>
                  )}
                </p>
              </div>
              <Rack
                tiles={rack}
                disabled={disabled}
                selected={selected}
                onSelect={(i) => setSelected(selected === i ? null : i)}
                cameBack={cameBack}
              />
              <div className="game-controls">
                {skipState === "delayed" ? (
                  <Button
                    className="play-button"
                    onClick={() => window.location.reload()}
                  >
                    {t("skip.reload")}
                  </Button>
                ) : (
                  <Button
                    className="play-button"
                    disabled={disabled || !hasPlacements}
                    aria-disabled={disabled || !hasPlacements}
                    onClick={submit}
                  >
                    {submitting && <LoaderCircle className="animate-spin" />}
                    {t(submitting ? "actions.playing" : "actions.play")}
                  </Button>
                )}
                <Button
                  className="rack-return"
                  variant="secondary"
                  disabled={disabled || !hasPlacements}
                  aria-label={t("actions.returnAll")}
                  onClick={() => {
                    takeAllBack()
                    setSelected(null)
                    setReturned({ draft: assignments, board: boardTiles })
                  }}
                >
                  <Undo2 className="size-6" />
                </Button>
                <Button
                  className="skip-button"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => setSkipOpen(true)}
                >
                  {t("actions.skip")}
                </Button>
              </div>
            </div>
          </main>
        </div>
      </RoomLayout>
      <DragOverlay dropAnimation={null}>
        {activeTile && (
          <FloatingTile
            tile={activeTile.tile}
            squareSize={activeTile.squareSize}
          />
        )}
      </DragOverlay>
      <AlertDialog open={skipOpen} onOpenChange={setSkipOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("skip.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("skip.description")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("skip.cancel")}</AlertDialogCancel>
            <AlertDialogAction disabled={disabled} onClick={skip}>
              {t("actions.skip")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DndContext>
  )
}
// Over the board the held tile looks like a tile on the board, a touch larger.
function FloatingTile({
  tile,
  squareSize,
}: {
  tile: TileType
  squareSize: number
}) {
  const { over } = useDndContext()
  const size = { "--square": `${squareSize}px` } as CSSProperties
  return (
    <div
      className={`floating-tile ${over?.id === "rack" ? "" : "over-board"}`}
      style={size}
    >
      <Tile tile={tile} lifted />
    </div>
  )
}
// Player changes and authoritative rack snapshots begin a new draft.
function GameSessionView({ roomId }: { roomId: string }) {
  const session = useGameSession(roomId)
  const [leaveOpen, setLeaveOpen] = useState(false)
  // GameTurn is replaced every turn; its pieces should only be dealt in once.
  const [entering, setEntering] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setEntering(false), 1200)
    return () => window.clearTimeout(timer)
  }, [])
  useScoreFlight(session.boardTiles, session.scores)
  return (
    <>
      {session.gameOver ? (
        <GameOver players={session.players} result={session.gameOver} />
      ) : (
        <GameTurn
          key={`${session.currentTurn}:${session.rackRevision}`}
          roomId={roomId}
          entering={entering}
          session={session}
          onLeave={() => setLeaveOpen(true)}
        />
      )}
      <LeaveRoomButton
        hideTrigger
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
      />
    </>
  )
}
export default function Game() {
  const { roomId } = useParams<{ roomId: string }>()
  return roomId ? <GameSessionView roomId={roomId} /> : null
}
