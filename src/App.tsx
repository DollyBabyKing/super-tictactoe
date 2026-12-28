import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Globe,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Undo2,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getBotMove, getMoveQuality, getWinProbability, type BotMove } from './game/ai';
import { applyMove, createInitialState, getOpponent, isBoardFull, undoMoves } from './game/engine';
import type {
  Difficulty,
  GameMode,
  GameState,
  Language,
  MoveQuality,
  Player,
  SessionScore,
  Theme,
} from './game/types';
import { AuthModal } from './components/AuthModal';
import { MultiplayerPanel } from './components/MultiplayerPanel';
import { OMark, StrikeLine, XMark } from './components/Marks';
import { WinChart, type ProbPoint } from './components/WinChart';
import {
  createRoomChannel,
  generateRoomCode,
  type OnlineRole,
  type ReactionPayload,
} from './lib/multiplayer';
import {
  fetchUserProfile,
  recordBotMatchResult,
  supabase,
  type UserProfile,
} from './lib/supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getTranslations } from './utils/i18n';
import {
  playDrawSound,
  playGameWinSound,
  playMoveSound,
  playSubWinSound,
} from './utils/sound';

const INITIAL_CLOCK_SECONDS = 180; // 3 minutes per player when timer is enabled

const QUALITY_SYMBOL: Record<MoveQuality, string> = {
  brilliant: '!!',
  good: '✓',
  inaccuracy: '?!',
  blunder: '??',
};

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
  const [botXDiff, setBotXDiff] = useState<Difficulty>('hard');
  const [botODiff, setBotODiff] = useState<Difficulty>('master');
  const [botPaused, setBotPaused] = useState(false);
  const [humanPlayer, setHumanPlayer] = useState<Player>('X');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const refreshProfile = useCallback(async () => {
    if (!supabase) {
      setProfile(null);
      return;
    }
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      const p = await fetchUserProfile(data.user.id);
      setProfile(p);
    } else {
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;
    refreshProfile();
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      refreshProfile();
    });
    return () => {
      listener.subscription.unsubscribe();
    };
  }, [refreshProfile]);

  useEffect(() => {
    document.body.dataset.theme = theme;
  }, [theme]);

  const [game, setGame] = useState<GameState>(() => createInitialState());
  const [probHistory, setProbHistory] = useState<ProbPoint[]>([{ x: 50, o: 50 }]);
  const [moveQualities, setMoveQualities] = useState<MoveQuality[]>([]);
  const [replayStep, setReplayStep] = useState<number | null>(null);
  const [hintMove, setHintMove] = useState<BotMove | null>(null);
  const [score, setScore] = useState<SessionScore>({ X: 0, O: 0, draws: 0 });
  const [botThinking, setBotThinking] = useState(false);
  const [clocks, setClocks] = useState<{ X: number; O: number }>({
    X: INITIAL_CLOCK_SECONDS,
    O: INITIAL_CLOCK_SECONDS,
  });
  const [timeoutWinner, setTimeoutWinner] = useState<Player | null>(null);

  // Online multiplayer state
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [onlineRole, setOnlineRole] = useState<OnlineRole>('X');
  const [presence, setPresence] = useState({ x: false, o: false, spectators: 0 });
  const [reactions, setReactions] = useState<ReactionPayload[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const clientIdRef = useRef<string>(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2)
  );
  const gameRef = useRef<GameState>(game);
  gameRef.current = game;

  const scoredGameRef = useRef(false);
  const probHistoryRef = useRef<ProbPoint[]>([{ x: 50, o: 50 }]);
  probHistoryRef.current = probHistory;

  const t = useMemo(() => getTranslations(lang), [lang]);

  const effectiveWinner = timeoutWinner ?? game.winner;
  const isReplaying = replayStep !== null && replayStep < game.history.length;

  const isBotTurn =
    effectiveWinner === null &&
    !isReplaying &&
    ((mode === 'bot' && game.currentPlayer !== humanPlayer) ||
      (mode === 'bot-vs-bot' && !botPaused));

  const displayGame = useMemo(() => {
    if (replayStep === null || replayStep >= game.history.length) return game;
    let s = createInitialState();
    for (let i = 0; i < replayStep; i++) {
      const m = game.history[i];
      s = applyMove(s, m.boardIndex, m.cellIndex);
    }
    return s;
  }, [game, replayStep]);

  const displayProbHistory = useMemo(() => {
    if (replayStep === null || replayStep >= game.history.length) return probHistory;
    return probHistory.slice(0, replayStep + 1);
  }, [probHistory, replayStep, game.history.length]);

  const commitMove = useCallback(
    (boardIndex: number, cellIndex: number) => {
      setHintMove(null);
      setReplayStep(null);
      setGame((prev) => {
        if (prev.winner !== null) return prev;
        const next = applyMove(prev, boardIndex, cellIndex);
        if (next === prev) return prev;

        const prevProb = probHistoryRef.current[probHistoryRef.current.length - 1] ?? {
          x: 50,
          o: 50,
        };
        const nextProb = getWinProbability(next);
        const quality = getMoveQuality(prev.currentPlayer, prevProb, nextProb);

        setProbHistory((ph) => [...ph, nextProb]);
        setMoveQualities((mq) => [...mq, quality]);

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

  const pushReaction = useCallback((reaction: ReactionPayload) => {
    setReactions((prev) => [...prev.slice(-4), reaction]);
    window.setTimeout(() => {
      setReactions((prev) => prev.filter((r) => r.id !== reaction.id));
    }, 2600);
  }, []);

  const handleLeaveRoom = useCallback(() => {
    if (channelRef.current) {
      channelRef.current.unsubscribe();
      channelRef.current = null;
    }
    setRoomCode(null);
    setPresence({ x: false, o: false, spectators: 0 });
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  }, []);

  const connectToRoom = useCallback(
    (code: string, role: OnlineRole) => {
      handleLeaveRoom();
      const upper = code.toUpperCase();
      setMode('online');
      setRoomCode(upper);
      setOnlineRole(role);
      scoredGameRef.current = false;
      setTimeoutWinner(null);
      setHintMove(null);
      setReplayStep(null);
      setProbHistory([{ x: 50, o: 50 }]);
      setMoveQualities([]);
      setGame(createInitialState());

      const channel = createRoomChannel(upper, role, clientIdRef.current, {
        onMove: (bi, ci) => {
          commitMove(bi, ci);
        },
        onReset: () => {
          scoredGameRef.current = false;
          setTimeoutWinner(null);
          setHintMove(null);
          setReplayStep(null);
          setProbHistory([{ x: 50, o: 50 }]);
          setMoveQualities([]);
          setGame(createInitialState());
        },
        onReaction: (reaction) => {
          pushReaction(reaction);
        },
        onSyncRequest: () => {
          if (gameRef.current.history.length > 0 && channelRef.current) {
            channelRef.current.send({
              type: 'broadcast',
              event: 'sync_state',
              payload: { history: gameRef.current.history },
            });
          }
        },
        onSyncState: (history) => {
          if (history.length > gameRef.current.history.length) {
            let next = createInitialState();
            const probs: ProbPoint[] = [{ x: 50, o: 50 }];
            const quals: MoveQuality[] = [];
            for (const m of history) {
              const prevP = probs[probs.length - 1];
              const p = next.currentPlayer;
              next = applyMove(next, m.boardIndex, m.cellIndex);
              const nextP = getWinProbability(next);
              probs.push(nextP);
              quals.push(getMoveQuality(p, prevP, nextP));
            }
            setGame(next);
            setProbHistory(probs);
            setMoveQualities(quals);
          }
        },
        onPresenceChange: (p) => {
          setPresence(p);
        },
      });
      channelRef.current = channel;
    },
    [handleLeaveRoom, commitMove, pushReaction]
  );

  const handleCreateRoom = useCallback(() => {
    const code = generateRoomCode();
    connectToRoom(code, 'X');
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    window.history.replaceState({}, '', url.toString());
  }, [connectToRoom]);

  const handleJoinRoom = useCallback(
    (code: string, asSpectator = false) => {
      connectToRoom(code, asSpectator ? 'spectator' : 'O');
      const url = new URL(window.location.href);
      url.searchParams.set('room', code.toUpperCase());
      window.history.replaceState({}, '', url.toString());
    },
    [connectToRoom]
  );

  const handleSendReaction = useCallback(
    (emoji: string) => {
      const sender = profile?.username ?? (onlineRole === 'spectator' ? '👁' : onlineRole);
      const reaction: ReactionPayload = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        emoji,
        sender,
      };
      pushReaction(reaction);
      channelRef.current?.send({
        type: 'broadcast',
        event: 'reaction',
        payload: reaction,
      });
    },
    [profile, onlineRole, pushReaction]
  );

  // Auto-join room if ?room=CODE is present in URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code && supabase) {
      connectToRoom(code, 'O');
    }
    return () => {
      channelRef.current?.unsubscribe();
    };
  }, [connectToRoom]);

  // Update session score once when a game finishes (+ save bot stats to Supabase)
  useEffect(() => {
    if (effectiveWinner !== null && !scoredGameRef.current) {
      scoredGameRef.current = true;
      setScore((prev) => {
        if (effectiveWinner === 'X') return { ...prev, X: prev.X + 1 };
        if (effectiveWinner === 'O') return { ...prev, O: prev.O + 1 };
        return { ...prev, draws: prev.draws + 1 };
      });
      if (profile && mode === 'bot') {
        const outcome =
          effectiveWinner === 'D'
            ? 'draw'
            : effectiveWinner === humanPlayer
            ? 'win'
            : 'loss';
        recordBotMatchResult(profile.id, difficulty, outcome).catch(() => {});
      }
    }
  }, [effectiveWinner, profile, mode, humanPlayer, difficulty]);

  // Bot turn scheduler
  useEffect(() => {
    if (!isBotTurn) {
      setBotThinking(false);
      return;
    }
    setBotThinking(true);
    const activeDiff =
      mode === 'bot-vs-bot'
        ? game.currentPlayer === 'X'
          ? botXDiff
          : botODiff
        : difficulty;
    const delay = mode === 'bot-vs-bot' ? 350 : 180;

    const id = window.setTimeout(() => {
      const move = getBotMove(game, activeDiff);
      if (move) {
        commitMove(move.boardIndex, move.cellIndex);
      }
      setBotThinking(false);
    }, delay);

    return () => window.clearTimeout(id);
  }, [isBotTurn, game, mode, difficulty, botXDiff, botODiff, commitMove]);

  // Optional chess clock
  useEffect(() => {
    if (!timerEnabled || effectiveWinner !== null || game.history.length === 0 || isReplaying) {
      return;
    }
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
  }, [timerEnabled, effectiveWinner, game.currentPlayer, game.history.length, timeoutWinner, soundEnabled, isReplaying]);

  const handleNewGame = useCallback(() => {
    scoredGameRef.current = false;
    setTimeoutWinner(null);
    setHintMove(null);
    setReplayStep(null);
    setBotPaused(false);
    setClocks({ X: INITIAL_CLOCK_SECONDS, O: INITIAL_CLOCK_SECONDS });
    setProbHistory([{ x: 50, o: 50 }]);
    setMoveQualities([]);
    setGame(createInitialState());
    if (mode === 'online' && channelRef.current) {
      channelRef.current.send({ type: 'broadcast', event: 'reset', payload: {} });
    }
  }, [mode]);

  const handleCellClick = useCallback(
    (bi: number, ci: number) => {
      if (mode === 'online') {
        if (!roomCode || onlineRole === 'spectator' || game.currentPlayer !== onlineRole) return;
        commitMove(bi, ci);
        channelRef.current?.send({
          type: 'broadcast',
          event: 'move',
          payload: { boardIndex: bi, cellIndex: ci, player: game.currentPlayer },
        });
        return;
      }
      commitMove(bi, ci);
    },
    [mode, roomCode, onlineRole, game.currentPlayer, commitMove]
  );

  const handleUndo = useCallback(() => {
    if (game.history.length === 0 || botThinking) return;
    scoredGameRef.current = false;
    setTimeoutWinner(null);
    setHintMove(null);
    setReplayStep(null);
    const steps =
      mode === 'bot' && game.currentPlayer === humanPlayer && game.history.length >= 2
        ? 2
        : 1;
    setGame((prev) => undoMoves(prev, steps));
    setProbHistory((ph) => ph.slice(0, Math.max(1, ph.length - steps)));
    setMoveQualities((mq) => mq.slice(0, Math.max(0, mq.length - steps)));
  }, [game.history.length, game.currentPlayer, mode, humanPlayer, botThinking]);

  const handleHint = useCallback(() => {
    if (effectiveWinner !== null || isBotTurn || botThinking || isReplaying) return;
    const best = getBotMove(game, 'master');
    if (best) setHintMove(best);
  }, [effectiveWinner, isBotTurn, botThinking, isReplaying, game]);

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
    if (isReplaying) return `${t.replay} (${replayStep}/${game.history.length})`;
    if (timeoutWinner) return t.timeOut(timeoutWinner);
    if (game.winner === 'X' || game.winner === 'O') return t.winner(game.winner);
    if (game.winner === 'D') return t.draw;
    if (botThinking) return t.botThinking;
    return t.turn(game.currentPlayer);
  }, [isReplaying, replayStep, game.history.length, timeoutWinner, game.winner, game.currentPlayer, botThinking, t]);

  const statusDotClass =
    displayGame.winner === 'X'
      ? 'x'
      : displayGame.winner === 'O'
      ? 'o'
      : displayGame.winner === 'D'
      ? 'draw'
      : displayGame.currentPlayer === 'X'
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
          <button
            className={`icon-btn ${profile ? 'active' : ''}`}
            onClick={() => setShowAuth(true)}
          >
            <User size={17} />
            <span>{profile ? profile.username : lang === 'fr' ? 'Compte' : 'Account'}</span>
          </button>
        </div>
      </header>

      <main className="workspace">
        {/* LEFT COLUMN: Real-time Win Probability Chart + Move History */}
        <aside className="left-sidebar">
          <WinChart points={displayProbHistory} title={t.winChance} />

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
                    const q = moveQualities[num - 1];
                    const isActiveStep = replayStep === num;
                    return (
                      <div
                        key={num}
                        className={`history-item clickable ${isActiveStep ? 'active-step' : ''}`}
                        onClick={() => setReplayStep(num === game.history.length ? null : num)}
                      >
                        <span>
                          #{num}{' '}
                          <span className={m.player === 'X' ? 'player-x' : 'player-o'}>
                            {m.player}
                          </span>
                          {q && (
                            <span
                              className={`quality-badge ${q}`}
                              title={t.qualityLabels[q]}
                            >
                              {QUALITY_SYMBOL[q]}
                            </span>
                          )}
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

        {/* CENTER COLUMN: Game Board + Replay Controls */}
        <section className="board-column">
          <div className="status-banner">
            <div className="status-main">
              <span className={`status-dot ${statusDotClass}`} />
              <span>{statusText}</span>
            </div>
            {effectiveWinner === null && !isReplaying && (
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
            {displayGame.boards.map((subBoard, bi) => {
              const subStatus = displayGame.macroBoard[bi];
              const isTarget =
                displayGame.winner === null &&
                !isReplaying &&
                !isBoardFull(subBoard) &&
                (displayGame.activeBoard === null || displayGame.activeBoard === bi);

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
                      displayGame.lastMove?.boardIndex === bi &&
                      displayGame.lastMove?.cellIndex === ci;
                    const isHint =
                      !isReplaying &&
                      hintMove?.boardIndex === bi &&
                      hintMove?.cellIndex === ci;
                    const isOnlineBlocked =
                      mode === 'online' &&
                      (!roomCode ||
                        onlineRole === 'spectator' ||
                        displayGame.currentPlayer !== onlineRole);
                    const disabled =
                      isReplaying ||
                      !isTarget ||
                      cell !== null ||
                      isBotTurn ||
                      effectiveWinner !== null ||
                      mode === 'bot-vs-bot' ||
                      isOnlineBlocked;

                    return (
                      <button
                        key={ci}
                        className={`cell-btn ${isLast ? 'last-move' : ''} ${
                          isHint ? 'hint-cell' : ''
                        }`}
                        disabled={disabled}
                        onClick={() => handleCellClick(bi, ci)}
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
                  {displayGame.subWinLines[bi] && (subStatus === 'X' || subStatus === 'O') && (
                    <StrikeLine
                      line={displayGame.subWinLines[bi]!}
                      winner={subStatus}
                      strokeWidth={4.5}
                    />
                  )}
                </div>
              );
            })}

            {displayGame.macroWinLine &&
              (displayGame.winner === 'X' || displayGame.winner === 'O') && (
                <StrikeLine
                  line={displayGame.macroWinLine}
                  winner={displayGame.winner}
                  strokeWidth={6}
                />
              )}
          </div>

          {game.history.length > 0 && (
            <div className="replay-bar" aria-label={t.replay}>
              <button
                className="replay-btn"
                onClick={() => setReplayStep(0)}
                disabled={(replayStep ?? game.history.length) === 0}
              >
                ⏮
              </button>
              <button
                className="replay-btn"
                onClick={() =>
                  setReplayStep(Math.max(0, (replayStep ?? game.history.length) - 1))
                }
                disabled={(replayStep ?? game.history.length) === 0}
              >
                ◀
              </button>
              <input
                type="range"
                className="replay-slider"
                min={0}
                max={game.history.length}
                value={replayStep ?? game.history.length}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setReplayStep(val >= game.history.length ? null : val);
                }}
              />
              <button
                className="replay-btn"
                onClick={() => {
                  const next = (replayStep ?? game.history.length) + 1;
                  setReplayStep(next >= game.history.length ? null : next);
                }}
                disabled={replayStep === null}
              >
                ▶
              </button>
              <button
                className="replay-btn"
                onClick={() => setReplayStep(null)}
                disabled={replayStep === null}
              >
                ⏭
              </button>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: Controls & Session Score */}
        <aside className="sidebar">
          <div className="panel">
            <h2 className="panel-title">{t.modeLocal} / {t.modeBot}</h2>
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
              <button
                className={`seg-btn ${mode === 'bot-vs-bot' ? 'active' : ''}`}
                onClick={() => handleModeChange('bot-vs-bot')}
              >
                {t.modeBotVsBot}
              </button>
              <button
                className={`seg-btn ${mode === 'online' ? 'active' : ''}`}
                onClick={() => handleModeChange('online')}
              >
                {lang === 'fr' ? '🌐 En ligne' : '🌐 Online'}
              </button>
            </div>

            {mode === 'online' && (
              <MultiplayerPanel
                lang={lang}
                roomCode={roomCode}
                role={onlineRole}
                presence={presence}
                onCreateRoom={handleCreateRoom}
                onJoinRoom={handleJoinRoom}
                onLeaveRoom={handleLeaveRoom}
                onSendReaction={handleSendReaction}
              />
            )}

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

            {mode === 'bot-vs-bot' && (
              <>
                <span className="field-label">{t.botX}</span>
                <div className="segmented">
                  {(['easy', 'medium', 'hard', 'master'] as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      className={`seg-btn ${botXDiff === d ? 'active' : ''}`}
                      onClick={() => setBotXDiff(d)}
                    >
                      {t.diffLabels[d]}
                    </button>
                  ))}
                </div>

                <span className="field-label">{t.botO}</span>
                <div className="segmented">
                  {(['easy', 'medium', 'hard', 'master'] as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      className={`seg-btn ${botODiff === d ? 'active' : ''}`}
                      onClick={() => setBotODiff(d)}
                    >
                      {t.diffLabels[d]}
                    </button>
                  ))}
                </div>

                <div className="control-row">
                  <button
                    className="icon-btn"
                    onClick={() => setBotPaused((p) => !p)}
                    disabled={effectiveWinner !== null}
                  >
                    {botPaused ? <Play size={16} /> : <Pause size={16} />}
                    <span>{botPaused ? t.play : t.pause}</span>
                  </button>
                </div>
              </>
            )}

            <div className="control-row">
              {mode !== 'bot-vs-bot' && (
                <button
                  className="icon-btn"
                  onClick={handleHint}
                  disabled={effectiveWinner !== null || isBotTurn || botThinking || isReplaying}
                >
                  <Lightbulb size={16} />
                  <span>{t.hint}</span>
                </button>
              )}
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

      {(effectiveWinner === 'X' || effectiveWinner === 'O') && !isReplaying && (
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
      {reactions.length > 0 && (
        <div className="reactions-layer" aria-live="polite">
          {reactions.map((r) => (
            <span key={r.id} className="floating-reaction">
              {r.emoji} <small>{r.sender}</small>
            </span>
          ))}
        </div>
      )}

      {showAuth && (
        <AuthModal
          lang={lang}
          profile={profile}
          onClose={() => setShowAuth(false)}
          onRefreshProfile={refreshProfile}
        />
      )}
    </div>
  );
}
