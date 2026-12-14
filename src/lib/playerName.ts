const KEY = "playerName"
let visitName: string | null = null

export function getPlayerName(): string | null {
  if (visitName !== null) return visitName
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function setPlayerName(name: string): void {
  const value = name.trim()
  try {
    localStorage.setItem(KEY, value)
    visitName = null
  } catch {
    // Preserve the name across client-side navigation if storage is disabled.
    visitName = value
  }
}
