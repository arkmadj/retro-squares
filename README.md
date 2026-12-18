# Retro Squares

Retro Squares is a collection of real-time, two-player retro games with a retro CRT look, chiptune music and sound effects. It's built with TanStack Start and runs on Cloudflare Workers.

**Live demo:** https://retro-squares.ahmadjinadu.com

<p align="center">
  <img src="docs/pong.gif" alt="Two players rallying in Pong, with a countdown before each serve and the score updating" width="284" />
</p>

## Games

- **Pong** — playable now. A bat-and-ball game where the first player to 5 points wins.
- **Coming soon:** Light Cycles, Snake Duel and Breakout Battle.

## How To Play Pong

1. Open the home page and press **Play**, or go to `/pong`.
2. Press **Create room** and share the link or the room code with a second player. **Copy room link** copies the link, and the button next to the code copies just the code. They can open the link, or press **Join room** and enter the code or paste the link. Codes aren't case-sensitive, and spaces, hyphens and `%20` or `+` from a copied link are ignored.
3. Move your bat with `←` / `→` or `A` / `D`. On touch devices, hold the on-screen `←` / `→` buttons. They only work while the game is in play.
4. Press **Ready** before each round. Once both players are ready, the round starts with a 3-second countdown and a serve from the centre. The serve always goes to the player who created the room: it bounces off their left wall and reaches the centre of their side, where their bat starts.
5. When a player misses the ball, the other player scores a point. The first to 5 points wins, and both players press **Rematch** to start a new game.
6. If your connection drops, the game tries to reconnect you to the same room. The score goes back to 0–0 when either player disconnects.
7. Press **Leave room** at any time to go back to the menu. During a game you have to press it twice, because leaving ends the game for your opponent.

## Settings

The toggles in the top corners of every page control how the game looks and sounds. On phones, they move into the game menu on the Pong screen.

- **Theme** — Dark, Light or Green. On your first visit the theme matches your system's light or dark setting.
- **CRT effect** — Turns the CRT screen effect on or off. It's on by default.
- **Sound** — Turns on the music on the home and Pong pages, and the sound effects for menu clicks, typing, bat movement, bounces, the serve countdown, points and the end of the game. Sound is off by default. On iPhones, it plays even when the ring/silent switch is set to silent.

Your choices are saved in the browser, and the theme and CRT setting are applied before the page first appears, so the page doesn't flash the wrong look.

## How It Works

- **Game rooms.** Each room is a Cloudflare Durable Object (`GameRoom`). Players join over a WebSocket at `/ws/{room}`.
- **Fair placement.** When both players have joined, the lobby picks the Cloudflare region whose distance to the further player is smallest. Both players then move to a room in that region at `/ws/{room}/{region}`, so neither has a latency advantage.
- **Server-run rounds.** The room tracks who is ready, creates each serve and keeps the score. Each player's browser reports hits and misses on its own bat.
- **Peer-to-peer updates.** Players use the room to exchange WebRTC signalling, then send bat and ball updates to each other over data channels. Bat updates are unordered and are not retransmitted; ball updates are unordered but reliable. When a direct connection isn't available, updates go through the room's WebSocket instead.
- **Clock sync.** Clients ping the room to estimate the server clock and round-trip time. The room uses these estimates to schedule each serve so both players see it start at the same moment.
- **NAT traversal.** The worker serves ICE servers to the browser at `/api/ice-servers`. It uses STUN by default and adds Cloudflare TURN when TURN credentials are set.

## Project Structure

```
src/
  routes/          Root layout and not-found page (__root.tsx), home page (index.tsx) and the Pong game (pong.tsx)
  components/      Game menu, theme/CRT/sound toggles, sound effects and music, shared buttons
  hooks/           Room connection, WebRTC peer link, clock sync, bat and ball movement
  server/          GameRoom Durable Object, message types and update parsing
  server.ts        Worker entry: ICE servers, WebSocket routing, app handler
public/            Static files, such as the favicon
wrangler.jsonc     Worker and Durable Object configuration
```

## Getting Started

```bash
npm install
npm run dev
```

The app runs at http://localhost:3000.

### TURN (optional)

Players behind strict NATs may need TURN to connect directly. Create a TURN key in the Cloudflare dashboard (**Realtime > TURN**) and add it to `.dev.vars` for local development:

```
TURN_KEY_ID=...
TURN_KEY_API_TOKEN=...
```

Without these, only STUN is used, and players who can't connect directly play through the room's WebSocket.

## Scripts

| Command                   | Description                                    |
| ------------------------- | ---------------------------------------------- |
| `npm run dev`             | Start the dev server on port 3000              |
| `npm run build`           | Build for production                           |
| `npm run preview`         | Preview the production build                   |
| `npm run generate-routes` | Regenerate the route tree (`routeTree.gen.ts`) |
| `npm run deploy`          | Build and deploy to Cloudflare Workers         |
| `npm run lint`            | Run ESLint                                     |
| `npm run format`          | Format with Prettier and fix lint issues       |
| `npm run check`           | Check formatting                               |
| `npm run cf-typegen`      | Regenerate Worker types from `wrangler.jsonc`  |

## Deploying

1. Log in to Cloudflare with `npx wrangler login`.
2. Optionally, set the TURN secrets:
   ```bash
   npx wrangler secret put TURN_KEY_ID
   npx wrangler secret put TURN_KEY_API_TOKEN
   ```
3. Run `npm run deploy`.

## Tech Stack

- [TanStack Start](https://tanstack.com/start) and [TanStack Router](https://tanstack.com/router) with file-based routing
- React 19
- [Tailwind CSS](https://tailwindcss.com/) v4
- Cloudflare Workers and Durable Objects, through the Cloudflare Vite plugin
- WebRTC data channels for peer-to-peer game updates
- Web Audio API for music and sound effects, generated in the browser with no audio files
