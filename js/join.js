import {
  renderHeader,
  showBanner,
  hideBanner,
  getQueryParam,
  formatDateRange,
  saveActiveMember,
} from './common.js';
import { isSupabaseConfigured } from './config.js';
import { getTripByInviteCode, joinTripWithCode } from './supabase.js';

const codeInput = document.getElementById('invite-code-input');
const nameInput = document.getElementById('member-name-input');
const previewCard = document.getElementById('trip-preview');
const previewName = document.getElementById('preview-trip-name');
const previewDates = document.getElementById('preview-trip-dates');
const joinBtn = document.getElementById('join-btn');
const joinForm = document.getElementById('join-trip-form');

let authInfo = null;

async function init() {
  authInfo = await renderHeader({ active: 'join' });

  const initialCode = getQueryParam('code');
  if (initialCode) {
    codeInput.value = initialCode;
    await previewInvite(initialCode);
  }

  if (isSupabaseConfigured()) {
    if (!authInfo?.user) {
      const next = encodeURIComponent(`join.html${window.location.search}`);
      showBanner('Please sign in first so your trip membership is linked to your account.', 'info');
      joinBtn.textContent = 'Sign in to join';
      joinForm.addEventListener('submit', (e) => {
        e.preventDefault();
        window.location.href = `auth.html?next=${next}`;
      }, { once: true });
      return;
    }

    if (authInfo.displayName && !nameInput.value) {
      nameInput.value = authInfo.displayName;
    }
  }

  joinForm.addEventListener('submit', handleJoin);
}

async function previewInvite(code) {
  const cleaned = code.trim();
  if (!cleaned) {
    previewCard.classList.add('hidden');
    return;
  }
  try {
    const trip = await getTripByInviteCode(cleaned);
    if (trip) {
      previewName.textContent = trip.name;
      previewDates.textContent = formatDateRange(trip.start_date, trip.end_date);
      previewCard.classList.remove('hidden');
    } else {
      previewCard.classList.add('hidden');
      showBanner('No trip found for that invite code.', 'error');
    }
  } catch (err) {
    showBanner(`Could not validate invite code: ${err.message}`, 'error');
  }
}

async function handleJoin(event) {
  event.preventDefault();
  hideBanner();

  const inviteCode = codeInput.value.trim();
  const displayName = nameInput.value.trim();

  if (!inviteCode) {
    showBanner('Please enter an invite code.', 'error');
    return;
  }
  if (!displayName) {
    showBanner('Please enter your display name.', 'error');
    return;
  }

  joinBtn.disabled = true;
  joinBtn.textContent = 'Joining...';

  try {
    const { trip, member } = await joinTripWithCode({ inviteCode, displayName });
    saveActiveMember(trip.id, member);
    window.location.href = `trip.html?id=${encodeURIComponent(trip.id)}`;
  } catch (err) {
    showBanner(err.message, 'error');
    joinBtn.disabled = false;
    joinBtn.textContent = 'Join trip';
  }
}

init();
