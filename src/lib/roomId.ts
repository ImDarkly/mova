export const ROOM_CODE_LENGTH = 6
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ34679"

export function generateRoomId() {
  let result = ""
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    result += CHARS.charAt(Math.floor(Math.random() * CHARS.length))
  }
  return result
}

const roomCode = new RegExp(`^[a-zA-Z0-9]{${ROOM_CODE_LENGTH}}$`)

export function parseRoomPaste(text: string, origin: string) {
  const value = text.trim()
  // Only accept the exact format produced by useCopyRoomLink.
  const prefix = `${origin}/room/`
  const fromLink = value.startsWith(prefix)
  const code = fromLink ? value.slice(prefix.length) : value
  if (!roomCode.test(code)) return null
  // Invite URLs identify a case-sensitive room; only manual codes are normalized.
  return { code: fromLink ? code : code.toUpperCase(), fromLink }
}
