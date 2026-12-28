-- Super Tic-Tac-Toe — Supabase Schema (Phase 2)
-- Paste this into your Supabase project's SQL Editor and run it once.

-- 1. Profiles table (online Elo + online match counters)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null default 'Joueur',
  online_elo integer not null default 1200,
  online_wins integer not null default 0,
  online_losses integer not null default 0,
  online_draws integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 2. Bot stats table (separate stats per difficulty)
create table if not exists public.bot_stats (
  user_id uuid not null references public.profiles (id) on delete cascade,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard', 'master')),
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, difficulty)
);

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.bot_stats enable row level security;

-- Profiles policies: anyone can read leaderboard, users can update their own row
drop policy if exists "Profiles are viewable by everyone" on public.profiles;
create policy "Profiles are viewable by everyone"
  on public.profiles for select
  using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- Bot stats policies: users manage only their own stats
drop policy if exists "Users can view their own bot stats" on public.bot_stats;
create policy "Users can view their own bot stats"
  on public.bot_stats for select
  using (auth.uid() = user_id);

drop policy if exists "Users can upsert their own bot stats" on public.bot_stats;
create policy "Users can upsert their own bot stats"
  on public.bot_stats for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own bot stats" on public.bot_stats;
create policy "Users can update their own bot stats"
  on public.bot_stats for update
  using (auth.uid() = user_id);

-- Automatic profile creation on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, username)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'username', split_part(new.email, '@', 1), 'Joueur')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
