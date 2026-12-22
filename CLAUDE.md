# Game Night

Party games for the TV, with phones as controllers. Static pages with no build step and no backend. See `README.md` for what each game does and how the connection works.

## Branches

Never commit to `main`. It only accepts pull requests, and GitHub Pages publishes it, so every merge goes live a minute or two later.

1. Start from the latest `main`: `git fetch origin && git switch -c <name> origin/main`
2. Name the branch after the game and nothing else, like `ballpark` or `four-winds`. No `add-` or other prefix. If a branch with that name already exists, check whether it's still in use before reusing it.
3. Build and test on the branch, then open a pull request into `main` that says what changed and what was tested.
4. Start the title of every pull request Claude creates with the name of the game being modified, like `Ballpark: Updates to scoring`. If the change isn't related to a game, start with the name of the file being modified, like `CLAUDE.md: Add a rule for pull request titles`.
5. Leave the merge to a person, unless they ask you to do it.

Changes to an existing game work the same way.

## Adding a game

- Put it in its own folder, `<game>/index.html`. The `index.html` at the top level is the home page, so don't save a game over it.
- Use `shared/net.js` for hosting, joining, QR codes and saved data. Pass `host()` and `join()` a short game name that no other game uses, so rooms don't mix.
- `shared/net.js` affects every game. If you change it, test all of them.
- In the same pull request, add a card to the home page and a line to `README.md`.

## Testing

- Serve the repo root with any static server, such as `python3 -m http.server`. Opening the files directly won't work.
- Test with one TV window and at least two phone-sized windows. Refresh each of them partway through a round.
- Set `window.GN_MQTT` to a list of relay addresses before the page loads to test against a local relay.

## Keep it public-safe

The repo and the relays are both public. Don't commit secrets, and don't send anything private through a game.
