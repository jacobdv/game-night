# Game Night

Room games for the TV. The host opens a game on the TV, and everyone else scans the QR code (or types the 4-letter code) on their phone. Nobody needs an account or an app.

- `scattergories/`: the TV shows the categories, letter and timer. Each phone gets an answer sheet that locks when time runs out. When time runs out, each phone sends its sheet to the TV, and the host reveals the answers one category at a time. Matching answers, wrong letters and blanks are caught automatically, the host can overrule any call, and scores carry across rounds.
- `ballpark/`: every answer is a number. Phones send in guesses, the TV lines them up low to high with odds, and everyone bets in secret on the closest one, over or under. Bets show on the TV once betting closes. If two guesses are equally close, both win. Two free bets a question, seven questions. The house adds guesses when there are fewer than five.
- `brackets/`: the TV shows the live bracket. Phones vote on each matchup. Also includes bring-your-own picks and an Advisor tiebreak.
- `four-winds/`: a cooperative word game where every device is a player. Each person writes one-word clues linking pairs of words on their own 2×2 board of tiles, then the group rebuilds each board together, live, dragging and turning tiles on their own screens. The host's device holds the game, so the host keeps the page open; it can be a laptop or phone instead of a TV.
- `flock-together/`: everyone answers the same question in secret, and every device is a player. The biggest group of matching answers scores a point each, and a tie for biggest scores nothing. A lone different answer takes the Odd Duck, and you can't win while you hold it.
- `of-course-i-can/`: one player, the Torchbearer, secretly answers a question about what they could do, physical or mental. Everyone else guesses what they said, and the closest guess scores a point (ties each score). The torch moves on every round, and first to 10 wins. Needs three or more phones.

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

## Adding Ballpark questions

Add a line to `ballpark/questions.json`:

```json
{"id": "g53", "t": "general", "q": "How tall is the Space Needle?", "a": 605, "u": "Feet", "lo": 350, "hi": 900, "n": "Optional fun fact."}
```

- `t` is `general`, `sports` or `weird`. `id` must be unique, since the TV uses it to avoid repeats.
- `a` is a whole number. `u` is the unit. Use `"y": 1` for years (no comma) or `"d": 1` for dollars instead of a unit.
- `lo` and `hi` are the range a person might believe. House guesses come from it, so don't center it on the answer.

## Adding Of Course I Can! questions

Add a line to `of-course-i-can/questions.json`:

```json
{"id": "b69", "t": "body", "q": "How many free throws could {you} make out of 25?", "u": "Free Throws", "m": 25}
```

- `t` is `body` (physical) or `mind` (mental). `id` must be unique, since the TV uses it to avoid repeats.
- Write `{you}` and `{your}` where the player goes. The Torchbearer sees "you", and everyone else sees their name and "their". Use verbs that work both ways, like "could" or "would".
- `u` is the unit, plural and in Title Case. `m` is optional: the highest answer allowed.

## Deploying

GitHub Pages serves the `main` branch root. Merging a pull request into `main` deploys. `main` doesn't accept direct pushes.
