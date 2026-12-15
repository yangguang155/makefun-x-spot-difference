# Build notes — Lantern Row (x-spot-difference)

- Original game written for the make.fun "best spot the difference game"
  bounty (best-spot-the-difference-game-20261215-0400). No previous entries
  were read; vendor/makefun-game.ts was imported as-is, not read or edited.
- Theme: three cosy night pictures — Lantern Row night market (8 diffs),
  Harbour at Dusk (9), Observatory Hill (10). All art is procedural canvas
  shapes from one pure scene block in game/index.html; main.ts extracts that
  block to validate, simulate play and rasterize the 4 screenshots, so
  screenshots always match the game.
- Deterministic per-index hash for stars/windows/cobbles so the changed
  picture differs only in the planted differences (multiset shape-diff check:
  53 / 40 / 101 shapes).
- buildDossier(out, caps) returns the dossier bytes; main.ts writes them to
  <out>/dossier.json and copies beside main.ts when writable.
- Verified: node main.ts with MAKEFUN_OUTPUT_DIR=/tmp/spot-out exits 0, all
  checks pass, dossier.json written, 4 screenshots 42–48 KiB each, viewed
  and iterated (ring centres, HUD spacing, badge size). Game JS passes
  node --check; no external URLs in game/.
