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

export function setPlayerName(name: string): boolean {
  const value = name.trim()
  try {
    localStorage.setItem(KEY, value)
    visitName = null
    return true
  } catch {
    // Preserve the name across client-side navigation if storage is disabled.
    visitName = value
    return false
  }
}

export function forgetPlayerName(): boolean {
  try {
    localStorage.removeItem(KEY)
    visitName = null
    return true
  } catch {
    return false
  }
}

// A failed read must not be mistaken for permission to overwrite a name.
export function pendingNameReplacement(): string | null {
  try {
    return localStorage.getItem(KEY)?.trim() ?? ""
  } catch {
    return null
  }
}

export function onNameSaved(callback: () => void) {
  function handle(event: StorageEvent) {
    if (
      event.key === KEY &&
      event.storageArea === localStorage &&
      event.newValue
    )
      callback()
  }
  window.addEventListener("storage", handle)
  return () => window.removeEventListener("storage", handle)
}

export function hasVisibleName(value: string): boolean {
  return /[^\p{White_Space}\p{Default_Ignorable_Code_Point}]/u.test(value)
}
