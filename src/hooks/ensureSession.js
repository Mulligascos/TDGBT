import { supabase } from '../supabaseClient';

const SESSION_ERROR_MSG = 'Your session has expired. Please sign out and sign back in again';

export const ensureSession = async () => {
  try {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) {
      console.warn('[ensureSession] getSession error:', error.message);
    }

    if (session) {
      const expiresAtMs = (session.expires_at ?? 0) * 1000;
      const isExpiringSoon = expiresAtMs > 0 && expiresAtMs - Date.now() < 60_000;

      if (!isExpiringSoon) return true;

      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      if (!refreshError && refreshed?.session) return true;
    }

    // No valid session — attempt re-auth from stored credentials
    const authRaw = localStorage.getItem('tdg-auth');
    if (!authRaw) {
      throw new Error(SESSION_ERROR_MSG);
    }

    const { email, pin } = JSON.parse(authRaw);
    if (!email || !pin) {
      throw new Error(SESSION_ERROR_MSG);
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password: pin,
    });

    if (signInError) {
      console.warn('[ensureSession] Re-auth failed:', signInError.message);
      throw new Error(SESSION_ERROR_MSG);
    }

    console.log('[ensureSession] Session restored');
    return true;
  } catch (e) {
    if (e?.message === SESSION_ERROR_MSG) throw e;
    console.warn('[ensureSession] Unexpected error:', e);
    throw new Error(SESSION_ERROR_MSG);
  }
};
