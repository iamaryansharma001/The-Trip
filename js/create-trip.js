import { renderHeader, requireAuthIfLive, showBanner, hideBanner, saveActiveMember } from './common.js';
import { isSupabaseConfigured } from './config.js';
import { createTrip } from './supabase.js';

const form = document.getElementById('create-trip-form');
const submitBtn = document.getElementById('submit-btn');
const displayNameInput = document.getElementById('display-name');

async function init() {
  await renderHeader({ active: 'create' });
  if (isSupabaseConfigured()) {
    const authInfo = await requireAuthIfLive();
    if (!authInfo) return;
    if (authInfo.displayName) {
      displayNameInput.value = authInfo.displayName;
    }
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideBanner();

  const tripName = document.getElementById('trip-name').value.trim();
  const displayName = displayNameInput.value.trim();
  const startDate = document.getElementById('start-date').value;
  const endDate = document.getElementById('end-date').value;

  if (!tripName) {
    showBanner('Please enter a trip name.', 'error');
    return;
  }
  if (!displayName) {
    showBanner('Please enter your display name.', 'error');
    return;
  }
  if (startDate && endDate && endDate < startDate) {
    showBanner('End date cannot be earlier than start date.', 'error');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Creating...';

  try {
    const { trip, member } = await createTrip({
      name: tripName,
      startDate,
      endDate,
      creatorName: displayName,
    });
    saveActiveMember(trip.id, member);
    window.location.href = `trip.html?id=${encodeURIComponent(trip.id)}`;
  } catch (err) {
    showBanner(`Could not create trip: ${err.message}`, 'error');
    submitBtn.disabled = false;
    submitBtn.textContent = 'Create trip';
  }
});

init();
