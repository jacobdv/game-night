# Game Night

Room games for the TV. The host opens a game on the TV, and everyone else scans the QR code (or types the 4-letter code) on their phone. Nobody needs an account or an app.

- `scattergories/`: the TV shows the categories, letter and timer. Each phone gets an answer sheet that locks when time runs out. Answers stay private on each phone.
- `brackets/`: the TV shows the live bracket. Phones vote on each matchup. Also includes bring-your-own picks and an Advisor tiebreak.

## How the connection works

`shared/net.js` connects phones straight to the TV's browser over WebRTC using [PeerJS](https://peerjs.com). It relies on PeerJS's free public server only to introduce devices to each other. After that, game data goes directly between devices. Notes:

- Phones should be on the same Wi-Fi as the TV.
- The TV page holds the game. Refreshing it resumes the same room and code. Closing the room ends the game for everyone.
- Phones that sleep or refresh rejoin on their own and keep their answers or votes.

PeerJS and the QR library are bundled in `shared/vendor/`, so the site has no other runtime dependencies besides Google Fonts.

## Adding a bracket to the library

Add an entry to `brackets/library.json`:

```json
{"id": "pixar", "order": 12, "title": "Pixar Movies", "blurb": "Toy Story to now.", "items": [{"n": "Up", "d": "2009"}, ...]}
```

Use 3 to 32 items. `d` (a short detail line) is optional. Items are seeded in the order listed.

## Deploying

GitHub Pages serves the `main` branch root. Pushing to `main` deploys.
