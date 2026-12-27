# TripTab

A beginner-friendly, responsive group trip planner built with **plain HTML, CSS, and JavaScript (ES modules)**—no React, Next.js, or build step required.

TripTab lets your group:
- Create a trip and share an invite link (`join.html?code=INVITECODE`)
- Search and save cafés, restaurants, and attractions with Google Places
- View saved places on a map
- Add shared expenses, split equally across selected members, and see simple balances like **“Alex owes Sam ₹300.”**

> **Demo Mode Out of the Box:** If you open TripTab without configuring Supabase or Google Maps keys, it automatically runs in local demo mode using `localStorage` and sample places so you can test every feature immediately.

---

## Project Structure

- `index.html` — Landing page
- `create-trip.html` — Create a new trip form
- `trip.html` — Trip overview, invite link, members, place search, map, and saved places
- `expenses.html` — Add expense form, equal-split calculator, balance summary, and expense history
- `join.html` — Open an invite link and join a trip
- `css/styles.css` — Responsive styles for mobile and desktop
- `js/config.js` — Public configuration (Supabase URL, anon key, Maps key)
- `js/supabase.js` — Database layer (Supabase client + local demo fallback)
- `js/places.js` — Google Maps & Places integration (+ sample fallback)
- `js/common.js` — Shared header, alerts, formatting, and helpers
- `js/create-trip.js`, `js/trip.js`, `js/expenses.js`, `js/join.js` — Page logic
- `supabase/schema.sql` — Database tables, indexes, invite helper RPC, and RLS policies
- `.env.example` — Reference template explaining which keys are safe vs secret

---

## 1. Run Locally (Demo Mode)

Because TripTab uses ES modules (`<script type="module">`), serve it with a local static server rather than opening `file://` directly:

```bash
# Option A: Python
python -m http.server 8000

# Option B: Node.js
npx serve .
```

Then visit `http://localhost:8000`.

---

## 2. Set Up Supabase (Database + Auth)

1. Go to [supabase.com](https://supabase.com) and create a free project.
2. Open **SQL Editor → New query**:
   - For a **brand new database**, paste and run `supabase/schema.sql`.
   - For an **existing database with legacy rows**, paste and run `supabase/migration_add_auth.sql` (it will not guess ownership of old rows; see comments inside for manual linking).
3. Go to **Authentication → Providers → Email** and make sure **Email** is enabled.
   - *(Optional for faster testing)* You can toggle **Confirm email** OFF while testing, or leave it ON and confirm via inbox.
4. Go to **Authentication → URL Configuration**:
   - Set **Site URL** to your live Vercel URL (e.g., `https://the-trip-rho.vercel.app`).
   - Add **Redirect URLs**:
     - `http://localhost:8000/**`
     - `https://the-trip-rho.vercel.app/**`
5. Go to **Project Settings → Data API** (or **Connect**) and copy:
   - **Project URL** (`SUPABASE_URL`)
   - **anon public key** (`SUPABASE_ANON_KEY`)
6. Paste those two values into `js/config.js`.

### Which keys are safe for the browser?
- **Safe in frontend:** `SUPABASE_URL`, `SUPABASE_ANON_KEY` (protected by Row Level Security).
- **Never put in frontend:** `SUPABASE_SERVICE_ROLE_KEY` (bypasses RLS—keep secret on servers only).

### Demo Mode vs Signed-In Cloud Data
- When `js/config.js` has placeholder values, TripTab runs in **Demo (local)** mode using `localStorage`.
- Demo data stays strictly in that browser and is **never** automatically uploaded or merged into a Supabase account.

---

## 3. Set Up Google Maps Platform

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Enable billing and turn on only the APIs TripTab needs:
   - **Maps JavaScript API**
   - **Places API**
3. Go to **APIs & Services → Credentials → Create Credentials → API key**.
4. **Restrict the key:**
   - Under **Application restrictions**, choose **HTTP referrers (websites)** and add:
     - `http://localhost:8000/*` (for local testing)
     - `https://your-site.vercel.app/*` (for production)
   - Under **API restrictions**, restrict to **Maps JavaScript API** and **Places API**.
5. Paste the restricted key into `js/config.js` as `GOOGLE_MAPS_API_KEY`.

> **Note on Places API:** TripTab uses the browser-side `google.maps.places.PlacesService` with an HTTP-referrer-restricted key, which works on a static site without a backend. If you later switch to server-side Places API (New) calls that require an unrestricted secret key, move just that search call into a small Vercel Serverless Function (`/api/places.js`) and keep the secret key in Vercel Environment Variables.

---

## 4. Deploy to Vercel

1. Push this folder to a GitHub repository (make sure you do **not** commit real secret keys).
2. Go to [vercel.com](https://vercel.com) → **Add New → Project** and import your repo.
3. Keep the Framework Preset as **Other** (plain static site—no build command needed).
4. Click **Deploy**.
5. Copy your live Vercel URL (e.g. `https://your-site.vercel.app`) and add `https://your-site.vercel.app/*` to your Google Maps API key's HTTP referrer restrictions.

Your app is only fully connected once both Supabase and Google Maps keys are configured in `js/config.js`.
