import { isSupabaseConfigured } from './config.js';
import { getCurrentUserWithProfile, signOut } from './supabase.js';

const ACTIVE_MEMBER_KEY = 'triptab_active_members';

export async function renderHeader({ active = '', tripId = null } = {}) {
  const header = document.getElementById('site-header');
  if (!header) return null;

  const isLive = isSupabaseConfigured();
  const tripHref = tripId ? `trip.html?id=${encodeURIComponent(tripId)}` : 'create-trip.html';
  const expensesHref = tripId ? `expenses.html?id=${encodeURIComponent(tripId)}` : '';

  let authInfo = null;
  if (isLive) {
    try {
      authInfo = await getCurrentUserWithProfile();
    } catch {
      authInfo = null;
    }
  }

  const displayName = authInfo?.displayName || '';
  const currentNext = encodeURIComponent(
    `${window.location.pathname.split('/').pop() || 'index.html'}${window.location.search}`
  );

  const authControls = isLive
    ? authInfo?.user
      ? `
          <span class="nav-user" title="Signed in account">${escapeHtml(displayName)}</span>
          <button type="button" id="header-signout-btn" class="btn btn-secondary btn-sm">Sign out</button>
        `
      : `
          <a href="auth.html?next=${currentNext}" class="btn btn-primary btn-sm">Sign in</a>
        `
    : `<span class="mode-chip" title="Data is saved locally in this browser only">Demo (local)</span>`;

  header.innerHTML = `
    <header class="site-header">
      <div class="header-inner">
        <a href="index.html" class="brand">
          <span class="brand-mark">T</span>
          <span>TripTab</span>
        </a>
        <nav class="nav-links" aria-label="Main navigation">
          <a href="index.html" class="nav-link ${active === 'home' ? 'active' : ''}">Home</a>
          <a href="${tripId ? tripHref : 'create-trip.html'}" class="nav-link ${active === 'trip' || active === 'create' ? 'active' : ''}">
            ${tripId ? 'Trip' : 'Create'}
          </a>
          ${tripId ? `<a href="${expensesHref}" class="nav-link ${active === 'expenses' ? 'active' : ''}">Expenses</a>` : ''}
          <a href="join.html" class="nav-link ${active === 'join' ? 'active' : ''}">Join</a>
          ${isLive ? '<span class="mode-chip live">Live</span>' : ''}
          ${authControls}
        </nav>
      </div>
    </header>
  `;

  const signOutBtn = document.getElementById('header-signout-btn');
  if (signOutBtn) {
    signOutBtn.addEventListener('click', async () => {
      signOutBtn.disabled = true;
      try {
        await signOut();
        window.location.href = 'index.html';
      } catch (err) {
        signOutBtn.disabled = false;
        showBanner(`Could not sign out: ${err.message}`, 'error');
      }
    });
  }

  return authInfo;
}

export async function requireAuthIfLive() {
  if (!isSupabaseConfigured()) return null;
  const authInfo = await getCurrentUserWithProfile();
  if (!authInfo?.user) {
    const next = encodeURIComponent(
      `${window.location.pathname.split('/').pop() || 'index.html'}${window.location.search}`
    );
    window.location.href = `auth.html?next=${next}`;
    return null;
  }
  return authInfo;
}

export function showBanner(message, type = 'info', containerId = 'status-banner') {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.textContent = message;
  el.className = `alert alert-${type}`;
  el.classList.remove('hidden');
}

export function hideBanner(containerId = 'status-banner') {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.classList.add('hidden');
}

export function getQueryParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function formatCurrency(amount, currency = 'INR') {
  const value = Number(amount) || 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

export function formatDateRange(startDate, endDate) {
  if (!startDate && !endDate) return 'Flexible dates';
  const opts = { month: 'short', day: 'numeric', year: 'numeric' };
  const formatOne = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, opts);
  if (startDate && endDate) return `${formatOne(startDate)} – ${formatOne(endDate)}`;
  if (startDate) return `From ${formatOne(startDate)}`;
  return `Until ${formatOne(endDate)}`;
}

export function buildInviteUrl(inviteCode) {
  const base = `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, '')}`;
  return `${base}join.html?code=${encodeURIComponent(inviteCode)}`;
}

export function generateInviteCode(length = 12) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export function saveActiveMember(tripId, member) {
  if (!tripId || !member) return;
  const all = JSON.parse(localStorage.getItem(ACTIVE_MEMBER_KEY) || '{}');
  all[tripId] = { id: member.id, display_name: member.display_name };
  localStorage.setItem(ACTIVE_MEMBER_KEY, JSON.stringify(all));
}

export function getActiveMember(tripId) {
  const all = JSON.parse(localStorage.getItem(ACTIVE_MEMBER_KEY) || '{}');
  return all[tripId] || null;
}
