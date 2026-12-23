import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { playBounce, playWall } from '#/components/SoundToggle'
import type { BallState } from '#/server/messages'

// Position from the centre of the game screen, as fractions of its width and height
export type BallPosition = { x: number; y: number }

// `predicted` marks a hit on the opponent's bat that they have not confirmed yet
export type LocalBallState = BallState & { predicted?: boolean }

type Bounds = { left: number; right: number; top: number; bottom: number }

// Ball radius as fractions of the game screen, and its height-to-width ratio
type Geometry = { rx: number; ry: number; aspect: number }

type UseBallMovementOptions = {
  ballRef: RefObject<HTMLElement | null>
  topBatRef: RefObject<HTMLElement | null>
  bottomBatRef: RefObject<HTMLElement | null>
  // Current trajectory, shared with the opponent's updates
  ballState: RefObject<LocalBallState | null>
  active: boolean
  // The server's serve for this round, in this player's view
  serve: BallState | null
  // Current time on the shared clock, in milliseconds
  now: () => number
  // Fraction of the game screen height moved per second
  speed?: number
  // Called when this player hits the ball
  onEvent?: (ball: BallState) => void
  // Called once when the ball gets past this player's bat, ending the round
  onMiss?: () => void
}

const MAX_BOUNCE_ANGLE = Math.PI / 3
// Seconds for a correction to shrink by about two thirds
const SMOOTHING = 0.08
// Corrections larger than this jump straight to the new position
const SNAP_DISTANCE = 0.2
// A ball first seen after it started is shown from its start at this many
// times normal speed until it catches up, if it is no later than MAX_CATCH_UP
// milliseconds. Catching up then finishes before the ball reaches a bat.
const CATCH_UP_RATE = 3
const MAX_CATCH_UP = 500
// Background tabs run timers about once a second at best, so a hidden tab
// gains nothing by waiting less. It checks at least this often because the
// opponent's hits arrive through receiveBall, which replaces the trajectory
// without calling this hook.
const HIDDEN_CHECK = 1000

export const setBallPosition = (ball: HTMLElement, { x, y }: BallPosition) => {
  const container = ball.parentElement
  if (!container) return
  ball.style.transform = `translate(${x * container.clientWidth}px, ${y * container.clientHeight}px)`
}

export { mirrorBall } from '#/server/updates'

// Accepts the opponent's trajectory if it is newer than ours
export const receiveBall = (
  ballState: RefObject<LocalBallState | null>,
  ball: BallState,
) => {
  const current = ballState.current
  if (
    !current ||
    ball.seq > current.seq ||
    (ball.seq === current.seq && current.predicted)
  ) {
    ballState.current = ball
  }
}

// Bounces a coordinate back and forth between -limit and limit
const fold = (value: number, limit: number) => {
  if (limit <= 0) return 0
  const period = 4 * limit
  const u = (((value + limit) % period) + period) % period
  return u < 2 * limit ? u - limit : 3 * limit - u
}

// Seconds the ball has been moving along this trajectory at `time`
const elapsedAt = (ball: BallState, time: number) =>
  Math.max(0, time - ball.t) / 1000

// Ball x at `time` as if there were no side walls
const unfoldedX = (
  ball: BallState,
  time: number,
  speed: number,
  { aspect }: Geometry,
) => ball.x + ball.dx * speed * elapsedAt(ball, time) * aspect

// Ball position at `time`, including bounces off the side walls
const positionAt = (
  ball: BallState,
  time: number,
  speed: number,
  geometry: Geometry,
): BallPosition => ({
  x: fold(unfoldedX(ball, time, speed, geometry), 0.5 - geometry.rx),
  y: ball.y + ball.dy * speed * elapsedAt(ball, time),
})

// Changes each time the ball bounces off a side wall
const wallBounces = (
  ball: BallState,
  time: number,
  speed: number,
  geometry: Geometry,
) => {
  const limit = 0.5 - geometry.rx
  return Math.floor(
    (unfoldedX(ball, time, speed, geometry) + limit) / (2 * limit),
  )
}

// Bounds from the centre of the game screen, as fractions of its width and height
const getBounds = (element: HTMLElement, container: DOMRect): Bounds => {
  const rect = element.getBoundingClientRect()
  return {
    left: (rect.left - container.left) / container.width - 0.5,
    right: (rect.right - container.left) / container.width - 0.5,
    top: (rect.top - container.top) / container.height - 0.5,
    bottom: (rect.bottom - container.top) / container.height - 0.5,
  }
}

// Hitting further from the bat's centre sends the ball off at a steeper angle
const bounceAngle = (x: number, bat: Bounds) => {
  const centre = (bat.left + bat.right) / 2
  const halfWidth = (bat.right - bat.left) / 2
  const hit = Math.min(1, Math.max(-1, (x - centre) / halfWidth))
  return hit * MAX_BOUNCE_ANGLE
}

// Both players run the ball from the shared trajectory. Each player decides
// hits and misses on their own (bottom) bat; hits on the opponent's bat are
// predicted until the opponent confirms or corrects them.
export const useBallMovement = ({
  ballRef,
  topBatRef,
  bottomBatRef,
  ballState,
  active,
  serve,
  now,
  speed = 0.6,
  onEvent,
  onMiss,
}: UseBallMovementOptions) => {
  const onEventRef = useRef(onEvent)
  const onMissRef = useRef(onMiss)

  useEffect(() => {
    onEventRef.current = onEvent
  }, [onEvent])

  useEffect(() => {
    onMissRef.current = onMiss
  }, [onMiss])

  useEffect(() => {
    const ball = ballRef.current
    if (!ball) return

    setBallPosition(ball, { x: 0, y: 0 })
    if (!active) return

    const emit = (next: BallState) => {
      ballState.current = next
      onEventRef.current?.(next)
    }

    // An opponent's hit that arrived before the start replaces the serve
    if (serve) receiveBall(ballState, serve)

    let frame = requestAnimationFrame(tick)
    let lastState: LocalBallState | null = null
    let lastTime: number | null = null
    let previous: BallPosition = { x: 0, y: 0 }
    let displayed: BallPosition = { x: 0, y: 0 }
    let error: BallPosition = { x: 0, y: 0 }
    // Shared clock time being shown while catching up with a late ball
    let shownAt: number | null = null
    let missed = false
    let walls = 0

    function tick(time: number) {
      frame = requestAnimationFrame(tick)
      const container = ball?.parentElement
      if (!ball || !container) return

      const delta = lastTime === null ? 0 : (time - lastTime) / 1000
      lastTime = time

      let state = ballState.current
      if (!state) return

      const screen = container.getBoundingClientRect()
      const geometry: Geometry = {
        rx: ball.offsetWidth / 2 / screen.width,
        ry: ball.offsetHeight / 2 / screen.height,
        aspect: screen.height / screen.width,
      }
      const { rx, ry } = geometry
      const t = now()

      // Sweep from where the ball was last frame, or from the start of a new trajectory
      const from = state === lastState ? previous : { x: state.x, y: state.y }
      let position = positionAt(state, t, speed, geometry)

      const topBat = topBatRef.current && getBounds(topBatRef.current, screen)
      const bottomBat =
        bottomBatRef.current && getBounds(bottomBatRef.current, screen)
      const overlapsX = (bat: Bounds) =>
        position.x + rx >= bat.left && position.x - rx <= bat.right

      if (
        bottomBat &&
        // A ball judged a miss in the background stays a miss. The first frame
        // after coming back sweeps from where the ball was before the tab was
        // hidden, and would otherwise count the same ball as a hit too.
        !missed &&
        state.dy > 0 &&
        from.y + ry <= bottomBat.bottom &&
        position.y + ry >= bottomBat.top &&
        overlapsX(bottomBat)
      ) {
        const angle = bounceAngle(position.x, bottomBat)
        emit({
          seq: state.seq + 1,
          x: position.x,
          y: bottomBat.top - ry,
          dx: Math.sin(angle),
          dy: -Math.cos(angle),
          t,
        })
      } else if (state.dy > 0 && position.y > 0.5 + ry) {
        if (!missed) {
          missed = true
          onMissRef.current?.()
        }
      } else if (
        topBat &&
        state.dy < 0 &&
        from.y - ry >= topBat.top &&
        position.y - ry <= topBat.bottom &&
        overlapsX(topBat)
      ) {
        const angle = bounceAngle(position.x, topBat)
        ballState.current = {
          seq: state.seq + 1,
          x: position.x,
          y: topBat.bottom + ry,
          dx: Math.sin(angle),
          dy: Math.cos(angle),
          t,
          predicted: true,
        }
      } else if (state.dy < 0 && position.y < -0.5 - ry) {
        // Wait off screen for the opponent to serve
        position = { x: position.x, y: -0.5 - ry }
      }

      if (ballState.current && ballState.current !== state) {
        state = ballState.current
        position = positionAt(state, t, speed, geometry)
      }

      if (state !== lastState) {
        // Every hit raises seq, and an opponent confirming a predicted hit keeps it
        if (lastState !== null && state.seq > lastState.seq) playBounce()
        walls = wallBounces(state, t, speed, geometry)
        const offset = {
          x: displayed.x - position.x,
          y: displayed.y - position.y,
        }
        const snap =
          lastState === null ||
          state.t > t ||
          Math.hypot(offset.x, offset.y) > SNAP_DISTANCE
        error = snap ? { x: 0, y: 0 } : offset
        const late = t - state.t
        shownAt =
          lastState === null && late > 0 && late <= MAX_CATCH_UP
            ? state.t
            : null
        lastState = state
      }

      const bounces = wallBounces(state, t, speed, geometry)
      if (bounces !== walls) {
        walls = bounces
        // A ball past a bat keeps moving off screen, where it shouldn't be heard
        if (Math.abs(position.y) <= 0.5) playWall()
      }

      // Hits and misses still use the real position, so both players agree
      let shown = position
      if (shownAt !== null) {
        shownAt = Math.min(t, shownAt + delta * 1000 * CATCH_UP_RATE)
        shown = positionAt(state, shownAt, speed, geometry)
        if (shownAt >= t) shownAt = null
      }

      const decay = Math.exp(-delta / SMOOTHING)
      error = { x: error.x * decay, y: error.y * decay }
      displayed = { x: shown.x + error.x, y: shown.y + error.y }
      previous = position
      setBallPosition(ball, displayed)
    }

    // A background tab gets no animation frames, and only this player can
    // judge their own bat, so the ball would wait there for both players.
    // Running tick from a timer wouldn't fix it: at about once a second it
    // would sweep past the bat and judge the ball from the wrong place. The
    // trajectory says exactly when the ball gets there, so work that out and
    // judge it then.
    let timer: ReturnType<typeof setTimeout> | undefined
    // One timer at a time, never more than HIDDEN_CHECK ahead, so a new
    // trajectory from the opponent is picked up while the ball is far away
    const plan = (delay: number) => {
      clearTimeout(timer)
      timer = setTimeout(
        judgeHidden,
        Math.min(HIDDEN_CHECK, Math.max(0, delay)),
      )
    }

    function judgeHidden() {
      // The frames judge while the tab is visible, and a missed ball is done
      if (!document.hidden || missed) return
      const state = ballState.current
      const container = ball?.parentElement
      const bat = bottomBatRef.current
      // Nothing to judge yet: no ball, or it's heading for the opponent
      if (!state || !container || !bat || state.dy <= 0) {
        plan(HIDDEN_CHECK)
        return
      }
      // Measured the same way as in tick, so both paths judge the same ball
      const screen = container.getBoundingClientRect()
      const geometry: Geometry = {
        rx: ball.offsetWidth / 2 / screen.width,
        ry: ball.offsetHeight / 2 / screen.height,
        aspect: screen.height / screen.width,
      }
      const bounds = getBounds(bat, screen)
      // The ball's height changes at a constant rate (the walls only turn it
      // sideways), so the time it reaches a height follows from the trajectory
      const timeAt = (y: number) =>
        state.t + ((y - state.y) / (state.dy * speed)) * 1000
      const t = now()
      const reach = timeAt(bounds.top - geometry.ry)
      // Not there yet: wake when it should be
      if (t < reach) {
        plan(reach - t)
        return
      }
      // Judged where the ball was when it got there, not when the timer woke.
      // The hit is sent with that time, so the opponent's game works out the
      // same ball instead of one that starts somewhere it never was and jumps.
      const position = positionAt(state, reach, speed, geometry)
      // The same hit rule as tick. Keys don't reach a hidden tab, so the bat is
      // where it was left, and it still returns a ball that reaches it. A
      // trajectory that started past the bat can't be hit.
      if (
        reach >= state.t &&
        position.x + geometry.rx >= bounds.left &&
        position.x - geometry.rx <= bounds.right
      ) {
        const angle = bounceAngle(position.x, bounds)
        emit({
          seq: state.seq + 1,
          x: position.x,
          y: bounds.top - geometry.ry,
          dx: Math.sin(angle),
          dy: -Math.cos(angle),
          t: reach,
        })
        // The hit raises seq, so neither path judges this ball again
        plan(HIDDEN_CHECK)
        return
      }
      // A miss is sent once the ball is past the edge, as tick does
      const gone = timeAt(0.5 + geometry.ry)
      if (t < gone) {
        plan(gone - t)
        return
      }
      // Shared with tick, so the ball is judged once whichever path gets there
      missed = true
      onMissRef.current?.()
    }

    // Hiding starts the timer straight away, in case the ball is already due.
    // Coming back hands judging back to the frames, which skip a judged ball.
    const onVisibility = () => {
      if (document.hidden) plan(0)
      else clearTimeout(timer)
    }
    document.addEventListener('visibilitychange', onVisibility)
    // A round can start while the tab is already in the background
    if (document.hidden) plan(0)

    return () => {
      cancelAnimationFrame(frame)
      // A timer left running would judge a ball from a round that has ended
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      ballState.current = null
    }
  }, [active, serve, ballRef, topBatRef, bottomBatRef, ballState, now, speed])
}
