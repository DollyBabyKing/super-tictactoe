import React, { useState } from 'react';
import { Copy, Check, Eye, LogOut, Users } from 'lucide-react';
import type { Language } from '../game/types';
import type { OnlineRole } from '../lib/multiplayer';
import { isSupabaseConfigured } from '../lib/supabase';

const EMOJIS = ['👍', '🔥', '😮', '😂', '👏', '😅'];

interface MultiplayerPanelProps {
  lang: Language;
  roomCode: string | null;
  role: OnlineRole;
  presence: { x: boolean; o: boolean; spectators: number };
  onCreateRoom: () => void;
  onJoinRoom: (code: string, asSpectator?: boolean) => void;
  onLeaveRoom: () => void;
  onSendReaction: (emoji: string) => void;
}

export const MultiplayerPanel: React.FC<MultiplayerPanelProps> = ({
  lang,
  roomCode,
  role,
  presence,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSendReaction,
}) => {
  const isFr = lang === 'fr';
  const [joinInput, setJoinInput] = useState('');
  const [copied, setCopied] = useState(false);

  if (!isSupabaseConfigured) {
    return (
      <div className="setup-box" style={{ marginTop: 10 }}>
        {isFr
          ? 'Configure Supabase (.env.local) pour activer le multijoueur en ligne.'
          : 'Configure Supabase (.env.local) to enable online multiplayer.'}
      </div>
    );
  }

  const handleCopy = () => {
    if (!roomCode) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  if (!roomCode) {
    return (
      <div className="online-panel">
        <button className="seg-btn active" style={{ width: '100%' }} onClick={onCreateRoom}>
          {isFr ? 'Créer un salon (tu joues X)' : 'Create room (you play X)'}
        </button>

        <div className="online-join-row">
          <input
            type="text"
            className="auth-input"
            placeholder={isFr ? 'Code (ex: ABC123)' : 'Code (e.g. ABC123)'}
            value={joinInput}
            maxLength={6}
            onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
          />
          <button
            className="icon-btn"
            disabled={joinInput.trim().length < 4}
            onClick={() => onJoinRoom(joinInput.trim().toUpperCase(), false)}
          >
            {isFr ? 'Rejoindre' : 'Join'}
          </button>
        </div>

        <button
          className="link-btn"
          disabled={joinInput.trim().length < 4}
          onClick={() => onJoinRoom(joinInput.trim().toUpperCase(), true)}
        >
          <Eye size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          {isFr ? 'Regarder en spectateur' : 'Watch as spectator'}
        </button>
      </div>
    );
  }

  const roleText =
    role === 'spectator'
      ? isFr
        ? 'Spectateur'
        : 'Spectator'
      : isFr
      ? `Tu joues ${role}`
      : `You play ${role}`;

  return (
    <div className="online-panel">
      <div className="room-badge">
        <div>
          <div className="status-hint">{isFr ? 'Code du salon' : 'Room code'}</div>
          <strong className="room-code">{roomCode}</strong>
        </div>
        <button className="icon-btn" onClick={handleCopy} title={isFr ? 'Copier le lien' : 'Copy link'}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          <span>{copied ? (isFr ? 'Copié' : 'Copied') : isFr ? 'Lien' : 'Link'}</span>
        </button>
      </div>

      <div className="room-status-row">
        <span className={`role-pill ${role === 'X' ? 'x' : role === 'O' ? 'o' : 'spec'}`}>
          {roleText}
        </span>
        <span className="status-hint">
          <Users size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          {presence.x ? 'X' : '·'} / {presence.o ? 'O' : '·'}
          {presence.spectators > 0 && ` (+${presence.spectators} 👁)`}
        </span>
      </div>

      <div>
        <span className="field-label">{isFr ? 'Réactions rapides' : 'Quick reactions'}</span>
        <div className="emoji-row">
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              className="emoji-btn"
              onClick={() => onSendReaction(emoji)}
              aria-label={emoji}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>

      <button className="icon-btn" style={{ width: '100%', justifyContent: 'center' }} onClick={onLeaveRoom}>
        <LogOut size={15} />
        <span>{isFr ? 'Quitter le salon' : 'Leave room'}</span>
      </button>
    </div>
  );
};
