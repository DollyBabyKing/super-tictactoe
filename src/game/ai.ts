import { WIN_LINES, checkLineWin, getLegalMoves, getOpponent, isBoardFull } from './engine';
import type { BoardStatus, CellValue, Difficulty, GameState, Player } from './types';

export interface BotMove {
  boardIndex: number;
  cellIndex: number;
}

const BOARD_WEIGHTS = [1.2, 1.0, 1.2, 1.0, 1.6, 1.0, 1.2, 1.0, 1.2];
const CELL_WEIGHTS = [3, 2, 3, 2, 4, 2, 3, 2, 3];

function evalSmallBoard(cells: CellValue[], player: Player): number {
  const opp = getOpponent(player);
  let score = 0;

  for (let i = 0; i < 9; i++) {
    if (cells[i] === player) score += CELL_WEIGHTS[i] * 0.4;
    else if (cells[i] === opp) score -= CELL_WEIGHTS[i] * 0.4;
  }

  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    let pCount = 0;
    let oCount = 0;
    if (cells[a] === player) pCount++;
    else if (cells[a] === opp) oCount++;
    if (cells[b] === player) pCount++;
    else if (cells[b] === opp) oCount++;
    if (cells[c] === player) pCount++;
    else if (cells[c] === opp) oCount++;

    if (pCount === 2 && oCount === 0) score += 14;
    else if (oCount === 2 && pCount === 0) score -= 14;
    else if (pCount === 1 && oCount === 0) score += 1.5;
    else if (oCount === 1 && pCount === 0) score -= 1.5;
  }

  return score;
}

function evaluateState(
  boards: CellValue[][],
  macroBoard: BoardStatus[],
  player: Player
): number {
  const opp = getOpponent(player);
  const macroWin = checkLineWin(macroBoard);
  if (macroWin) {
    return macroWin.winner === player ? 100000 : -100000;
  }
  if (isBoardFull(macroBoard)) return 0;

  let score = 0;

  // Macro line threats
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    let pCount = 0;
    let oCount = 0;
    let dCount = 0;
    for (const idx of [a, b, c]) {
      const v = macroBoard[idx];
      if (v === player) pCount++;
      else if (v === opp) oCount++;
      else if (v === 'D') dCount++;
    }
    if (dCount > 0) continue;
    if (pCount === 2 && oCount === 0) score += 450;
    else if (oCount === 2 && pCount === 0) score -= 450;
    else if (pCount === 1 && oCount === 0) score += 65;
    else if (oCount === 1 && pCount === 0) score -= 65;
  }

  // Individual sub-boards
  for (let bi = 0; bi < 9; bi++) {
    const status = macroBoard[bi];
    const w = BOARD_WEIGHTS[bi];
    if (status === player) {
      score += 180 * w;
    } else if (status === opp) {
      score -= 180 * w;
    } else if (status === null) {
      score += evalSmallBoard(boards[bi], player) * w;
    }
  }

  return score;
}

function hasImmediateWin(cells: CellValue[], player: Player): boolean {
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    let pCount = 0;
    let empty = 0;
    if (cells[a] === player) pCount++;
    else if (cells[a] === null) empty++;
    if (cells[b] === player) pCount++;
    else if (cells[b] === null) empty++;
    if (cells[c] === player) pCount++;
    else if (cells[c] === null) empty++;
    if (pCount === 2 && empty === 1) return true;
  }
  return false;
}

function isWinningMoveOnBoard(cells: CellValue[], cellIndex: number, player: Player): boolean {
  cells[cellIndex] = player;
  const won = checkLineWin(cells) !== null;
  cells[cellIndex] = null;
  return won;
}

/** Fast clone-free mutation helpers for Alpha-Beta */
interface SearchState {
  boards: CellValue[][];
  macroBoard: BoardStatus[];
  activeBoard: number | null;
}

function listMoves(s: SearchState): BotMove[] {
  const moves: BotMove[] = [];
  if (s.activeBoard !== null && !isBoardFull(s.boards[s.activeBoard])) {
    const b = s.boards[s.activeBoard];
    for (let c = 0; c < 9; c++) {
      if (b[c] === null) moves.push({ boardIndex: s.activeBoard, cellIndex: c });
    }
    return moves;
  }
  for (let bi = 0; bi < 9; bi++) {
    const b = s.boards[bi];
    if (isBoardFull(b)) continue;
    for (let c = 0; c < 9; c++) {
      if (b[c] === null) moves.push({ boardIndex: bi, cellIndex: c });
    }
  }
  return moves;
}

function scoreMoveOrdering(s: SearchState, m: BotMove, player: Player): number {
  const opp = getOpponent(player);
  const b = s.boards[m.boardIndex];
  const isUnclaimed = s.macroBoard[m.boardIndex] === null;
  let priority = CELL_WEIGHTS[m.cellIndex] * 2;

  if (isUnclaimed) {
    if (isWinningMoveOnBoard(b, m.cellIndex, player)) {
      priority += 500;
      s.macroBoard[m.boardIndex] = player;
      if (checkLineWin(s.macroBoard)) priority += 10000;
      s.macroBoard[m.boardIndex] = null;
    } else if (isWinningMoveOnBoard(b, m.cellIndex, opp)) {
      priority += 250;
    }
  } else {
    priority -= 20; // Slightly deprioritize moves in already-won boards
  }

  // Prefer not giving opponent a free move or sending them to an unclaimed board with immediate win
  if (isBoardFull(s.boards[m.cellIndex])) {
    priority -= 120;
  } else if (s.macroBoard[m.cellIndex] === null && hasImmediateWin(s.boards[m.cellIndex], opp)) {
    priority -= 90;
  }

  return priority;
}

function makeEasyMove(state: GameState): BotMove {
  const moves = getLegalMoves(state);
  const player = state.currentPlayer;
  // 35% chance to notice an immediate sub-board win
  if (Math.random() < 0.35) {
    for (const m of moves) {
      const b = state.boards[m.boardIndex].slice();
      if (isWinningMoveOnBoard(b, m.cellIndex, player)) return m;
    }
  }
  return moves[Math.floor(Math.random() * moves.length)];
}

function makeMediumMove(state: GameState): BotMove {
  const moves = getLegalMoves(state);
  const player = state.currentPlayer;
  const opp = getOpponent(player);

  let bestScore = -Infinity;
  let bestMoves: BotMove[] = [];

  for (const m of moves) {
    const b = state.boards[m.boardIndex].slice();
    const macro = state.macroBoard.slice();
    let score = CELL_WEIGHTS[m.cellIndex] * 3 + BOARD_WEIGHTS[m.boardIndex] * 2;

    if (isWinningMoveOnBoard(b, m.cellIndex, player)) {
      score += 120;
      macro[m.boardIndex] = player;
      if (checkLineWin(macro)) score += 10000;
    } else if (isWinningMoveOnBoard(b, m.cellIndex, opp)) {
      score += 75;
    }

    // Apply move briefly to check next board penalty
    b[m.cellIndex] = player;
    if (macro[m.cellIndex] !== null) {
      score -= 45; // gives opponent free choice
    } else {
      const targetBoard = m.cellIndex === m.boardIndex ? b : state.boards[m.cellIndex];
      if (hasImmediateWin(targetBoard, opp)) score -= 55;
    }

    // Slight randomness for variety
    score += Math.random() * 4;

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [m];
    } else if (score === bestScore) {
      bestMoves.push(m);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

function makeSearchMove(
  state: GameState,
  maxDepth: number,
  timeBudgetMs: number
): BotMove {
  const startTime = performance.now();
  const rootPlayer = state.currentPlayer;
  const s: SearchState = {
    boards: state.boards.map((b) => b.slice()),
    macroBoard: state.macroBoard.slice(),
    activeBoard: state.activeBoard,
  };

  const rootMoves = listMoves(s);
  if (rootMoves.length === 1) return rootMoves[0];

  // Initial move ordering at root
  rootMoves.sort(
    (a, b) => scoreMoveOrdering(s, b, rootPlayer) - scoreMoveOrdering(s, a, rootPlayer)
  );

  let bestMove = rootMoves[0];
  let aborted = false;
  let nodes = 0;

  function alphaBeta(
    depth: number,
    alpha: number,
    beta: number,
    maximizing: boolean
  ): number {
    nodes++;
    if ((nodes & 127) === 0 && performance.now() - startTime >= timeBudgetMs) {
      aborted = true;
      return 0;
    }

    const macroWin = checkLineWin(s.macroBoard);
    if (macroWin) {
      return macroWin.winner === rootPlayer ? 100000 + depth : -100000 - depth;
    }
    if (isBoardFull(s.macroBoard)) return 0;
    if (depth === 0) return evaluateState(s.boards, s.macroBoard, rootPlayer);

    const moves = listMoves(s);
    if (moves.length === 0) return 0;

    const currentPlayer = maximizing ? rootPlayer : getOpponent(rootPlayer);
    if (depth >= 2 && moves.length > 2) {
      moves.sort(
        (a, b) =>
          scoreMoveOrdering(s, b, currentPlayer) - scoreMoveOrdering(s, a, currentPlayer)
      );
    }

    let best = maximizing ? -Infinity : Infinity;
    const prevActive = s.activeBoard;

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const prevMacro = s.macroBoard[m.boardIndex];
      s.boards[m.boardIndex][m.cellIndex] = currentPlayer;

      if (prevMacro === null) {
        if (checkLineWin(s.boards[m.boardIndex])) {
          s.macroBoard[m.boardIndex] = currentPlayer;
        } else if (isBoardFull(s.boards[m.boardIndex])) {
          s.macroBoard[m.boardIndex] = 'D';
        }
      }

      s.activeBoard = !isBoardFull(s.boards[m.cellIndex]) ? m.cellIndex : null;

      const val = alphaBeta(depth - 1, alpha, beta, !maximizing);

      // Undo
      s.boards[m.boardIndex][m.cellIndex] = null;
      s.macroBoard[m.boardIndex] = prevMacro;
      s.activeBoard = prevActive;

      if (aborted) return 0;

      if (maximizing) {
        if (val > best) best = val;
        if (val > alpha) alpha = val;
      } else {
        if (val < best) best = val;
        if (val < beta) beta = val;
      }
      if (beta <= alpha) break;
    }

    return best;
  }

  for (let depth = 1; depth <= maxDepth; depth++) {
    aborted = false;
    let currentBestMove = rootMoves[0];
    let currentBestScore = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;
    const prevActive = s.activeBoard;

    for (let i = 0; i < rootMoves.length; i++) {
      const m = rootMoves[i];
      const prevMacro = s.macroBoard[m.boardIndex];
      s.boards[m.boardIndex][m.cellIndex] = rootPlayer;

      if (prevMacro === null) {
        if (checkLineWin(s.boards[m.boardIndex])) {
          s.macroBoard[m.boardIndex] = rootPlayer;
        } else if (isBoardFull(s.boards[m.boardIndex])) {
          s.macroBoard[m.boardIndex] = 'D';
        }
      }

      s.activeBoard = !isBoardFull(s.boards[m.cellIndex]) ? m.cellIndex : null;

      const score = alphaBeta(depth - 1, alpha, beta, false);

      s.boards[m.boardIndex][m.cellIndex] = null;
      s.macroBoard[m.boardIndex] = prevMacro;
      s.activeBoard = prevActive;

      if (aborted) break;

      if (score > currentBestScore) {
        currentBestScore = score;
        currentBestMove = m;
      }
      if (score > alpha) alpha = score;
    }

    if (!aborted) {
      bestMove = currentBestMove;
      // Move best move to front for next iteration
      const idx = rootMoves.indexOf(bestMove);
      if (idx > 0) {
        rootMoves.splice(idx, 1);
        rootMoves.unshift(bestMove);
      }
      if (currentBestScore >= 90000) break; // forced win found
    } else {
      break;
    }
  }

  return bestMove;
}

export function getBotMove(state: GameState, difficulty: Difficulty): BotMove | null {
  const moves = getLegalMoves(state);
  if (moves.length === 0) return null;

  switch (difficulty) {
    case 'easy':
      return makeEasyMove(state);
    case 'medium':
      return makeMediumMove(state);
    case 'hard':
      return makeSearchMove(state, 4, 150);
    case 'master':
      return makeSearchMove(state, 9, 250);
  }
}

/**
 * Computes raw heuristic advantage score from X's perspective,
 * reusing the exact same evaluation function as the Master bot.
 */
export function evaluatePosition(state: GameState): number {
  return evaluateState(state.boards, state.macroBoard, 'X');
}

/**
 * Converts a raw advantage score into win probability percentages (0..100)
 * for both X and O using a smooth logistic curve.
 */
export function getWinProbability(state: GameState): { x: number; o: number } {
  if (state.winner === 'X') return { x: 100, o: 0 };
  if (state.winner === 'O') return { x: 0, o: 100 };
  if (state.winner === 'D') return { x: 50, o: 50 };
  const raw = evaluatePosition(state);
  const probX = 100 / (1 + Math.exp(-raw / 1000));
  const x = Math.round(Math.max(1, Math.min(99, probX)));
  return { x, o: 100 - x };
}

/**
 * Classifies a move based on how much the moving player's win probability changed.
 */
export function getMoveQuality(
  player: Player,
  prevProb: { x: number; o: number },
  nextProb: { x: number; o: number }
): 'brilliant' | 'good' | 'inaccuracy' | 'blunder' {
  const before = player === 'X' ? prevProb.x : prevProb.o;
  const after = player === 'X' ? nextProb.x : nextProb.o;
  const delta = after - before;

  if (delta >= 12) return 'brilliant';
  if (delta >= -4) return 'good';
  if (delta >= -12) return 'inaccuracy';
  return 'blunder';
}

