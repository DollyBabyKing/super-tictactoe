export type Player = 'X' | 'O';
export type CellValue = Player | null;
export type BoardStatus = Player | 'D' | null; // 'D' = Draw (égalité)

export type Difficulty = 'easy' | 'medium' | 'hard' | 'master';
export type GameMode = 'local' | 'bot' | 'bot-vs-bot' | 'online';
export type Language = 'fr' | 'en';
export type Theme = 'notebook' | 'dark' | 'tropical' | 'pixel' | 'sunset';
export type MoveQuality = 'brilliant' | 'good' | 'inaccuracy' | 'blunder';

export interface Move {
  boardIndex: number; // 0..8
  cellIndex: number;  // 0..8
  player: Player;
}

export interface WinInfo {
  winner: Player;
  line: [number, number, number];
}

export interface GameState {
  /** 9 sub-boards, each with 9 cells */
  boards: CellValue[][];
  /** Status of each sub-board: 'X', 'O', 'D' (draw), or null (active) */
  macroBoard: BoardStatus[];
  /** Winning line indices for each won sub-board */
  subWinLines: ([number, number, number] | null)[];
  /** Current player to move */
  currentPlayer: Player;
  /** Index of forced sub-board (0..8), or null for free choice */
  activeBoard: number | null;
  /** Overall game result */
  winner: BoardStatus;
  /** Overall winning line on macro board */
  macroWinLine: [number, number, number] | null;
  /** Last move played */
  lastMove: Move | null;
  /** Complete move history for undo & display */
  history: Move[];
}

export interface SessionScore {
  X: number;
  O: number;
  draws: number;
}
