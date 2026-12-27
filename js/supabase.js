import { CONFIG, isSupabaseConfigured } from './config.js';
import { generateInviteCode } from './common.js';

const DEMO_STORAGE_KEY = 'triptab_demo_db_v1';

let supabaseClientPromise = null;

async function getSupabaseClient() {
  if (!isSupabaseConfigured()) return null;
  if (!supabaseClientPromise) {
    supabaseClientPromise = import('https://esm.sh/@supabase/supabase-js@2').then(
      ({ createClient }) => createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY)
    );
  }
  return supabaseClientPromise;
}

function readDemoDb() {
  const raw = localStorage.getItem(DEMO_STORAGE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {
      // reset corrupted store
    }
  }
  return {
    trips: [],
    trip_members: [],
    places: [],
    expenses: [],
    expense_splits: [],
  };
}

function writeDemoDb(db) {
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(db));
}

function uid() {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// ---------------------------------------------------------------------------
// Auth & Profiles
// ---------------------------------------------------------------------------
export async function getSession() {
  const client = await getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error) throw new Error(error.message);
  return data?.session || null;
}

export async function getCurrentUserWithProfile() {
  const client = await getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error || !data?.session?.user) return null;

  const user = data.session.user;
  let profile = null;
  const { data: profileData } = await client
    .from('profiles')
    .select('id, display_name')
    .eq('id', user.id)
    .maybeSingle();

  profile = profileData || null;
  const displayName =
    profile?.display_name ||
    user.user_metadata?.display_name ||
    user.email?.split('@')[0] ||
    'Traveler';

  return { user, profile, displayName };
}

export async function signUpWithEmail({ email, password, displayName }) {
  const client = await getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');

  const redirectTo = `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}auth.html`;
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: redirectTo,
      data: { display_name: displayName },
    },
  });

  if (error) throw new Error(error.message);

  // If session is immediately active (email confirmation disabled), ensure profile exists
  if (data?.user && data?.session) {
    await client.from('profiles').upsert({
      id: data.user.id,
      display_name: displayName,
      updated_at: new Date().toISOString(),
    });
  }

  return data;
}

export async function signInWithEmail({ email, password }) {
  const client = await getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');

  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  return data;
}

export async function signOut() {
  const client = await getSupabaseClient();
  if (!client) return;
  const { error } = await client.auth.signOut();
  if (error) throw new Error(error.message);
}

export async function ensureProfile(userId, displayName) {
  const client = await getSupabaseClient();
  if (!client || !userId || !displayName) return;
  await client.from('profiles').upsert({
    id: userId,
    display_name: displayName,
    updated_at: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------------------
// Trips
// ---------------------------------------------------------------------------
export async function getMyTrips() {
  const client = await getSupabaseClient();
  if (client) {
    const { data: sessionData } = await client.auth.getSession();
    const userId = sessionData?.session?.user?.id;
    if (!userId) return [];

    const { data, error } = await client
      .from('trips')
      .select('id, name, start_date, end_date, invite_code, created_at')
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    return data || [];
  }

  const db = readDemoDb();
  return [...db.trips].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

export async function createTrip({ name, startDate, endDate, creatorName }) {
  const inviteCode = generateInviteCode(12);
  const client = await getSupabaseClient();

  if (client) {
    const { data: sessionData } = await client.auth.getSession();
    const user = sessionData?.session?.user;
    if (!user) throw new Error('Please sign in to create a trip.');

    await ensureProfile(user.id, creatorName);

    const { data: trip, error: tripError } = await client
      .from('trips')
      .insert({
        name,
        start_date: startDate || null,
        end_date: endDate || null,
        invite_code: inviteCode,
      })
      .select()
      .single();

    if (tripError) throw new Error(tripError.message);

    const { data: member, error: memberError } = await client
      .from('trip_members')
      .insert({
        trip_id: trip.id,
        display_name: creatorName,
        user_id: user.id,
      })
      .select()
      .single();

    if (memberError) throw new Error(memberError.message);

    return { trip, member };
  }

  // Local demo mode (separate from cloud accounts)
  const db = readDemoDb();
  const now = new Date().toISOString();
  const trip = {
    id: uid(),
    name,
    start_date: startDate || null,
    end_date: endDate || null,
    invite_code: inviteCode,
    created_at: now,
  };
  const member = {
    id: uid(),
    trip_id: trip.id,
    display_name: creatorName,
    user_id: null,
    joined_at: now,
  };
  db.trips.push(trip);
  db.trip_members.push(member);
  writeDemoDb(db);
  return { trip, member };
}

export async function getTripById(tripId) {
  const client = await getSupabaseClient();
  if (client) {
    const { data, error } = await client.from('trips').select('*').eq('id', tripId).single();
    if (error) throw new Error(error.message);
    return data;
  }
  const db = readDemoDb();
  const trip = db.trips.find((t) => t.id === tripId);
  if (!trip) throw new Error('Trip not found in local demo storage.');
  return trip;
}

export async function getTripByInviteCode(inviteCode) {
  const code = inviteCode.trim().toUpperCase();
  const client = await getSupabaseClient();
  if (client) {
    const { data, error } = await client.rpc('get_trip_by_invite_code', { p_code: code });
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return null;
    return data[0];
  }
  const db = readDemoDb();
  return db.trips.find((t) => t.invite_code.toUpperCase() === code) || null;
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------
export async function getTripMembers(tripId) {
  const client = await getSupabaseClient();
  if (client) {
    const { data, error } = await client
      .from('trip_members')
      .select('*')
      .eq('trip_id', tripId)
      .order('joined_at', { ascending: true });
    if (error) throw new Error(error.message);
    return data || [];
  }
  const db = readDemoDb();
  return db.trip_members.filter((m) => m.trip_id === tripId);
}

export async function joinTripWithCode({ inviteCode, displayName }) {
  const code = inviteCode.trim().toUpperCase();
  const trip = await getTripByInviteCode(code);
  if (!trip) {
    throw new Error('Invalid invite code. Please double-check the link and try again.');
  }

  const client = await getSupabaseClient();
  if (client) {
    const { data: sessionData } = await client.auth.getSession();
    const user = sessionData?.session?.user;
    if (!user) throw new Error('Please sign in first to join this trip.');

    await ensureProfile(user.id, displayName);

    // Enforce one membership per user per trip (reuse existing if already a member)
    const { data: existing } = await client
      .from('trip_members')
      .select('*')
      .eq('trip_id', trip.id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing) {
      return { trip, member: existing, alreadyMember: true };
    }

    const { data: member, error } = await client
      .from('trip_members')
      .insert({
        trip_id: trip.id,
        display_name: displayName,
        user_id: user.id,
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        const { data: retryMember } = await client
          .from('trip_members')
          .select('*')
          .eq('trip_id', trip.id)
          .eq('user_id', user.id)
          .single();
        return { trip, member: retryMember, alreadyMember: true };
      }
      throw new Error(error.message);
    }
    return { trip, member, alreadyMember: false };
  }

  const db = readDemoDb();
  const member = {
    id: uid(),
    trip_id: trip.id,
    display_name: displayName,
    user_id: null,
    joined_at: new Date().toISOString(),
  };
  db.trip_members.push(member);
  writeDemoDb(db);
  return { trip, member, alreadyMember: false };
}

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------
export async function getSavedPlaces(tripId) {
  const client = await getSupabaseClient();
  if (client) {
    const { data, error } = await client
      .from('places')
      .select('*')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data || [];
  }
  const db = readDemoDb();
  return db.places
    .filter((p) => p.trip_id === tripId)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

export async function savePlace(tripId, place, addedBy = null) {
  const client = await getSupabaseClient();
  const payload = {
    trip_id: tripId,
    google_place_id: place.google_place_id || place.place_id || null,
    name: place.name,
    address: place.address || null,
    latitude: place.latitude ?? null,
    longitude: place.longitude ?? null,
    rating: place.rating ?? null,
    added_by: addedBy,
  };

  if (client) {
    const { data, error } = await client.from('places').insert(payload).select().single();
    if (error) throw new Error(error.message);
    return data;
  }

  const db = readDemoDb();
  const record = { id: uid(), ...payload, created_at: new Date().toISOString() };
  db.places.push(record);
  writeDemoDb(db);
  return record;
}

export async function removePlace(placeId) {
  const client = await getSupabaseClient();
  if (client) {
    const { error } = await client.from('places').delete().eq('id', placeId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = readDemoDb();
  db.places = db.places.filter((p) => p.id !== placeId);
  writeDemoDb(db);
}

// ---------------------------------------------------------------------------
// Expenses & Splits
// ---------------------------------------------------------------------------
export async function getExpensesWithSplits(tripId) {
  const client = await getSupabaseClient();
  if (client) {
    const { data: expenses, error: expError } = await client
      .from('expenses')
      .select('*, expense_splits(*)')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: false });
    if (expError) throw new Error(expError.message);
    return expenses || [];
  }

  const db = readDemoDb();
  return db.expenses
    .filter((e) => e.trip_id === tripId)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .map((e) => ({
      ...e,
      expense_splits: db.expense_splits.filter((s) => s.expense_id === e.id),
    }));
}

export async function addExpense({ tripId, description, amount, currency, paidBy, createdBy = null, memberIds }) {
  const numericAmount = Number(amount);
  const count = memberIds.length;
  const share = Math.round((numericAmount / count) * 100) / 100;

  const client = await getSupabaseClient();
  if (client) {
    const { data: expense, error: expError } = await client
      .from('expenses')
      .insert({
        trip_id: tripId,
        description,
        amount: numericAmount,
        currency,
        paid_by: paidBy,
        created_by: createdBy,
      })
      .select()
      .single();

    if (expError) throw new Error(expError.message);

    const splitRows = memberIds.map((memberId, index) => ({
      expense_id: expense.id,
      member_id: memberId,
      share_amount:
        index === count - 1
          ? Math.round((numericAmount - share * (count - 1)) * 100) / 100
          : share,
    }));

    const { error: splitError } = await client.from('expense_splits').insert(splitRows);
    if (splitError) throw new Error(splitError.message);

    return { ...expense, expense_splits: splitRows };
  }

  const db = readDemoDb();
  const expense = {
    id: uid(),
    trip_id: tripId,
    description,
    amount: numericAmount,
    currency,
    paid_by: paidBy,
    created_by: createdBy,
    created_at: new Date().toISOString(),
  };
  db.expenses.push(expense);

  const splitRows = memberIds.map((memberId, index) => ({
    id: uid(),
    expense_id: expense.id,
    member_id: memberId,
    share_amount:
      index === count - 1
        ? Math.round((numericAmount - share * (count - 1)) * 100) / 100
        : share,
  }));
  db.expense_splits.push(...splitRows);
  writeDemoDb(db);
  return { ...expense, expense_splits: splitRows };
}

export async function deleteExpense(expenseId) {
  const client = await getSupabaseClient();
  if (client) {
    const { error } = await client.from('expenses').delete().eq('id', expenseId);
    if (error) throw new Error(error.message);
    return;
  }
  const db = readDemoDb();
  db.expense_splits = db.expense_splits.filter((s) => s.expense_id !== expenseId);
  db.expenses = db.expenses.filter((e) => e.id !== expenseId);
  writeDemoDb(db);
}
