-- Safe Migration: Add Supabase Auth & Persistent Identity to an Existing TripTab DB
-- Run this in Supabase SQL Editor. It does NOT guess or auto-assign ownership of old rows.

-- 1. Create profiles table
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
      split_part(new.email, '@', 1),
      'Traveler'
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Add created_by to expenses if missing
alter table public.expenses
  add column if not exists created_by uuid references public.trip_members(id) on delete set null;

-- 3. Enforce one membership per Auth user per trip (ignores legacy rows where user_id is NULL)
create unique index if not exists idx_trip_members_unique_user_per_trip
  on public.trip_members (trip_id, user_id)
  where user_id is not null;

-- 4. Revoke broad anon access from tables and tighten RLS policies
revoke all on
  public.trips,
  public.trip_members,
  public.places,
  public.expenses,
  public.expense_splits
from anon;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on
  public.trips,
  public.trip_members,
  public.places,
  public.expenses,
  public.expense_splits
to authenticated;

alter table public.profiles enable row level security;

-- Drop any temporary open policies from earlier testing
drop policy if exists "Allow all trips access" on public.trips;
drop policy if exists "Allow all trip_members access" on public.trip_members;
drop policy if exists "Allow all places access" on public.places;
drop policy if exists "Allow all expenses access" on public.expenses;
drop policy if exists "Allow all expense_splits access" on public.expense_splits;

-- Re-create strict policies (skip if already present by dropping first)
drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles for select to authenticated using (id = auth.uid());
create policy "Users can insert own profile" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "Users can update own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- ============================================================================
-- MANUAL LINKING FOR LEGACY ROWS (OPTIONAL)
-- Inspect any old trip_members rows that do not have a user_id yet:
--   select id, trip_id, display_name, joined_at
--   from public.trip_members
--   where user_id is null;
--
-- Once a real person creates an account, look up their Auth user UUID in
-- Supabase Dashboard -> Authentication -> Users, then link manually:
--   update public.trip_members
--   set user_id = 'AUTH_USER_UUID_HERE'
--   where id = 'LEGACY_TRIP_MEMBER_ID_HERE'
--     and user_id is null;
-- ============================================================================
