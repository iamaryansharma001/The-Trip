-- TripTab Supabase Database Schema (with Supabase Auth & Persistent Identity)
-- Run this entire file in the Supabase SQL Editor for a NEW project.
-- For an EXISTING project with legacy rows, run supabase/migration_add_auth.sql instead.

create extension if not exists pgcrypto;

-- 1. profiles (persistent display name linked to Supabase Auth user)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Automatically create a profile row when a new Auth user signs up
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

-- 2. trips
create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  start_date date,
  end_date date,
  invite_code text not null unique check (char_length(invite_code) >= 8),
  created_at timestamptz not null default now(),
  constraint valid_trip_dates check (end_date is null or start_date is null or end_date >= start_date)
);

create index if not exists idx_trips_invite_code on public.trips (invite_code);

-- 3. trip_members (one membership per Auth user per trip)
create table if not exists public.trip_members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) > 0),
  user_id uuid references auth.users(id) on delete set null,
  joined_at timestamptz not null default now()
);

create index if not exists idx_trip_members_trip_id on public.trip_members (trip_id);
create index if not exists idx_trip_members_user_id on public.trip_members (user_id);
create unique index if not exists idx_trip_members_unique_user_per_trip
  on public.trip_members (trip_id, user_id)
  where user_id is not null;

-- 4. places
create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  google_place_id text,
  name text not null check (char_length(trim(name)) > 0),
  address text,
  latitude double precision,
  longitude double precision,
  rating numeric(2,1),
  added_by uuid references public.trip_members(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_places_trip_id on public.places (trip_id);

-- 5. expenses
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  description text not null check (char_length(trim(description)) > 0),
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'INR',
  paid_by uuid not null references public.trip_members(id) on delete restrict,
  created_by uuid references public.trip_members(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_expenses_trip_id on public.expenses (trip_id);

-- 6. expense_splits
create table if not exists public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  member_id uuid not null references public.trip_members(id) on delete cascade,
  share_amount numeric(12,2) not null check (share_amount >= 0),
  unique (expense_id, member_id)
);

create index if not exists idx_expense_splits_expense_id on public.expense_splits (expense_id);
create index if not exists idx_expense_splits_member_id on public.expense_splits (member_id);

-- Helper: allow join.html to preview trip name/dates for a valid invite code
create or replace function public.get_trip_by_invite_code(p_code text)
returns table (
  id uuid,
  name text,
  start_date date,
  end_date date,
  invite_code text
)
language sql
security definer
set search_path = public
as $$
  select t.id, t.name, t.start_date, t.end_date, t.invite_code
  from public.trips t
  where upper(t.invite_code) = upper(trim(p_code))
  limit 1;
$$;

grant execute on function public.get_trip_by_invite_code(text) to anon, authenticated;

-- Helper: verify whether current authenticated user is a member of a trip
create or replace function public.is_trip_member(p_trip_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.trip_members tm
    where tm.trip_id = p_trip_id
      and tm.user_id = auth.uid()
  );
$$;

grant execute on function public.is_trip_member(uuid) to authenticated;

-- Grants for authenticated users (all access is enforced by RLS below)
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on
  public.trips,
  public.trip_members,
  public.places,
  public.expenses,
  public.expense_splits
to authenticated;

-- Enable Row Level Security (RLS) on all tables
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.places enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;

-- profiles policies
create policy "Users can view own profile"
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid());

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- trips policies
create policy "Members can view their trips"
  on public.trips for select
  to authenticated
  using (public.is_trip_member(id));

create policy "Authenticated users can create trips"
  on public.trips for insert
  to authenticated
  with check (true);

-- trip_members policies
create policy "Members can view fellow trip members"
  on public.trip_members for select
  to authenticated
  using (public.is_trip_member(trip_id));

create policy "Users can join a trip as themselves"
  on public.trip_members for insert
  to authenticated
  with check (user_id = auth.uid());

-- places policies
create policy "Members can view trip places"
  on public.places for select
  to authenticated
  using (public.is_trip_member(trip_id));

create policy "Members can add places"
  on public.places for insert
  to authenticated
  with check (public.is_trip_member(trip_id));

create policy "Members can remove places"
  on public.places for delete
  to authenticated
  using (public.is_trip_member(trip_id));

-- expenses policies
create policy "Members can view trip expenses"
  on public.expenses for select
  to authenticated
  using (public.is_trip_member(trip_id));

create policy "Members can add expenses"
  on public.expenses for insert
  to authenticated
  with check (public.is_trip_member(trip_id));

create policy "Members can delete expenses"
  on public.expenses for delete
  to authenticated
  using (public.is_trip_member(trip_id));

-- expense_splits policies
create policy "Members can view expense splits"
  on public.expense_splits for select
  to authenticated
  using (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_trip_member(e.trip_id)
    )
  );

create policy "Members can add expense splits"
  on public.expense_splits for insert
  to authenticated
  with check (
    exists (
      select 1 from public.expenses e
      where e.id = expense_id and public.is_trip_member(e.trip_id)
    )
  );
