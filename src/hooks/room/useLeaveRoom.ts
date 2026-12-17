import { useMatch, useNavigate } from "react-router"

export const useLeaveRoom = () => {
  const navigate = useNavigate()
  const inLobby = useMatch("/room/:roomId") !== null

  return () => {
    // TODO: notify PartyServer other players you left
    navigate("/", { replace: inLobby })
  }
}
