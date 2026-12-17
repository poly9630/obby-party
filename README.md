# Obby Party

A browser obstacle course with blocky avatars, ten stages, and shared multiplayer rooms. It runs on desktop and phones from one Node process.

## Setup

Node.js 20 or newer.

```bash
npm install
```

## Play in development

```bash
npm run dev
```

Vite serves the game at `http://localhost:5173` and proxies WebSocket traffic to the room server on port 3000.

## Production

```bash
npm run build
npm start
```

`npm start` serves the built client and the WebSocket endpoint on the same port. Set `PORT` if 3000 is taken:

```bash
PORT=8080 npm start
```

## Deploying

Install dependencies, run `npm run build`, then start the server with a process manager. Rooms live in memory inside that process, so run a single instance (or pin players to one instance with sticky sessions). The public room code is `LOBBY`. Private rooms use a 4-character code. An invite link looks like `https://your-host/?room=CODE`.

If the WebSocket connection cannot be opened, the game keeps going as a solo run. A missing room code stays on the lobby instead of dropping into solo play.

## Controls

- Desktop: WASD or arrow keys move relative to the camera. Space jumps. Drag or right-drag orbits the camera. The scroll wheel zooms. Shift toggles shift lock. R respawns at the current checkpoint. M mutes. Enter opens chat.
- Phone: the joystick sits at the bottom left and Jump at the bottom right. Drag anywhere else to orbit the camera.

Pick a name and avatar colors before joining. Quick join enters the public room. Create room makes a private code, and Join code uses one you already have. The room pill copies an invite link.

## Checks

```bash
npm test
npm run typecheck
```

Tests cover checkpoint order, character physics, the course layout, room membership, and a live WebSocket server.
