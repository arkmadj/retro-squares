import { useEffect, useState } from 'react'
import type { ReadyState, RoomStatus } from '#/hooks/useGameRoom'
import { useTabTitle } from '#/hooks/useTabTitle'
import type { Score } from '#/server/messages'

type Winner = 'self' | 'opponent' | null

type PongTabTitle = { title?: string; alert?: boolean }

// The first retries come 0.5 s and 1 s after a drop, so a reconnect still going
// after this long has missed them and is worth showing
const RECONNECT_GRACE = 3000

// Whether the room has been reconnecting for longer than the grace period
const useLongReconnect = (status: RoomStatus) => {
  const [long, setLong] = useState(false)
  useEffect(() => {
    if (status !== 'reconnecting') return
    const timer = setTimeout(() => setLong(true), RECONNECT_GRACE)
    return () => {
      clearTimeout(timer)
      setLong(false)
    }
  }, [status])
  // Checked with the status, so a reconnect that has just ended never shows
  return long && status === 'reconnecting'
}

// What the tab says in each room state, and whether the player is needed.
// No title means the router's own title, so play and brief reconnects stay quiet.
const pongTabTitle = (
  status: RoomStatus,
  ready: ReadyState,
  score: Score,
  winner: Winner,
  longReconnect: boolean,
): PongTabTitle => {
  switch (status) {
    case 'waiting':
      return { title: 'Waiting for a player · Pong' }
    case 'full':
      return { title: 'Room is full · Pong' }
    case 'reconnecting':
      return longReconnect ? { title: 'Reconnecting… · Pong', alert: true } : {}
    case 'closed':
      return { title: 'Connection lost · Pong', alert: true }
    case 'paired':
      break
    default:
      return {}
  }
  // Checked first: the opponent is waiting on this player, even after a game
  if (!ready.self && ready.opponent) {
    return { title: 'Opponent is ready · Pong', alert: true }
  }
  if (winner) {
    const result = winner === 'self' ? 'You win' : 'You lose'
    return {
      title: `${result} ${score.self}–${score.opponent} · Pong`,
      alert: true,
    }
  }
  if (score.self + score.opponent === 0) {
    return { title: 'Opponent joined · Pong', alert: true }
  }
  return {}
}

// Players switch tabs to send the link and between rounds, so the tab says when they're needed
export const usePongTabTitle = (
  status: RoomStatus,
  ready: ReadyState,
  score: Score,
  winner: Winner,
) => {
  const longReconnect = useLongReconnect(status)
  const { title, alert } = pongTabTitle(
    status,
    ready,
    score,
    winner,
    longReconnect,
  )
  useTabTitle(title, { alert })
}
