# Wizard Duel

Two chibi wizards, a floating stone arena, nine spells. Plays in a phone browser (portrait) or on a
desktop with the keyboard. Single player against bots, practice mode, and peer-to-peer multiplayer.

## Put it online with GitHub Pages

1. Create a new **public** repository on GitHub (Pages needs public on the free plan).
2. On the repository page choose **Add file → Upload files**, then drag in everything from this folder
   (`index.html`, `README.md` and the `assets`, `css`, `js` and `vendor` folders). Commit.
3. **Settings → Pages → Build and deployment:** Source *Deploy from a branch*, branch `main`, folder `/ (root)`. Save.
4. After a minute or two the game is at `https://YOUR-NAME.github.io/YOUR-REPO/`.

To update it later, upload the changed files again. If a phone keeps showing the old version, reload the page.

## Playing

| | Keyboard | Phone |
|---|---|---|
| Move (and aim: spells go where you face) | WASD or arrows | thumbstick (appears where your thumb lands) |
| Fire / Ice / Lightning orb | J / K / L (or 1 / 2 / 3) | the three orb buttons |
| Cast | Space or Enter | the big button |
| Menu | Esc | the ☰ button |

Hold up to three orbs. A new one replaces the oldest, and orbs stay after casting.
Fire orbs shoot small bolts, ice orbs heal, lightning orbs make you faster.
Hearts drop now and then. There is no mana: each spell has its own cooldown.

| Orbs | Spell | Cooldown |
|---|---|---|
| Fire Fire Fire | Fireball | 10 s |
| Fire Fire Ice | Meteor | 10 s |
| Fire Fire Lightning | Energy Beam | 10 s, starting when the beam ends |
| Ice Ice Ice | Ice Armor | 20 s, starting when the armor fades |
| Ice Ice Fire | Steam Blast | 10 s |
| Ice Ice Lightning | Blizzard | 10 s (the storm itself lasts 10 s) |
| Lightning ×3 | Zip Zap | 3 s |
| Lightning Lightning Fire | Thunderclap | 10 s |
| Lightning Lightning Ice | Electric Icicles | 5 s |
| Fire Ice Lightning | Deafening Blast (rival cannot cast for 3 s) | 10 s |

Practice mode has a target dummy that heals itself, with cooldowns switched off until you turn them on.

## Multiplayer

One player chooses **Multiplayer → Host a duel** and sends the five-character code (or the invite link).
The other chooses **Join with a code**. Keep both screens open while connecting.

The two devices talk to each other directly. PeerJS's free public service introduces them, and its
free relay is tried when a direct connection is not possible. Both are run by other people, so they
can be slow or unavailable at times. If two particular networks will not connect, try another network,
or put your own relay (TURN) server in `js/config.js` (`ICE_SERVERS`).

The host's device runs the match, so the host has no input delay and the guest has a little.
Only play with people you trust: a modified copy of the game could cheat.

## Changing the balance

All damage, healing, speeds and cooldowns are in `js/config.js`. In multiplayer the host's numbers apply.

## Running it on your own computer

    python3 -m http.server

then open <http://localhost:8000>. Opening `index.html` straight from disk does not work.

## Credits

Networking: [PeerJS](https://peerjs.com) (MIT licence, see `vendor/peerjs-LICENSE.txt`).
All art is rendered from 3D models built by script; all sound is generated in the browser.
