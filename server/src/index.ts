/**
 * Entry point for the RANDOMIZER ONLINE authoritative server (port 3001).
 */
import cors from 'cors';
import express from 'express';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAME_TITLE, MAP_IDS, TICK_RATE } from '@game/shared';
import { AntiCheatGuard } from './antiCheat.js';
import {
  logAuditEvent,
  recordRiftRun,
  saveCharacterFull,
  updateInventoryQuantity,
} from './characterService.js';
import { loadConfig } from './config.js';
import { SessionManager } from './sessionManager.js';
import { attachSocketServer, type GameIoServer } from './socket.js';
import { createSupabaseAdmin } from './supabase.js';
import { WorldManager } from './worldManager.js';

const config = loadConfig();
const supabaseAdmin = createSupabaseAdmin(config.supabaseUrl, config.supabaseServiceRoleKey);
const sessions = new SessionManager();
const antiCheat = new AntiCheatGuard();

let ioRef: GameIoServer | null = null;
const world = new WorldManager({
  onSnapshot: (room, snapshot) => {
    ioRef?.to(room).emit('world:snapshot', snapshot);
  },
  onDamage: (room, event) => {
    ioRef?.to(room).emit('combat:damage', event);
  },
  onCastStart: (room, event) => {
    ioRef?.to(room).emit('cast:start', event);
  },
  onCastCancel: (room, casterId) => {
    ioRef?.to(room).emit('cast:cancel', { casterId });
  },
  onGatherStart: (socketId, event) => {
    ioRef?.to(socketId).emit('gather:start', event);
  },
  onGatherCancel: (socketId) => {
    ioRef?.to(socketId).emit('gather:cancel');
  },
  onLevelUp: (room, event) => {
    ioRef?.to(room).emit('level:up', event);
  },
  onFieldShift: (room, field) => {
    ioRef?.to(room).emit('field:shift', field);
  },
  onAnnounce: (room, announcement) => {
    if (announcement.kind === 'legendary_affix') {
      ioRef?.emit('world:announce', announcement);
    } else {
      ioRef?.to(room).emit('world:announce', announcement);
    }
  },
  onBossAoeDetonate: (room, event) => {
    ioRef?.to(room).emit('boss:aoe_detonate', event);
  },
  onPartyUpdate: (socketId, party) => {
    ioRef?.to(socketId).emit('party:update', party);
  },
  onPartyInvite: (socketId, invite) => {
    ioRef?.to(socketId).emit('party:invite', invite);
  },
  onTradeInvite: (socketId, invite) => {
    ioRef?.to(socketId).emit('trade:invite', invite);
  },
  onTradeUpdate: (socketId, session) => {
    ioRef?.to(socketId).emit('trade:update', session);
  },
  onTradeClosed: (socketId, event) => {
    ioRef?.to(socketId).emit('trade:closed', event);
  },
  onStallUpdate: (socketId, stall) => {
    ioRef?.to(socketId).emit('stall:update', stall);
  },
  onPlayerWarped: (transfer) => {
    const sock = ioRef?.sockets.sockets.get(transfer.socketId);
    if (sock) {
      void sock.leave(transfer.fromRoom);
      void sock.join(transfer.toRoom);
    }
    ioRef?.to(transfer.toRoom).emit('world:snapshot', transfer.targetSnapshot);
    if (transfer.sourceSnapshot) {
      ioRef?.to(transfer.fromRoom).emit('world:snapshot', transfer.sourceSnapshot);
    }
  },
  onRiftResult: (socketId, result) => {
    ioRef?.to(socketId).emit('rift:result', result);
  },
  onAuditLog: (entry) => {
    void logAuditEvent(supabaseAdmin, entry);
  },
  onRiftRunRecorded: (record) => {
    void recordRiftRun(supabaseAdmin, record);
  },
  onSelfUpdate: (socketId, state) => {
    ioRef?.to(socketId).emit('self:update', state);
  },
  onNotice: (socketId, code, message) => {
    ioRef?.to(socketId).emit('error:notice', { code, message });
  },
  onInventoryChanged: (characterId, itemId, quantity) => {
    void updateInventoryQuantity(supabaseAdmin, characterId, itemId, quantity);
  },
  onSaveCharacter: (payload, reason) => {
    console.info(`[auto-save] character=${payload.characterId} reason=${reason}`);
    void saveCharacterFull(supabaseAdmin, payload);
  },
});

const app = express();
app.use(
  cors({
    origin: config.clientOrigin,
    credentials: true,
  }),
);
app.use(express.json({ limit: '16kb' }));

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    game: GAME_TITLE,
    maps: MAP_IDS,
    onlineUsers: sessions.onlineCount(),
    playersInWorld: world.playerCount(),
    activeRifts: world.activeRiftCount(),
    fieldEvent: world.getFieldState().current,
    antiCheatKicks: antiCheat.getTotalKicks(),
    tickRate: TICK_RATE,
    timestamp: new Date().toISOString(),
  });
});

// Single-URL cloud deployment support: serve the built Vite client bundle when present.
const currentDir = dirname(fileURLToPath(import.meta.url));
const clientDistDir = resolve(currentDir, '..', '..', 'client', 'dist');
const clientIndexHtml = resolve(clientDistDir, 'index.html');
if (existsSync(clientIndexHtml)) {
  app.use(express.static(clientDistDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/socket.io')) {
      next();
      return;
    }
    res.sendFile(clientIndexHtml);
  });
}

const httpServer = createServer(app);
const io = attachSocketServer(httpServer, config, supabaseAdmin, sessions, world, antiCheat);
ioRef = io;
world.start();

httpServer.listen(config.port, () => {
  console.info(
    `[${GAME_TITLE}] Server listening on http://localhost:${config.port} (tick=${TICK_RATE}Hz, maps=${MAP_IDS.join(',')}, CORS=${config.clientOrigin})`,
  );
});

function shutdown(signal: string): void {
  console.info(`[${GAME_TITLE}] Received ${signal}, shutting down...`);
  world.stop();
  const snapshots = world.getAllPersistPayloads();
  sessions.kickAll('server_shutdown');

  Promise.allSettled(snapshots.map((payload) => saveCharacterFull(supabaseAdmin, payload))).finally(
    () => {
      io.close(() => {
        httpServer.close(() => {
          process.exit(0);
        });
      });
    },
  );
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
