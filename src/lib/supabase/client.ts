import { createBrowserClient } from '@supabase/ssr';
import { getSupabasePublicEnv } from './env';

export function createClient() {
  const { url, anonKey } = getSupabasePublicEnv();
  // Proxy is the only place that should refresh the single-use refresh token.
  // Browser auto-refresh racing the proxy yields refresh_token_not_found and logs the user out.
  return createBrowserClient(url, anonKey, {
    isSingleton: true,
    auth: { autoRefreshToken: false },
  });
}
