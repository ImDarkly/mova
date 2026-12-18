// Keep the lock callback pending for exactly the lifetime of the lobby.
export function claimLobby(key: string, onResult: (allowed: boolean) => void) {
  let active = true
  let release: () => void
  const lifetime = new Promise<void>((resolve) => {
    release = resolve
  })

  async function claim() {
    try {
      await navigator.locks.request(key, { ifAvailable: true }, (lock) => {
        if (!active) return
        onResult(lock !== null)
        if (lock) return lifetime
      })
    } catch {
      // Missing or restricted Web Locks must not prevent a normal join.
      if (active) onResult(true)
    }
  }
  // Strict Mode can clean up a mount before the first request is dispatched.
  queueMicrotask(() => {
    if (active) void claim()
  })
  return () => {
    active = false
    release()
  }
}
