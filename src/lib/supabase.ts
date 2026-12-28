import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Difficulty } from '../game/types';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ??
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('http') &&
    !supabaseUrl.includes('your-project-id')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!)
  : null;

export interface UserProfile {
  id: string;
  username: string;
  online_elo: number;
  online_wins: number;
  online_losses: number;
  online_draws: number;
}

export interface BotStatRow {
  difficulty: Difficulty;
  wins: number;
  losses: number;
  draws: number;
}

export async function fetchUserProfile(userId: string): Promise<UserProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, online_elo, online_wins, online_losses, online_draws')
    .eq('id', userId)
    .single();
  if (error) return null;
  return data as UserProfile;
}

export async function fetchBotStats(userId: string): Promise<BotStatRow[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('bot_stats')
    .select('difficulty, wins, losses, draws')
    .eq('user_id', userId);
  if (error || !data) return [];
  return data as BotStatRow[];
}

export async function recordBotMatchResult(
  userId: string,
  difficulty: Difficulty,
  outcome: 'win' | 'loss' | 'draw'
): Promise<void> {
  if (!supabase) return;

  const { data: existing } = await supabase
    .from('bot_stats')
    .select('wins, losses, draws')
    .eq('user_id', userId)
    .eq('difficulty', difficulty)
    .maybeSingle();

  const wins = (existing?.wins ?? 0) + (outcome === 'win' ? 1 : 0);
  const losses = (existing?.losses ?? 0) + (outcome === 'loss' ? 1 : 0);
  const draws = (existing?.draws ?? 0) + (outcome === 'draw' ? 1 : 0);

  await supabase.from('bot_stats').upsert(
    {
      user_id: userId,
      difficulty,
      wins,
      losses,
      draws,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,difficulty' }
  );
}

export async function fetchLeaderboard(limit = 10): Promise<UserProfile[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, online_elo, online_wins, online_losses, online_draws')
    .order('online_elo', { ascending: false })
    .limit(limit);
  if (error || !data) return [];
  return data as UserProfile[];
}

export async function signInWithGoogle(): Promise<string | null> {
  if (!supabase) return 'Supabase non configuré';
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
    },
  });
  return error ? error.message : null;
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<string | null> {
  if (!supabase) return 'Supabase non configuré';
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return error ? error.message : null;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  username: string
): Promise<string | null> {
  if (!supabase) return 'Supabase non configuré';
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { username: username.trim() || email.split('@')[0] },
    },
  });
  return error ? error.message : null;
}

export async function signOutUser(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}
