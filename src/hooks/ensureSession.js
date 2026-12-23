import { supabase } from '../supabaseClient';

export const ensureSession = async () => {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) return true;

    const authRaw = localStorage.getItem('tdg-auth');
    if (!authRaw) return false;

    const parsed = JSON.parse(authRaw);
    const email = parsed?.email;
    const password = parsed?.password || (parsed?.pin ? `tdg-${String(parsed.pin)}-pin` : null);
    if (!email || !password) return false;

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      console.warn('[ensureSession] Re-auth failed:', error.message);
      return false;
    }

    console.log('[ensureSession] Session restored');
    return true;
  } catch (e) {
    console.warn('[ensureSession] Error:', e);
    return false;
  }
};
