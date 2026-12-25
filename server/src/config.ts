/**
 * Environment configuration loader for the authoritative game server.
 * Fails fast if required Supabase service-role credentials are missing.
 */
import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIENT_PORT, SERVER_PORT } from '@game/shared';

const currentDir = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(currentDir, '..', '.env') });

export interface ServerConfig {
  readonly port: number;
  readonly clientOrigin: string;
  readonly supabaseUrl: string;
  readonly supabaseServiceRoleKey: string;
  readonly gmUserIds: ReadonlySet<string>;
  readonly gmEmails: ReadonlySet<string>;
}

function parseGmUserIds(raw: string | undefined): ReadonlySet<string> {
  if (!raw) return new Set<string>();
  const ids = raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
  return new Set(ids);
}

function readRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Missing required environment variable "${name}". Copy server/.env.example to server/.env and fill it in.`,
    );
  }
  return value;
}

function parsePort(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid PORT value: "${raw}". Must be an integer between 1 and 65535.`);
  }
  return parsed;
}

function normalizeSupabaseUrl(raw: string): string {
  try {
    return new URL(raw).origin;
  } catch {
    return raw.replace(/\/+$/, '');
  }
}

export function loadConfig(): ServerConfig {
  return {
    port: parsePort(process.env['PORT'], SERVER_PORT),
    clientOrigin:
      process.env['CLIENT_ORIGIN']?.trim() ||
      process.env['RENDER_EXTERNAL_URL']?.trim() ||
      `http://localhost:${CLIENT_PORT}`,
    supabaseUrl: normalizeSupabaseUrl(readRequiredEnv('SUPABASE_URL')),
    supabaseServiceRoleKey: readRequiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
    gmUserIds: parseGmUserIds(process.env['GM_USER_IDS']),
    gmEmails: parseGmUserIds(process.env['GM_EMAILS'] ?? 'mee.thanajak@gmail.com'),
  };
}
