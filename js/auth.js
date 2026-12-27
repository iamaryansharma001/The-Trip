import { renderHeader, showBanner, hideBanner, getQueryParam } from './common.js';
import { isSupabaseConfigured } from './config.js';
import { getSession, signInWithEmail, signUpWithEmail } from './supabase.js';

let mode = getQueryParam('mode') === 'signup' ? 'signup' : 'signin';
const nextUrl = getQueryParam('next') || 'index.html';

const tabSignin = document.getElementById('tab-signin');
const tabSignup = document.getElementById('tab-signup');
const displayNameGroup = document.getElementById('display-name-group');
const displayNameInput = document.getElementById('auth-display-name');
const passwordInput = document.getElementById('auth-password');
const titleEl = document.getElementById('auth-title');
const subtitleEl = document.getElementById('auth-subtitle');
const submitBtn = document.getElementById('auth-submit-btn');
const authCard = document.getElementById('auth-card');
const demoNotice = document.getElementById('demo-notice');

function setMode(nextMode, { clearBanner = true } = {}) {
  mode = nextMode;
  if (clearBanner) hideBanner();

  const isSignup = mode === 'signup';
  tabSignin.classList.toggle('active', !isSignup);
  tabSignin.setAttribute('aria-selected', String(!isSignup));
  tabSignup.classList.toggle('active', isSignup);
  tabSignup.setAttribute('aria-selected', String(isSignup));

  displayNameGroup.classList.toggle('hidden', !isSignup);
  displayNameInput.required = isSignup;
  passwordInput.autocomplete = isSignup ? 'new-password' : 'current-password';

  titleEl.textContent = isSignup ? 'Create your TripTab account' : 'Sign in to TripTab';
  subtitleEl.textContent = isSignup
    ? 'Your display name is saved to your profile and linked to every trip you join.'
    : 'Sign in with your email and password to sync trips across devices.';
  submitBtn.textContent = isSignup ? 'Create account' : 'Sign in';
}

tabSignin.addEventListener('click', () => setMode('signin'));
tabSignup.addEventListener('click', () => setMode('signup'));

async function init() {
  await renderHeader({ active: 'auth' });
  setMode(mode);

  if (!isSupabaseConfigured()) {
    demoNotice.classList.remove('hidden');
    authCard.classList.add('hidden');
    return;
  }

  try {
    const session = await getSession();
    if (session) {
      window.location.href = safeRedirect(nextUrl);
    }
  } catch {
    // Allow user to sign in manually
  }
}

function safeRedirect(target) {
  if (!target || target.startsWith('http://') || target.startsWith('https://') || target.startsWith('//')) {
    return 'index.html';
  }
  return target;
}

document.getElementById('auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  hideBanner();

  const email = document.getElementById('auth-email').value.trim();
  const password = passwordInput.value;
  const displayName = displayNameInput.value.trim();

  if (!email) {
    showBanner('Please enter your email address.', 'error');
    return;
  }
  if (!password || password.length < 6) {
    showBanner('Password must be at least 6 characters.', 'error');
    return;
  }
  if (mode === 'signup' && !displayName) {
    showBanner('Please enter a display name.', 'error');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = mode === 'signup' ? 'Creating account...' : 'Signing in...';

  try {
    if (mode === 'signup') {
      const { session } = await signUpWithEmail({ email, password, displayName });
      if (session) {
        showBanner('Account created! Redirecting...', 'success');
        setTimeout(() => {
          window.location.href = safeRedirect(nextUrl);
        }, 400);
      } else {
        showBanner(
          'Account created! Check your email inbox to confirm your address, then sign in.',
          'success'
        );
        setMode('signin', { clearBanner: false });
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign in';
      }
    } else {
      await signInWithEmail({ email, password });
      showBanner('Signed in! Redirecting...', 'success');
      setTimeout(() => {
        window.location.href = safeRedirect(nextUrl);
      }, 300);
    }
  } catch (err) {
    showBanner(err.message || 'Authentication failed. Please try again.', 'error');
    submitBtn.disabled = false;
    submitBtn.textContent = mode === 'signup' ? 'Create account' : 'Sign in';
  }
});

init();
