const KEY = "playerName"

export function getPlayerName(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function setPlayerName(name: string): boolean {
  try {
    localStorage.setItem(KEY, name.trim())
    return true
  } catch {
    return false
  }
}

export function forgetPlayerName(): boolean {
  try {
    localStorage.removeItem(KEY)
    return true
  } catch {
    return false
  }
}
