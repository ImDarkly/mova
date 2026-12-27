import type { ReactNode } from "react"

// Every page outside the game: words on one side, a piece of the board on the other.
export default function PageSplit({
  header,
  art,
  children,
}: {
  header?: ReactNode
  art: ReactNode
  children: ReactNode
}) {
  return (
    <main className="page-shell">
      <div className="page-pitch">
        {header ?? (
          <header className="room-header">
            <Logo />
          </header>
        )}
        <div className="page-column">{children}</div>
      </div>
      {art}
    </main>
  )
}

export function Logo() {
  return <span className="logo">mova</span>
}
