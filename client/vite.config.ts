import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import { CLIENT_PORT } from '@game/shared';

const clientDir = dirname(fileURLToPath(import.meta.url));

function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, clientDir, '');
  const resolvedSupabaseUrl = normalizeSupabaseUrl(
    env['VITE_SUPABASE_URL'] ||
      process.env['VITE_SUPABASE_URL'] ||
      env['SUPABASE_URL'] ||
      process.env['SUPABASE_URL'] ||
      '',
  );

  return {
    plugins: [react(), tailwindcss()],
    define: resolvedSupabaseUrl
      ? { 'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(resolvedSupabaseUrl) }
      : undefined,
    server: {
      port: CLIENT_PORT,
      strictPort: true,
    },
  };
});
