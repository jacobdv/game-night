# Game Night

Room games for the TV. The host opens a game on the TV, and everyone else scans the QR code (or types the 4-letter code) on their phone. Nobody needs an account or an app.

- `scattergories/`: the TV shows the categories, letter and timer. Each phone gets an answer sheet that locks when time runs out. When time runs out, each phone sends its sheet to the TV, and the host reveals the answers one category at a time. Matching answers, wrong letters and blanks are caught automatically, the host can overrule any call, and scores carry across rounds.
- `brackets/`: the TV shows the live bracket. Phones vote on each matchup. Also includes bring-your-own picks and an Advisor tiebreak.
- `four-winds/`: a cooperative word game where every device is a player. Each person writes one-word clues linking pairs of words on their own 2×2 board of tiles, then the group rebuilds each board together, live, dragging and turning tiles on their own screens. The host's device holds the game, so the host keeps the page open; it can be a laptop or phone instead of a TV.

## How the connection works

`shared/net.js` has the TV and every phone connect out to two free public MQTT relays (HiveMQ and EMQX) over secure WebSockets. Messages go to both relays and duplicates are filtered out, so a game keeps going if one relay is down. Nothing has to connect device to device, so this works on any network: strict home routers, guest Wi-Fi, cellular.

- The TV page holds the game and re-sends it every few seconds, so late or flaky phones catch up on their own.
- Refreshing the TV resumes the same room and code. Closing the room ends the game for everyone.
- Phones that sleep or refresh rejoin on their own and keep their answers or votes.
- The relays are public. Anyone who guessed a room's code could read that game's messages. That's fine for party games, but don't put anything private in them.

The MQTT and QR libraries are bundled in `shared/vendor/`.

## Adding a bracket to the library

Add an entry to `brackets/library.json`:

```json
{"id": "pixar", "order": 12, "title": "Pixar Movies", "blurb": "Toy Story to now.", "items": [{"n": "Up", "d": "2009"}, ...]}
```

Use 3 to 32 items. `d` (a short detail line) is optional. Items are seeded in the order listed.

## Deploying

GitHub Pages serves the `main` branch root. Pushing to `main` deploys.
