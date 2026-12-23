'use strict';
const SudokuCore = (() => {
  const BOX = new Int8Array(81);
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < 9; c++)
      BOX[r * 9 + c] = ((r / 3) | 0) * 3 + ((c / 3) | 0);

  const ALL = 0x3fe; // bits 1..9

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function popcount(x) {
    let n = 0;
    while (x) { x &= x - 1; n++; }
    return n;
  }

  function buildMasks(board) {
    const rows = new Array(9).fill(0);
    const cols = new Array(9).fill(0);
    const boxes = new Array(9).fill(0);
    for (let i = 0; i < 81; i++) {
      const v = board[i];
      if (v) {
        const bit = 1 << v;
        const r = (i / 9) | 0, c = i % 9, b = BOX[i];
        rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
      }
    }
    return { rows, cols, boxes };
  }

  // Find empty cell with fewest candidates; returns {i, cand} or null when full,
  // or {i:-1} on contradiction.
  function pickCell(board, masks) {
    let best = -1, bestCand = 0, bestCount = 10;
    for (let i = 0; i < 81; i++) {
      if (board[i]) continue;
      const r = (i / 9) | 0, c = i % 9, b = BOX[i];
      const cand = ALL & ~(masks.rows[r] | masks.cols[c] | masks.boxes[b]);
      const n = popcount(cand);
      if (n === 0) return { i: -1, cand: 0 };
      if (n < bestCount) { best = i; bestCand = cand; bestCount = n; }
      if (n === 1) break;
    }
    return best === -1 ? null : { i: best, cand: bestCand };
  }

  function fillBoard(board) {
    const masks = buildMasks(board);
    const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    function rec() {
      const pick = pickCell(board, masks);
      if (!pick) return true;
      if (pick.i === -1) return false;
      const { i, cand } = pick;
      const r = (i / 9) | 0, c = i % 9, b = BOX[i];
      for (const v of digits) {
        const bit = 1 << v;
        if (!(cand & bit)) continue;
        board[i] = v;
        masks.rows[r] |= bit; masks.cols[c] |= bit; masks.boxes[b] |= bit;
        if (rec()) return true;
        board[i] = 0;
        masks.rows[r] ^= bit; masks.cols[c] ^= bit; masks.boxes[b] ^= bit;
      }
      return false;
    }
    rec();
    return board;
  }

  function countSolutions(board, limit = 2) {
    const b = Int8Array.from(board);
    const masks = buildMasks(b);
    let count = 0;
    function rec() {
      const pick = pickCell(b, masks);
      if (!pick) { count++; return; }
      if (pick.i === -1) return;
      const { i, cand } = pick;
      const r = (i / 9) | 0, c = i % 9, bx = BOX[i];
      let bits = cand;
      while (bits && count < limit) {
        const bit = bits & -bits;
        bits ^= bit;
        b[i] = bit ? (31 - Math.clz32(bit)) : 0;
        masks.rows[r] |= bit; masks.cols[c] |= bit; masks.boxes[bx] |= bit;
        rec();
        b[i] = 0;
        masks.rows[r] ^= bit; masks.cols[c] ^= bit; masks.boxes[bx] ^= bit;
      }
    }
    rec();
    return count;
  }

  function generateOnce(targetClues) {
    const solution = fillBoard(new Int8Array(81));
    const puzzle = Int8Array.from(solution);
    let clues = 81;
    for (const i of shuffle(Array.from({ length: 81 }, (_, k) => k))) {
      if (clues <= targetClues) break;
      const backup = puzzle[i];
      puzzle[i] = 0;
      if (countSolutions(puzzle, 2) !== 1) puzzle[i] = backup;
      else clues--;
    }
    return { puzzle: Array.from(puzzle), solution: Array.from(solution), clues };
  }

  function generate(targetClues, maxAttempts = 12) {
    let best = null;
    for (let a = 0; a < maxAttempts; a++) {
      const g = generateOnce(targetClues);
      if (!best || g.clues < best.clues) best = g;
      if (best.clues <= targetClues) break;
    }
    return best;
  }

  return { generate, countSolutions };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = SudokuCore;