/**
 * Single-command launcher for RANDOMIZER ONLINE.
 * Starts both @game/server (3001) and @game/client (5173) in one terminal,
 * validates required .env files, and opens http://localhost:5173 automatically.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const serverEnvPath = resolve(rootDir, 'server', '.env');
const serverEnvExample = resolve(rootDir, 'server', '.env.example');
const clientEnvPath = resolve(rootDir, 'client', '.env');
const clientEnvExample = resolve(rootDir, 'client', '.env.example');

function parseEnvFile(filePath) {
  const map = new Map();
  if (!existsSync(filePath)) return map;
  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    map.set(key, val);
  }
  return map;
}

function isPlaceholder(value) {
  if (!value) return true;
  return value.includes('your-project-ref') || value === 'your-anon-key' || value === 'your-service-role-key';
}

function ensureEnvFilesReady() {
  let createdAny = false;
  if (!existsSync(serverEnvPath) && existsSync(serverEnvExample)) {
    copyFileSync(serverEnvExample, serverEnvPath);
    createdAny = true;
  }
  if (!existsSync(clientEnvPath) && existsSync(clientEnvExample)) {
    copyFileSync(clientEnvExample, clientEnvPath);
    createdAny = true;
  }

  const serverEnv = parseEnvFile(serverEnvPath);
  const clientEnv = parseEnvFile(clientEnvPath);
  const missing = [];

  if (isPlaceholder(serverEnv.get('SUPABASE_URL'))) missing.push('server/.env -> SUPABASE_URL');
  if (isPlaceholder(serverEnv.get('SUPABASE_SERVICE_ROLE_KEY'))) {
    missing.push('server/.env -> SUPABASE_SERVICE_ROLE_KEY');
  }
  if (isPlaceholder(clientEnv.get('VITE_SUPABASE_URL'))) {
    missing.push('client/.env -> VITE_SUPABASE_URL');
  }
  if (isPlaceholder(clientEnv.get('VITE_SUPABASE_ANON_KEY'))) {
    missing.push('client/.env -> VITE_SUPABASE_ANON_KEY');
  }

  if (missing.length > 0) {
    console.log('');
    console.log('================================================================');
    console.log('  RANDOMIZER ONLINE — กรุณาตั้งค่า Supabase Key ก่อนเข้าเล่นครั้งแรก');
    console.log('================================================================');
    if (createdAny) {
      console.log('  ระบบสร้างไฟล์ server/.env และ client/.env จากไฟล์ตัวอย่างให้แล้ว');
    }
    console.log('  กรุณาเปิดไฟล์ต่อไปนี้แล้วใส่ค่าจาก Supabase Project Settings -> API:');
    for (const item of missing) {
      console.log(`   - ${item}`);
    }
    console.log('');
    console.log('  เมื่อบันทึกเสร็จแล้ว ให้ดับเบิลคลิก play.bat (หรือรัน npm run dev) อีกครั้งครับ');
    console.log('================================================================');
    console.log('');
    process.exit(1);
  }
}

function prefixStream(stream, prefix, target) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.length > 0) target.write(`${prefix} ${line}\n`);
    }
  });
  stream.on('end', () => {
    if (buffer.length > 0) target.write(`${prefix} ${buffer}\n`);
  });
}

function openBrowser(url) {
  if (isWin) {
    spawn('cmd.exe', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
  } else {
    spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref();
  }
}

async function waitAndOpen(url) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        console.log(`\n[LAUNCHER] เกมพร้อมเล่นแล้ว! กำลังเปิดเบราว์เซอร์ที่ ${url} ...\n`);
        openBrowser(url);
        return;
      }
    } catch {
      // Wait for Vite to finish starting.
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log(`\n[LAUNCHER] เปิดเบราว์เซอร์แล้วเข้าไปที่ ${url}\n`);
}

function runSyncNpm(args) {
  return new Promise((resolvePromise, rejectPromise) => {
    const proc = spawn(npmCmd, args, {
      cwd: rootDir,
      stdio: 'inherit',
      shell: isWin,
    });
    proc.on('exit', (code) => {
      if (code === 0) resolvePromise();
      else rejectPromise(new Error(`npm ${args.join(' ')} exited with code ${code}`));
    });
  });
}

async function main() {
  ensureEnvFilesReady();

  const sharedEntry = resolve(rootDir, 'shared', 'dist', 'index.js');
  if (!existsSync(sharedEntry)) {
    console.log('[LAUNCHER] Building @game/shared...');
    await runSyncNpm(['run', 'build:shared']);
  }

  console.log('[LAUNCHER] กำลังเปิด Server (พอร์ต 3001) และ Client (พอร์ต 5173)...');
  console.log('[LAUNCHER] กด Ctrl+C หรือปิดหน้าต่างนี้เพื่อหยุดเกม\n');

  const serverProc = spawn(npmCmd, ['run', 'dev', '-w', '@game/server'], {
    cwd: rootDir,
    shell: isWin,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const clientProc = spawn(npmCmd, ['run', 'dev', '-w', '@game/client'], {
    cwd: rootDir,
    shell: isWin,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  if (serverProc.stdout) prefixStream(serverProc.stdout, '[SERVER]', process.stdout);
  if (serverProc.stderr) prefixStream(serverProc.stderr, '[SERVER]', process.stderr);
  if (clientProc.stdout) prefixStream(clientProc.stdout, '[CLIENT]', process.stdout);
  if (clientProc.stderr) prefixStream(clientProc.stderr, '[CLIENT]', process.stderr);

  let shuttingDown = false;
  const shutdown = (code = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    serverProc.kill('SIGTERM');
    clientProc.kill('SIGTERM');
    setTimeout(() => process.exit(code), 300);
  };

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  serverProc.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`\n[LAUNCHER] Server หยุดทำงาน (exit code ${code ?? 0})`);
      shutdown(code ?? 1);
    }
  });

  clientProc.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`\n[LAUNCHER] Client หยุดทำงาน (exit code ${code ?? 0})`);
      shutdown(code ?? 1);
    }
  });

  void waitAndOpen('http://localhost:5173');
}

main().catch((err) => {
  console.error('[LAUNCHER] Error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
