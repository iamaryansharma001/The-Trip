/**
 * TripTab configuration.
 *
 * IMPORTANT SECURITY NOTES:
 * - Only browser-safe public keys belong here.
 * - NEVER put a Supabase service_role key or any private server secret in frontend code.
 * - Restrict your Google Maps API key in Google Cloud Console to your deployed domain's
 *   HTTP referrers and only enable the Maps JavaScript API + Places API.
 *
 * Leave placeholders as-is to run TripTab in local demo mode (stored in localStorage).
 */
export const CONFIG = {
  SUPABASE_URL: 'https://fxfcsyyeeqtruvtirjdj.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_fP7X-OMW2C9QIOSoeMwcDw_UmCwiLjT',
  GOOGLE_MAPS_API_KEY: 'YOUR_GOOGLE_MAPS_API_KEY', // filled in Step 2
};

export function isSupabaseConfigured() {
  return (
    Boolean(CONFIG.SUPABASE_URL) &&
    Boolean(CONFIG.SUPABASE_ANON_KEY) &&
    CONFIG.SUPABASE_URL.startsWith('https://') &&
    !CONFIG.SUPABASE_URL.includes('YOUR_SUPABASE_URL') &&
    !CONFIG.SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY')
  );
}

export function isMapsConfigured() {
  return (
    Boolean(CONFIG.GOOGLE_MAPS_API_KEY) &&
    !CONFIG.GOOGLE_MAPS_API_KEY.includes('YOUR_GOOGLE_MAPS_API_KEY')
  );
}
