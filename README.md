# Jiugong Sudoku

A polished, dependency-free Sudoku web game with four difficulty tiers, limited hints, and persistent win records. Every puzzle is generated on the fly and guaranteed to have exactly one solution.

**Play now:** https://ianivan743-rgb.github.io/jiugong-sudoku/

## Features

- **Four difficulty tiers** — Easy, Medium, Hard, and Hell, each with its own win count and best time.
- **Press-to-start flow** — picking a difficulty prepares the puzzle behind a start screen in the board area; the game and the clock only begin when you press **Start Game**.
- **Unique-solution generator** — puzzles are created at runtime by a randomized backtracking solver, then reduced while a solution-counting solver verifies uniqueness.
- **5 hints per game** — a hint fills the selected cell (or a random unsolved cell) with the correct digit. Remaining hints are shown as glowing dots.
- **Win records** — wins and best times per difficulty are stored in the browser, with a total-win counter and a "new record" celebration.
- **Notes mode** — pencil marks rendered as a 3×3 mini-grid inside each cell; placing a digit automatically clears matching notes from peer cells.
- **Undo, erase, pause** — full move history, one-tap erase, and a pause overlay that hides the board and stops the clock.
- **Live feedback** — row/column/box highlighting, same-digit highlighting, instant error marking, mistake counter, progress tracker, and per-digit remaining counts on the number pad.
- **Sound effects** — subtle WebAudio cues for placement, errors, hints, and victory, with a one-click mute toggle (persisted).
- **Victory celebration** — confetti burst and a results modal showing difficulty, time, hints used, mistakes, and an option to jump to the next difficulty.
- **Resume anywhere** — the current game (board, notes, hints, timer) is saved to localStorage and restored on reload.
- **Responsive design** — dedicated phone portrait layout (board, number pad, and action row all above the fold), a landscape two-column layout, and a full desktop layout.
- **Keyboard-friendly** — full keyboard control on desktop, touch-optimized targets (≥44 px) on mobile.

## Difficulty Tiers

| Tier   | Given clues | Character                        |
| ------ | ----------- | -------------------------------- |
| Easy   | 41          | Relaxed, mostly direct placements |
| Medium | 33          | Requires basic scanning           |
| Hard   | 28          | Candidates and pairs matter       |
| Hell   | 24          | Minimal clues, deep logic chains  |

The generator retries removal passes (up to 12 attempts) to reach the target clue count while preserving a unique solution.

## Controls

### Mouse / Touch

- Pick a difficulty tab, then press **Start Game** in the board area to begin and start the clock.
- Tap a cell to select it, then tap a number-pad key to place a digit.
- Tap the same digit again to clear the cell.
- Action row: **Hint**, **Notes**, **Undo**, **Erase**.
- Difficulty tabs start a new game (with a confirmation if a game is in progress).

### Keyboard

| Key                  | Action                          |
| -------------------- | ------------------------------- |
| `Enter` / `Space`    | Start game from the start screen |
| `1`–`9`              | Place digit in the selected cell |
| `Arrow keys`         | Move selection (wraps around)    |
| `Backspace` / `Delete` / `0` | Erase cell / notes       |
| `N`                  | Toggle notes mode                |
| `H`                  | Use a hint                       |
| `P`                  | Pause / resume                   |
| `Ctrl+Z` / `Cmd+Z`   | Undo                             |

## How It Works

- `core.js` — pure puzzle logic. A bitmask-based solver with the MRV (minimum remaining values) heuristic fills a complete grid, then cells are removed in random order; each removal is kept only if the puzzle still has exactly one solution.
- `game.js` — UI state machine: rendering, input handling, hints, notes, undo history, timer, sound engine, confetti, records, and save/resume.
- `style.css` — the full visual system: layered aurora background, grain overlay, palette, animations, custom scrollbars, and responsive breakpoints.
- `index.html` — markup shell; no frameworks, no build step, no external assets.

State is persisted under three localStorage keys: `sudoku.save.v1` (current game), `sudoku.records.v1` (wins and best times), and `sudoku.sound.v1` (mute preference).

## Run Locally

No installation or build is required.

```bash
# Option 1: open directly
open index.html

# Option 2: serve over HTTP
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Project Structure

```
├── index.html   # Page shell
├── style.css    # Visual system and responsive layouts
├── core.js      # Unique-sudoku generator and solver (Node-compatible)
├── game.js      # Game UI, state, and interactions
└── dist/        # Static hosting output (gitignored)
```

`core.js` also exports via CommonJS, so the generator can be tested headlessly:

```bash
node -e "const C = require('./core.js'); const g = C.generate(24); console.log(g.clues, C.countSolutions(g.puzzle, 2));"
```

## Browser Support

Modern evergreen browsers (Chrome, Edge, Firefox, Safari), desktop and mobile. The layout adapts at 860 px and 480 px breakpoints, with a dedicated landscape-phone mode. Audio and animations degrade gracefully when unavailable.

## Deployment

The `main` branch is published automatically via GitHub Pages. The same static files are also deployed as a Qoder Site; `dist/` holds the hosting output and is excluded from version control.