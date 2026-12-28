import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Globe,
  Lightbulb,
  RotateCcw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getBotMove, getWinProbability, type BotMove } from './game/ai';
import { applyMove, createInitialState, getOpponent, isBoardFull, undoMoves } from './game/engine';
import type {
  Difficulty,
  GameMode,
  GameState,
  Language,
  Player,
  SessionScore,
  Theme,
} from './game/types';
import { OMark, StrikeLine, XMark } from './components/Marks';
import { WinChart, type ProbPoint } from './components/WinChart';
import { getTranslations } from './utils/i18n';
import {
  playDrawSound,
  playGameWinSound,
  playMoveSound,
  playSubWinSound,
} from './utils/sound';

const INITIAL_CLOCK_SECONDS = 180; // 3 minutes per player when timer is enabled

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function App() {
  const [lang, setLang] = useState<Language>('fr');
  const [theme, setTheme] = useState<Theme>('notebook');
  const [mode, setMode] = useState<GameMode>('bot');
  const [difficulty, setDifficulty] = useState<Difficulty>('hard');
  const [humanPlayer, setHumanPlayer] = useState<Player>('X');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [showRules, setShowRules] = useState(false);

  useEffect(() => {
    document.body.dataset.theme = theme;
  }, [theme]);

  const [game, setGame] = useState<GameState>(() => createInitialState());
  const [probHistory, setProbHistory] = useState<ProbPoint[]>([{ x: 50, o: 50 }]);
  const [hintMove, setHintMove] = useState<BotMove | null>(null);
  const [score, setScore] = useState<SessionScore>({ X: 0, O: 0, draws: 0 });
  const [botThinking, setBotThinking] = useState(false);
  const [clocks, setClocks] = useState<{ X: number; O: number }>({
    X: INITIAL_CLOCK_SECONDS,
    O: INITIAL_CLOCK_SECONDS,
  });
  const [timeoutWinner, setTimeoutWinner] = useState<Player | null>(null);

  const scoredGameRef = useRef(false);
  const t = useMemo(() => getTranslations(lang), [lang]);

  const effectiveWinner = timeoutWinner ?? game.winner;
  const isBotTurn =
    mode === 'bot' && effectiveWinner === null && game.currentPlayer !== humanPlayer;

  const commitMove = useCallback(
    (boardIndex: number, cellIndex: number) => {
      setHintMove(null);
      setGame((prev) => {
        if (prev.winner !== null) return prev;
        const next = applyMove(prev, boardIndex, cellIndex);
        if (next === prev) return prev;

        const nextProb = getWinProbability(next);
        setProbHistory((ph) => [...ph, nextProb]);

        if (soundEnabled) {
          if (next.winner === 'X' || next.winner === 'O') {
            playGameWinSound();
          } else if (next.winner === 'D') {
            playDrawSound();
          } else if (next.macroBoard[boardIndex] !== prev.macroBoard[boardIndex]) {
            if (next.macroBoard[boardIndex] === 'D') playDrawSound();
            else playSubWinSound();
          } else {
            playMoveSound(prev.currentPlayer === 'X');
          }
        }
        return next;
      });
    },
    [soundEnabled]
  );

  // Update session score once when a game finishes
  useEffect(() => {
    if (effectiveWinner !== null && !scoredGameRef.current) {
      scoredGameRef.current = true;
      setScore((prev) => {
        if (effectiveWinner === 'X') return { ...prev, X: prev.X + 1 };
        if (effectiveWinner === 'O') return { ...prev, O: prev.O + 1 };
        return { ...prev, draws: prev.draws + 1 };
      });
    }
  }, [effectiveWinner]);

  // Bot turn scheduler (brief delay so animation feels natural)
  useEffect(() => {
    if (!isBotTurn) {
      setBotThinking(false);
      return;
    }
    setBotThinking(true);
    const id = window.setTimeout(() => {
      const move = getBotMove(game, difficulty);
      if (move) {
        commitMove(move.boardIndex, move.cellIndex);
      }
      setBotThinking(false);
    }, 180);

    return () => window.clearTimeout(id);
  }, [isBotTurn, game, difficulty, commitMove]);

  // Optional chess clock
  useEffect(() => {
    if (!timerEnabled || effectiveWinner !== null || game.history.length === 0) return;
    const id = window.setInterval(() => {
      setClocks((prev) => {
        const p = game.currentPlayer;
        const nextVal = Math.max(0, prev[p] - 1);
        if (nextVal === 0 && timeoutWinner === null) {
          setTimeoutWinner(getOpponent(p));
          if (soundEnabled) playGameWinSound();
        }
        return { ...prev, [p]: nextVal };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerEnabled, effectiveWinner, game.currentPlayer, game.history.length, timeoutWinner, soundEnabled]);

  const handleNewGame = useCallback(() => {
    scoredGameRef.current = false;
    setTimeoutWinner(null);
    setHintMove(null);
    setClocks({ X: INITIAL_CLOCK_SECONDS, O: INITIAL_CLOCK_SECONDS });
    setProbHistory([{ x: 50, o: 50 }]);
    setGame(createInitialState());
  }, []);

  const handleUndo = useCallback(() => {
    if (game.history.length === 0 || botThinking) return;
    scoredGameRef.current = false;
    setTimeoutWinner(null);
    setHintMove(null);
    const steps =
      mode === 'bot' && game.currentPlayer === humanPlayer && game.history.length >= 2
        ? 2
        : 1;
    setGame((prev) => undoMoves(prev, steps));
    setProbHistory((ph) => ph.slice(0, Math.max(1, ph.length - steps)));
  }, [game.history.length, game.currentPlayer, mode, humanPlayer, botThinking]);

  const handleHint = useCallback(() => {
    if (effectiveWinner !== null || isBotTurn || botThinking) return;
    const best = getBotMove(game, 'master');
    if (best) setHintMove(best);
  }, [effectiveWinner, isBotTurn, botThinking, game]);

  const handleModeChange = (nextMode: GameMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    handleNewGame();
  };

  const handleHumanSideChange = (side: Player) => {
    if (side === humanPlayer) return;
    setHumanPlayer(side);
    handleNewGame();
  };

  const statusText = useMemo(() => {
    if (timeoutWinner) return t.timeOut(timeoutWinner);
    if (game.winner === 'X' || game.winner === 'O') return t.winner(game.winner);
    if (game.winner === 'D') return t.draw;
    if (botThinking) return t.botThinking;
    return t.turn(game.currentPlayer);
  }, [timeoutWinner, game.winner, game.currentPlayer, botThinking, t]);

  const statusDotClass =
    effectiveWinner === 'X'
      ? 'x'
      : effectiveWinner === 'O'
      ? 'o'
      : effectiveWinner === 'D'
      ? 'draw'
      : game.currentPlayer === 'X'
      ? 'x'
      : 'o';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <h1>{t.title}</h1>
          <span className="brand-badge">{t.subtitle}</span>
        </div>

        <div className="topbar-actions">
          <select
            className="theme-select"
            value={theme}
            onChange={(e) => setTheme(e.target.value as Theme)}
            aria-label={t.theme}
          >
            {(['notebook', 'dark', 'tropical', 'pixel', 'sunset'] as Theme[]).map((th) => (
              <option key={th} value={th}>
                {t.themes[th]}
              </option>
            ))}
          </select>

          <button
            className={`icon-btn ${timerEnabled ? 'active' : ''}`}
            onClick={() => setTimerEnabled((v) => !v)}
            title={t.timerLabel}
          >
            <Clock size={17} />
            <span>{timerEnabled ? t.timerOn : t.timerOff}</span>
          </button>
          <button
            className="icon-btn"
            onClick={() => setSoundEnabled((v) => !v)}
            aria-label={soundEnabled ? t.soundOn : t.soundOff}
          >
            {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
          <button
            className="icon-btn"
            onClick={() => setLang((l) => (l === 'fr' ? 'en' : 'fr'))}
          >
            <Globe size={17} />
            <span>{lang.toUpperCase()}</span>
          </button>
          <button className="icon-btn" onClick={() => setShowRules(true)}>
            <BookOpen size={17} />
            <span>{t.rules}</span>
          </button>
        </div>
      </header>

      <main className="workspace">
        {/* LEFT COLUMN: Real-time Win Probability Chart + Move History */}
        <aside className="left-sidebar">
          <WinChart points={probHistory} title={t.winChance} />

          <div className="panel">
            <h2 className="panel-title">
              {t.history} ({game.history.length})
            </h2>
            {game.history.length === 0 ? (
              <div className="status-hint">{t.noMoves}</div>
            ) : (
              <div className="history-list">
                {game.history
                  .slice()
                  .reverse()
                  .map((m, idx) => {
                    const num = game.history.length - idx;
                    return (
                      <div key={num} className="history-item">
                        <span>
                          #{num}{' '}
                          <span className={m.player === 'X' ? 'player-x' : 'player-o'}>
                            {m.player}
                          </span>
                        </span>
                        <span>
                          {t.boardNames[m.boardIndex]} → {m.cellIndex + 1}
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER COLUMN: Game Board */}
        <section className="board-column">
          <div className="status-banner">
            <div className="status-main">
              <span className={`status-dot ${statusDotClass}`} />
              <span>{statusText}</span>
            </div>
            {effectiveWinner === null && (
              <span className="status-hint">
                {hintMove
                  ? t.hintLabel(t.boardNames[hintMove.boardIndex], hintMove.cellIndex + 1)
                  : game.activeBoard === null
                  ? t.freeMove
                  : t.forcedMove(game.activeBoard)}
              </span>
            )}
          </div>

          <div className="macro-board" role="grid" aria-label={t.title}>
            {game.boards.map((subBoard, bi) => {
              const subStatus = game.macroBoard[bi];
              const isTarget =
                effectiveWinner === null &&
                !isBoardFull(subBoard) &&
                (game.activeBoard === null || game.activeBoard === bi);

              const subClass = [
                'sub-board',
                isTarget ? 'active-target' : '',
                subStatus === 'X' ? 'won-x' : '',
                subStatus === 'O' ? 'won-o' : '',
                subStatus === 'D' ? 'drawn' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <div key={bi} className={subClass}>
                  {subBoard.map((cell, ci) => {
                    const isLast =
                      game.lastMove?.boardIndex === bi && game.lastMove?.cellIndex === ci;
                    const isHint =
                      hintMove?.boardIndex === bi && hintMove?.cellIndex === ci;
                    const disabled =
                      !isTarget || cell !== null || isBotTurn || effectiveWinner !== null;

                    return (
                      <button
                        key={ci}
                        className={`cell-btn ${isLast ? 'last-move' : ''} ${
                          isHint ? 'hint-cell' : ''
                        }`}
                        disabled={disabled}
                        onClick={() => commitMove(bi, ci)}
                        aria-label={`${t.boardNames[bi]} - ${ci + 1}`}
                      >
                        {cell === 'X' && <XMark />}
                        {cell === 'O' && <OMark />}
                      </button>
                    );
                  })}

                  {subStatus === 'X' && (
                    <div className="sub-overlay">
                      <XMark big strokeWidth={11} />
                    </div>
                  )}
                  {subStatus === 'O' && (
                    <div className="sub-overlay">
                      <OMark big strokeWidth={11} />
                    </div>
                  )}
                  {subStatus === 'D' && (
                    <div className="sub-overlay draw-overlay">=</div>
                  )}
                  {game.subWinLines[bi] && (subStatus === 'X' || subStatus === 'O') && (
                    <StrikeLine
                      line={game.subWinLines[bi]!}
                      winner={subStatus}
                      strokeWidth={4.5}
                    />
                  )}
                </div>
              );
            })}

            {game.macroWinLine && (game.winner === 'X' || game.winner === 'O') && (
              <StrikeLine
                line={game.macroWinLine}
                winner={game.winner}
                strokeWidth={6}
              />
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Controls & Session Score */}
        <aside className="sidebar">
          <div className="panel">
            <h2 className="panel-title">
              {t.modeLocal} / {t.modeBot}
            </h2>
            <div className="segmented">
              <button
                className={`seg-btn ${mode === 'local' ? 'active' : ''}`}
                onClick={() => handleModeChange('local')}
              >
                {t.modeLocal}
              </button>
              <button
                className={`seg-btn ${mode === 'bot' ? 'active' : ''}`}
                onClick={() => handleModeChange('bot')}
              >
                {t.modeBot}
              </button>
            </div>

            {mode === 'bot' && (
              <>
                <span className="field-label">{t.youPlayAs}</span>
                <div className="segmented">
                  <button
                    className={`seg-btn ${humanPlayer === 'X' ? 'active' : ''}`}
                    onClick={() => handleHumanSideChange('X')}
                  >
                    X (1er)
                  </button>
                  <button
                    className={`seg-btn ${humanPlayer === 'O' ? 'active' : ''}`}
                    onClick={() => handleHumanSideChange('O')}
                  >
                    O (2e)
                  </button>
                </div>

                <span className="field-label">{t.difficulty}</span>
                <div className="segmented">
                  {(['easy', 'medium', 'hard', 'master'] as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      className={`seg-btn ${difficulty === d ? 'active' : ''}`}
                      onClick={() => setDifficulty(d)}
                    >
                      {t.diffLabels[d]}
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="control-row">
              <button
                className="icon-btn"
                onClick={handleHint}
                disabled={effectiveWinner !== null || isBotTurn || botThinking}
              >
                <Lightbulb size={16} />
                <span>{t.hint}</span>
              </button>
              <button
                className="icon-btn"
                onClick={handleUndo}
                disabled={game.history.length === 0 || botThinking}
              >
                <Undo2 size={16} />
                <span>{t.undo}</span>
              </button>
            </div>

            <div className="control-row">
              <button className="icon-btn" onClick={handleNewGame}>
                <RotateCcw size={16} />
                <span>{t.newGame}</span>
              </button>
            </div>
          </div>

          <div className="panel">
            <h2 className="panel-title">{t.scoreSession}</h2>
            <div className="score-row">
              <div className="score-box x">
                <div className="label">X</div>
                <div className="val">{score.X}</div>
              </div>
              <div className="score-box">
                <div className="label">{t.draws}</div>
                <div className="val">{score.draws}</div>
              </div>
              <div className="score-box o">
                <div className="label">O</div>
                <div className="val">{score.O}</div>
              </div>
            </div>

            {timerEnabled && (
              <div className="clock-row">
                <div
                  className={`clock-box ${
                    effectiveWinner === null && game.currentPlayer === 'X' ? 'active' : ''
                  }`}
                >
                  <span style={{ color: 'var(--ink-x)' }}>X</span>
                  <span>{formatClock(clocks.X)}</span>
                </div>
                <div
                  className={`clock-box ${
                    effectiveWinner === null && game.currentPlayer === 'O' ? 'active' : ''
                  }`}
                >
                  <span style={{ color: 'var(--ink-o)' }}>O</span>
                  <span>{formatClock(clocks.O)}</span>
                </div>
              </div>
            )}
          </div>
        </aside>
      </main>

      {(effectiveWinner === 'X' || effectiveWinner === 'O') && (
        <div className="confetti-layer" aria-hidden="true">
          {Array.from({ length: 28 }).map((_, i) => (
            <span
              key={i}
              className="confetti-piece"
              style={{
                left: `${(i * 3.6 + 2) % 98}%`,
                backgroundColor:
                  i % 3 === 0
                    ? effectiveWinner === 'X'
                      ? 'var(--ink-x)'
                      : 'var(--ink-o)'
                    : i % 3 === 1
                    ? '#facc15'
                    : '#34d399',
                animationDelay: `${(i % 7) * 0.14}s`,
                animationDuration: `${2.1 + (i % 5) * 0.28}s`,
              }}
            />
          ))}
        </div>
      )}

      {showRules && (
        <div className="modal-backdrop" onClick={() => setShowRules(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2>{t.rulesTitle}</h2>
            <ol>
              {t.rulesItems.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ol>
            <button className="icon-btn" onClick={() => setShowRules(false)}>
              {t.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
