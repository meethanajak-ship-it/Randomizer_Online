/**
 * Supabase Admin client (service_role) and JWT verification helper.
 * Runs exclusively on the authoritative game server.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type SupabaseAdmin = SupabaseClient;

export interface VerifiedUser {
  readonly userId: string;
  readonly email: string | null;
}

export function createSupabaseAdmin(url: string, serviceRoleKey: string): SupabaseAdmin {
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Verifies a client-supplied Supabase access token (JWT) against Supabase Auth.
 * Works for both legacy HS256 and asymmetric JWKS Supabase projects.
 */
export async function verifyAccessToken(
  admin: SupabaseAdmin,
  token: string,
): Promise<VerifiedUser | null> {
  const trimmed = token.trim();
  if (trimmed.length === 0) return null;

  const { data, error } = await admin.auth.getUser(trimmed);
  if (error || !data.user) {
    return null;
  }

  return {
    userId: data.user.id,
    email: data.user.email ?? null,
  };
}
