import {
  renderHeader,
  requireAuthIfLive,
  showBanner,
  getQueryParam,
  escapeHtml,
  formatDateRange,
  buildInviteUrl,
  getActiveMember,
  saveActiveMember,
} from './common.js';
import { isSupabaseConfigured } from './config.js';
import {
  getTripById,
  getTripMembers,
  getSavedPlaces,
  savePlace,
  removePlace,
} from './supabase.js';
import { initMap, updateMapMarkers, searchPlaces } from './places.js';

const tripId = getQueryParam('id');

const loadingState = document.getElementById('loading-state');
const errorState = document.getElementById('error-state');
const errorMessage = document.getElementById('error-message');
const tripContent = document.getElementById('trip-content');

let currentMembers = [];
let savedPlaces = [];
let activeMember = null;

async function init() {
  await renderHeader({ active: 'trip', tripId });

  if (!tripId) {
    showError('No trip ID was provided in the URL.');
    return;
  }

  let authInfo = null;
  if (isSupabaseConfigured()) {
    authInfo = await requireAuthIfLive();
    if (!authInfo) return;
  }

  try {
    const [trip, members, places] = await Promise.all([
      getTripById(tripId),
      getTripMembers(tripId),
      getSavedPlaces(tripId),
    ]);

    currentMembers = members;
    savedPlaces = places;
    activeMember = authInfo?.user
      ? currentMembers.find((m) => m.user_id === authInfo.user.id) || null
      : getActiveMember(tripId);
    if (activeMember) {
      saveActiveMember(tripId, activeMember);
    }

    document.title = `${trip.name} — TripTab`;
    document.getElementById('trip-name').textContent = trip.name;
    document.getElementById('trip-dates').textContent = formatDateRange(trip.start_date, trip.end_date);
    document.getElementById('expenses-link').href = `expenses.html?id=${encodeURIComponent(trip.id)}`;

    const inviteUrl = buildInviteUrl(trip.invite_code);
    document.getElementById('invite-url').value = inviteUrl;
    document.getElementById('invite-code').textContent = trip.invite_code;

    const mapsBadge = document.getElementById('maps-mode-badge');
    mapsBadge.textContent = 'OpenStreetMap live';

    renderMembers();
    renderSavedPlaces();
    await initMap(document.getElementById('map'), savedPlaces);

    loadingState.classList.add('hidden');
    tripContent.classList.remove('hidden');
  } catch (err) {
    showError(err.message);
  }
}

function showError(msg) {
  loadingState.classList.add('hidden');
  errorMessage.textContent = msg;
  errorState.classList.remove('hidden');
}

function renderMembers() {
  const list = document.getElementById('members-list');
  const empty = document.getElementById('members-empty');
  document.getElementById('member-count').textContent = String(currentMembers.length);

  if (currentMembers.length === 0) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  list.innerHTML = currentMembers
    .map((m) => {
      const initial = (m.display_name || '?').trim().charAt(0).toUpperCase();
      const isYou = activeMember && activeMember.id === m.id;
      return `
        <li class="member-item">
          <div class="member-info">
            <span class="member-avatar">${escapeHtml(initial)}</span>
            <span>${escapeHtml(m.display_name)}</span>
          </div>
          ${isYou ? '<span class="pill">You</span>' : ''}
        </li>
      `;
    })
    .join('');
}

function renderSavedPlaces() {
  const list = document.getElementById('saved-places-list');
  const empty = document.getElementById('saved-places-empty');
  document.getElementById('saved-places-count').textContent = String(savedPlaces.length);

  if (savedPlaces.length === 0) {
    list.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  list.innerHTML = savedPlaces
    .map(
      (p) => `
      <div class="place-card">
        <div>
          <h3>${escapeHtml(p.name)}</h3>
          <div class="place-meta">
            ${p.address ? `<span>${escapeHtml(p.address)}</span>` : ''}
            ${p.rating ? `<span class="rating">★ ${escapeHtml(p.rating)}</span>` : ''}
          </div>
        </div>
        <button type="button" class="btn btn-danger btn-sm remove-place-btn" data-id="${escapeHtml(p.id)}">
          Remove
        </button>
      </div>
    `
    )
    .join('');

  list.querySelectorAll('.remove-place-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      btn.disabled = true;
      try {
        await removePlace(id);
        savedPlaces = savedPlaces.filter((p) => p.id !== id);
        renderSavedPlaces();
        updateMapMarkers(savedPlaces);
        showBanner('Place removed from trip.', 'success');
      } catch (err) {
        showBanner(`Could not remove place: ${err.message}`, 'error');
        btn.disabled = false;
      }
    });
  });
}

// Copy invite link
document.getElementById('copy-invite-btn').addEventListener('click', async () => {
  const input = document.getElementById('invite-url');
  try {
    await navigator.clipboard.writeText(input.value);
    showBanner('Invite link copied to clipboard!', 'success');
  } catch {
    input.select();
    document.execCommand('copy');
    showBanner('Invite link copied!', 'success');
  }
});

// Place search
const searchForm = document.getElementById('place-search-form');
const searchInput = document.getElementById('place-search-input');
const searchBtn = document.getElementById('place-search-btn');
const searchResults = document.getElementById('search-results');
const searchEmpty = document.getElementById('search-empty');

searchForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const query = searchInput.value.trim();
  if (!query) return;

  searchBtn.disabled = true;
  searchBtn.textContent = 'Searching...';
  searchEmpty.classList.add('hidden');
  searchResults.innerHTML = '';

  try {
    const results = await searchPlaces(query);
    if (results.length === 0) {
      searchEmpty.classList.remove('hidden');
      return;
    }

    searchResults.innerHTML = results
      .map(
        (p, idx) => `
        <div class="place-card">
          <div>
            <h3>${escapeHtml(p.name)}</h3>
            <div class="place-meta">
              ${p.address ? `<span>${escapeHtml(p.address)}</span>` : ''}
              ${p.rating ? `<span class="rating">★ ${escapeHtml(p.rating)}</span>` : ''}
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm save-place-btn" data-index="${idx}">
            Save
          </button>
        </div>
      `
      )
      .join('');

    searchResults.querySelectorAll('.save-place-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const place = results[Number(btn.dataset.index)];
        btn.disabled = true;
        btn.textContent = 'Saving...';
        try {
          const saved = await savePlace(tripId, place, activeMember?.id || null);
          savedPlaces.unshift(saved);
          renderSavedPlaces();
          updateMapMarkers(savedPlaces);
          btn.textContent = 'Saved';
          showBanner(`Saved "${place.name}" to your trip.`, 'success');
        } catch (err) {
          showBanner(`Could not save place: ${err.message}`, 'error');
          btn.disabled = false;
          btn.textContent = 'Save';
        }
      });
    });
  } catch (err) {
    showBanner(`Search error: ${err.message}`, 'error');
  } finally {
    searchBtn.disabled = false;
    searchBtn.textContent = 'Search';
  }
});

init();
