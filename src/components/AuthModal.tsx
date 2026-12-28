import React, { useEffect, useState } from 'react';
import { LogOut, Trophy, User } from 'lucide-react';
import type { Difficulty, Language } from '../game/types';
import {
  fetchBotStats,
  fetchLeaderboard,
  isSupabaseConfigured,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  type BotStatRow,
  type UserProfile,
} from '../lib/supabase';

interface AuthModalProps {
  lang: Language;
  profile: UserProfile | null;
  onClose: () => void;
  onRefreshProfile: () => void;
}

const DIFF_ORDER: Difficulty[] = ['easy', 'medium', 'hard', 'master'];

export const AuthModal: React.FC<AuthModalProps> = ({
  lang,
  profile,
  onClose,
  onRefreshProfile,
}) => {
  const isFr = lang === 'fr';
  const [tab, setTab] = useState<'account' | 'leaderboard'>('account');
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [botStats, setBotStats] = useState<BotStatRow[]>([]);
  const [leaderboard, setLeaderboard] = useState<UserProfile[]>([]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    if (profile) {
      fetchBotStats(profile.id).then(setBotStats);
    }
    fetchLeaderboard(10).then(setLeaderboard);
  }, [profile, tab]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    const err = isSignUp
      ? await signUpWithEmail(email, password, username)
      : await signInWithEmail(email, password);

    setLoading(false);
    if (err) {
      setError(err);
    } else if (isSignUp) {
      setNotice(
        isFr
          ? 'Compte créé ! Vérifie ton email si la confirmation est activée.'
          : 'Account created! Check your email if confirmation is enabled.'
      );
      onRefreshProfile();
    } else {
      onRefreshProfile();
    }
  };

  const handleGoogle = async () => {
    setError(null);
    const err = await signInWithGoogle();
    if (err) setError(err);
  };

  const handleSignOut = async () => {
    await signOutUser();
    onRefreshProfile();
  };

  const diffLabel = (d: Difficulty) => {
    if (isFr) {
      return { easy: 'Facile', medium: 'Moyen', hard: 'Fort', master: 'Maître' }[d];
    }
    return { easy: 'Easy', medium: 'Medium', hard: 'Hard', master: 'Master' }[d];
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card auth-modal" onClick={(e) => e.stopPropagation()}>
        <div className="auth-tabs">
          <button
            className={`seg-btn ${tab === 'account' ? 'active' : ''}`}
            onClick={() => setTab('account')}
          >
            <User size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            {isFr ? 'Compte & Stats' : 'Account & Stats'}
          </button>
          <button
            className={`seg-btn ${tab === 'leaderboard' ? 'active' : ''}`}
            onClick={() => setTab('leaderboard')}
          >
            <Trophy size={15} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            {isFr ? 'Classement Elo' : 'Elo Leaderboard'}
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div className="setup-box">
            <h3>{isFr ? 'Supabase pas encore connecté' : 'Supabase not connected yet'}</h3>
            <p>
              {isFr
                ? 'Pour activer les comptes, l’Elo et les statistiques persistantes :'
                : 'To enable accounts, Elo, and persistent stats:'}
            </p>
            <ol>
              <li>
                {isFr
                  ? 'Exécute supabase/schema.sql dans ton projet Supabase.'
                  : 'Run supabase/schema.sql in your Supabase project.'}
              </li>
              <li>
                {isFr
                  ? 'Ajoute VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans .env.local (et sur Vercel/Netlify).'
                  : 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local (and Vercel/Netlify).'}
              </li>
            </ol>
          </div>
        ) : tab === 'leaderboard' ? (
          <div className="leaderboard-box">
            {leaderboard.length === 0 ? (
              <p className="status-hint">
                {isFr ? 'Aucun joueur classé pour le moment.' : 'No ranked players yet.'}
              </p>
            ) : (
              <table className="stats-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{isFr ? 'Joueur' : 'Player'}</th>
                    <th>Elo</th>
                    <th>V / N / D</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.map((p, idx) => (
                    <tr key={p.id}>
                      <td>{idx + 1}</td>
                      <td>{p.username}</td>
                      <td>
                        <strong>{p.online_elo}</strong>
                      </td>
                      <td>
                        {p.online_wins} / {p.online_draws} / {p.online_losses}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : profile ? (
          <div className="profile-box">
            <div className="profile-header">
              <div>
                <h3 style={{ margin: 0 }}>{profile.username}</h3>
                <span className="status-hint">
                  Elo {isFr ? 'en ligne' : 'online'} :{' '}
                  <strong>{profile.online_elo}</strong> ({profile.online_wins}V /{' '}
                  {profile.online_draws}N / {profile.online_losses}D)
                </span>
              </div>
              <button className="icon-btn" onClick={handleSignOut}>
                <LogOut size={15} />
                <span>{isFr ? 'Déconnexion' : 'Sign out'}</span>
              </button>
            </div>

            <h4 className="field-label" style={{ marginTop: 14 }}>
              {isFr ? 'Statistiques contre les bots' : 'Stats vs Bots'}
            </h4>
            <table className="stats-table">
              <thead>
                <tr>
                  <th>{isFr ? 'Niveau' : 'Level'}</th>
                  <th>{isFr ? 'Victoires' : 'Wins'}</th>
                  <th>{isFr ? 'Nuls' : 'Draws'}</th>
                  <th>{isFr ? 'Défaites' : 'Losses'}</th>
                </tr>
              </thead>
              <tbody>
                {DIFF_ORDER.map((d) => {
                  const row = botStats.find((s) => s.difficulty === d);
                  return (
                    <tr key={d}>
                      <td>{diffLabel(d)}</td>
                      <td>{row?.wins ?? 0}</td>
                      <td>{row?.draws ?? 0}</td>
                      <td>{row?.losses ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="auth-form">
            {isSignUp && (
              <input
                type="text"
                className="auth-input"
                placeholder={isFr ? 'Pseudo' : 'Username'}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            )}
            <input
              type="email"
              className="auth-input"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <input
              type="password"
              className="auth-input"
              placeholder={isFr ? 'Mot de passe' : 'Password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
            />

            {error && <div className="auth-error">{error}</div>}
            {notice && <div className="auth-notice">{notice}</div>}

            <button type="submit" className="seg-btn active" disabled={loading}>
              {isSignUp
                ? isFr
                  ? 'Créer un compte'
                  : 'Create account'
                : isFr
                ? 'Se connecter'
                : 'Sign in'}
            </button>

            <button type="button" className="icon-btn" onClick={handleGoogle}>
              {isFr ? 'Continuer avec Google' : 'Continue with Google'}
            </button>

            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setIsSignUp((v) => !v);
                setError(null);
                setNotice(null);
              }}
            >
              {isSignUp
                ? isFr
                  ? 'Déjà un compte ? Se connecter'
                  : 'Already have an account? Sign in'
                : isFr
                ? 'Pas de compte ? S’inscrire'
                : 'No account? Sign up'}
            </button>
          </form>
        )}

        <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
          <button className="icon-btn" onClick={onClose}>
            {isFr ? 'Fermer' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
