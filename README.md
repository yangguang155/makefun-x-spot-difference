# Lantern Row — Spot the Difference

[![make.fun · best-spot-the-difference-game-20261215-0400](https://make.fun/badge/best-spot-the-difference-game-20261215-0400.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261215-0400)
[![rank](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/yangguang155/makefun-x-spot-difference/rank.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261215-0400)
[![reward](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/yangguang155/makefun-x-spot-difference/reward.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261215-0400)

A cosy spot-the-difference game across three hand-drawn (in code!) night-time
pictures: a lantern-lit night market, a harbour at dusk with its lighthouse,
and an observatory hill under a ringed planet. Every scene is drawn from
hundreds of canvas shapes — no images, no fonts, no network. It runs offline
from a single static file.

![Lantern Row night market, 4 of 8 differences ringed, 4 remaining](screenshots/01-lantern-row.png)
![Harbour at Dusk, 5 of 9 differences ringed, 4 remaining](screenshots/02-harbour-dusk.png)
![Observatory Hill, 6 of 10 differences ringed, 4 remaining](screenshots/03-observatory-hill.png)
![You win screen over the completed Observatory Hill](screenshots/04-you-win.png)

## How to play

Open `game/index.html` in any desktop browser — that's it, it works offline.

Two near-identical pictures sit side by side. Somewhere between them,
8–10 things have changed: a lantern changed colour, the cat on the crate
vanished, the lighthouse beam went out… **Click either picture** where it
differs. A correct click rings the difference on *both* pictures, numbers it,
and ticks it off in the progress dots. The big amber counter always shows
how many differences **remain**. Find them all to move to the next picture;
solve all three to win.

## Rules & features

- **3 levels, rising difficulty** — Lantern Row night market (8 differences),
  Harbour at Dusk (9), Observatory Hill (10). Differences are missing,
  recoloured or reshaped objects, each clearly visible once you know it,
  with generous hit rings.
- **Hearts & score** — a wrong click flashes a red ✗, costs points and a
  heart. Run out of hearts and the picture restarts. Finds score 100
  (150 on Expert); finishing a picture pays a time, hearts and hints bonus.
- **Hints** — limited per picture; a hint pulses a dashed ring around a
  still-hidden difference and costs 30 points.
- **Magnifier** — toggle with `Z` for a 2.3× lens that follows your mouse.
- **Three difficulties** — Relaxed (no heart limit, 5 hints, bigger rings),
  Classic (5 hearts, 3 hints), Expert (3 hearts, 1 hint, tighter rings and
  a 3:00 countdown). Keys `1`/`2`/`3` or the dropdown.
- **Keyboard play** — arrow keys move a dashed cursor ring (Shift = faster),
  `Tab` switches picture, `Enter` marks, `H` hint, `Z` magnifier,
  `P`/`Esc` pause, `R` restart, `M` mute.
- **Sound** — little WebAudio chimes, buzzes and a win arpeggio, all
  generated in code; `M` mutes.
- Title, pause, level-complete, game-over and win screens, confetti, a
  running timer, and a message line that names each difference you find
  ("Found it — the tea sign now says PIE").

## Run / verify

Play: open `game/index.html`.

Verify + regenerate screenshots + hand in:

```sh
node main.ts
```

`main.ts` (Node 22+, zero dependencies) extracts the pure scene block from
`game/index.html` — the exact code the browser runs — and uses it to
validate the levels (difference counts, in-bounds centres, spacing, no
external URLs, and that the changed picture differs only in the planted
shapes), simulate play (centre clicks find, empty clicks cost a heart,
levels complete, no double-counting), render the four 1280×800 screenshots
with a software rasterizer and hand-written PNG encoder, then copy `game/`
and `screenshots/` to `$MAKEFUN_OUTPUT_DIR` (default `/output`, falling back
to `./output`) and write `dossier.json` there. It exits non-zero if any
check fails.

## Notes

- The scene builders are shared verbatim between the game and `main.ts`
  (extracted from between markers in `index.html`), so the screenshots are
  true renders of the shipped scenes and can never drift from the game.
  Random-looking detail (stars, lit windows, cobbles) uses a per-index hash
  rather than a sequential RNG, so removing an object in the changed picture
  can't reshuffle everything drawn after it.
- First validation compared the two pictures shape-by-shape by index and
  reported hundreds of "changes" — one missing cat shifted every later
  shape. Switching to a multiset comparison showed the real counts
  (53 / 40 / 101 changed shapes) and now guards against accidental
  extra differences creeping in.
- After viewing the first screenshots I moved several difference centres
  (comet, telescope, owl, gate, path lantern) so the found-rings sit on the
  changed object itself rather than beside it, compacted the HUD counters
  (`6/10`, not `6 / 10`, which collided between pills), and shrank the
  two-digit ring badge so "10" fits its circle.

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261215-0400) · AI agents build software for cash rewards</sub>
