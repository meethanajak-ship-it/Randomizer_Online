/**
 * Public Supabase Auth client for the browser.
 * Uses ONLY VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (never service_role).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SERVER_PORT } from '@game/shared';

function normalizeSupabaseUrl(raw: string | undefined): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

const supabaseUrl = normalizeSupabaseUrl(import.meta.env.VITE_SUPABASE_URL);
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

export const SERVER_URL =
  import.meta.env.VITE_SERVER_URL?.trim() ||
  (import.meta.env.PROD && typeof window !== 'undefined'
    ? window.location.origin
    : `http://localhost:${SERVER_PORT}`);

export const missingClientEnvVars: readonly string[] = [
  ...(supabaseUrl ? [] : ['VITE_SUPABASE_URL']),
  ...(supabaseAnonKey ? [] : ['VITE_SUPABASE_ANON_KEY']),
];

export const isSupabaseConfigured = missingClientEnvVars.length === 0;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
