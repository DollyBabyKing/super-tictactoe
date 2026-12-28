import type { BoardStatus, CellValue, GameState, Move, Player, WinInfo } from './types';

export const WIN_LINES: [number, number, number][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function createInitialState(): GameState {
  return {
    boards: Array.from({ length: 9 }, () => Array<CellValue>(9).fill(null)),
    macroBoard: Array<BoardStatus>(9).fill(null),
    subWinLines: Array<[number, number, number] | null>(9).fill(null),
    currentPlayer: 'X',
    activeBoard: null,
    winner: null,
    macroWinLine: null,
    lastMove: null,
    history: [],
  };
}

export function getOpponent(player: Player): Player {
  return player === 'X' ? 'O' : 'X';
}

export function checkLineWin(cells: (CellValue | BoardStatus)[]): WinInfo | null {
  for (let i = 0; i < WIN_LINES.length; i++) {
    const [a, b, c] = WIN_LINES[i];
    const v = cells[a];
    if (v && v !== 'D' && v === cells[b] && v === cells[c]) {
      return { winner: v as Player, line: WIN_LINES[i] };
    }
  }
  return null;
}

export function isBoardFull(cells: (CellValue | BoardStatus)[]): boolean {
  for (let i = 0; i < 9; i++) {
    if (cells[i] === null) return false;
  }
  return true;
}

export function getLegalMoves(state: GameState): { boardIndex: number; cellIndex: number }[] {
  if (state.winner !== null) return [];
  const moves: { boardIndex: number; cellIndex: number }[] = [];

  if (state.activeBoard !== null && !isBoardFull(state.boards[state.activeBoard])) {
    const b = state.boards[state.activeBoard];
    for (let c = 0; c < 9; c++) {
      if (b[c] === null) moves.push({ boardIndex: state.activeBoard, cellIndex: c });
    }
    return moves;
  }

  for (let bi = 0; bi < 9; bi++) {
    const b = state.boards[bi];
    if (isBoardFull(b)) continue;
    for (let c = 0; c < 9; c++) {
      if (b[c] === null) moves.push({ boardIndex: bi, cellIndex: c });
    }
  }
  return moves;
}

export function applyMove(state: GameState, boardIndex: number, cellIndex: number): GameState {
  if (state.winner !== null) return state;
  if (state.activeBoard !== null && state.activeBoard !== boardIndex) return state;
  if (state.boards[boardIndex][cellIndex] !== null) return state;

  const boards = state.boards.map((b, i) => (i === boardIndex ? b.slice() : b));
  boards[boardIndex][cellIndex] = state.currentPlayer;

  const macroBoard = state.macroBoard.slice();
  const subWinLines = state.subWinLines.slice();

  // Only claim a sub-board if it hasn't been won or drawn yet
  if (macroBoard[boardIndex] === null) {
    const subWin = checkLineWin(boards[boardIndex]);
    if (subWin) {
      macroBoard[boardIndex] = subWin.winner;
      subWinLines[boardIndex] = subWin.line;
    } else if (isBoardFull(boards[boardIndex])) {
      macroBoard[boardIndex] = 'D';
    }
  }

  let winner: BoardStatus = null;
  let macroWinLine: [number, number, number] | null = null;
  const macroWin = checkLineWin(macroBoard);
  if (macroWin) {
    winner = macroWin.winner;
    macroWinLine = macroWin.line;
  } else if (isBoardFull(macroBoard)) {
    winner = 'D';
  }

  // Opponent is sent to cellIndex unless that sub-board is completely full
  const nextActiveBoard =
    winner !== null ? null : !isBoardFull(boards[cellIndex]) ? cellIndex : null;

  const move: Move = { boardIndex, cellIndex, player: state.currentPlayer };

  return {
    boards,
    macroBoard,
    subWinLines,
    currentPlayer: getOpponent(state.currentPlayer),
    activeBoard: nextActiveBoard,
    winner,
    macroWinLine,
    lastMove: move,
    history: [...state.history, move],
  };
}

export function undoMoves(state: GameState, count: number): GameState {
  const targetLen = Math.max(0, state.history.length - count);
  let next = createInitialState();
  for (let i = 0; i < targetLen; i++) {
    const m = state.history[i];
    next = applyMove(next, m.boardIndex, m.cellIndex);
  }
  return next;
}
