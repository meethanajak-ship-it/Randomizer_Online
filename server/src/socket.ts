/**
 * Socket.io server setup with Supabase JWT verification, Auto-Save before
 * duplicate-login kick, Anti-Cheat rate limiting & sanity guards, character CRUD,
 * 20Hz GameLoop intents, and disconnect auto-save.
 */
import { randomUUID } from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import {
  DEFAULT_MAP_ID,
  isCraftRecipeId,
  isItemId,
  isJobId,
  isMapId,
  isMountId,
  isQuestId,
  isRiftTierId,
  isSkillId,
  isSkillTreeNodeId,
  isStatKey,
  isWarpPortalId,
} from '@game/shared';
import type {
  Ack,
  AffixChoice,
  ClientToServerEvents,
  HotbarSlot,
  InterServerEvents,
  ItemId,
  MapId,
  MoveDirIntent,
  ServerToClientEvents,
  SocketData,
  Vec2,
} from '@game/shared';
import type { AntiCheatGuard, IntentCategory } from './antiCheat.js';
import {
  createCharacter,
  deleteCharacter,
  listCharacters,
  saveCharacterFull,
  selectCharacter,
} from './characterService.js';
import type { ServerConfig } from './config.js';
import { executeGmCommand, loadAccountAccess, persistAccountBan } from './gmService.js';
import {
  buyMarketListing,
  cancelMarketListing,
  createMarketListing,
  depositToBank,
  listBankItems,
  listMarketListings,
  withdrawFromBank,
} from './marketBankService.js';
import type { GameSocket, SessionManager } from './sessionManager.js';
import { verifyAccessToken, type SupabaseAdmin } from './supabase.js';
import type { WorldManager } from './worldManager.js';

export type GameIoServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export function mapRoomName(mapId: MapId): string {
  return `map:${mapId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractToken(auth: unknown): string | null {
  if (!isRecord(auth)) return null;
  const token = auth['token'];
  return typeof token === 'string' && token.trim().length > 0 ? token : null;
}

function parseVec2(payload: unknown): Vec2 | null {
  if (!isRecord(payload)) return null;
  const x = payload['x'];
  const z = payload['z'];
  if (typeof x !== 'number' || typeof z !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  return { x, z };
}

function parseAxis(value: unknown): -1 | 0 | 1 | null {
  if (value === -1 || value === 0 || value === 1) return value;
  return null;
}

function parseMoveDir(payload: unknown): MoveDirIntent | null {
  if (!isRecord(payload)) return null;
  const dx = parseAxis(payload['dx']);
  const dz = parseAxis(payload['dz']);
  if (dx === null || dz === null) return null;
  return { dx, dz };
}

function parseAffixChoice(value: unknown): AffixChoice | null {
  if (value === 'keep' || value === 'replace') return value;
  return null;
}

function safeAck<T>(ack: unknown, result: Parameters<Ack<T>>[0]): void {
  if (typeof ack === 'function') {
    (ack as Ack<T>)(result);
  }
}

export function attachSocketServer(
  httpServer: HttpServer,
  config: ServerConfig,
  admin: SupabaseAdmin,
  sessions: SessionManager,
  world: WorldManager,
  antiCheat: AntiCheatGuard,
): GameIoServer {
  const io: GameIoServer = new Server(httpServer, {
    maxHttpBufferSize: 16 * 1024,
    cors: {
      origin: config.clientOrigin,
      credentials: true,
    },
  });

  // Verify Supabase JWT & account ban / GM role before admitting any socket connection.
  io.use((socket, next) => {
    const token = extractToken(socket.handshake.auth);
    if (!token) {
      next(new Error('AUTH_MISSING_TOKEN'));
      return;
    }

    verifyAccessToken(admin, token)
      .then(async (verified) => {
        if (!verified) {
          next(new Error('AUTH_INVALID_TOKEN'));
          return;
        }
        const access = await loadAccountAccess(
          admin,
          verified.userId,
          verified.email,
          config.gmUserIds,
          config.gmEmails,
        );
        if (access.isBanned) {
          next(new Error('AUTH_ACCOUNT_BANNED'));
          return;
        }
        socket.data.userId = verified.userId;
        socket.data.characterId = null;
        socket.data.isGm = access.isGm;
        next();
      })
      .catch((err: unknown) => {
        console.error('[socket] JWT verification error:', err);
        next(new Error('AUTH_VERIFICATION_FAILED'));
      });
  });

  const leaveWorldAndSave = async (characterId: string | null): Promise<string | null> => {
    if (!characterId) return null;
    const removed = world.removePlayer(characterId);
    if (removed.payload) {
      await saveCharacterFull(admin, removed.payload);
    }
    if (removed.room && removed.remainingSnapshot) {
      io.to(removed.room).emit('world:snapshot', removed.remainingSnapshot);
    }
    return removed.room;
  };

  const guardIntent = (socket: GameSocket, category: IntentCategory): boolean => {
    const decision = antiCheat.check(socket.id, category);
    if (decision.allowed) return true;

    if (decision.kick) {
      console.warn(
        `[anti-cheat] kicking user=${socket.data.userId} socket=${socket.id} category=${category} strikes=${decision.strikes}`,
      );
      socket.emit('session:kicked', { reason: 'banned' });
      socket.disconnect(true);
      return false;
    }

    if (decision.warn) {
      socket.emit('error:notice', {
        code: 'rate_limited',
        message: 'ส่งคำสั่งถี่เกินไป ระบบป้องกันการสแปมกำลังทำงาน',
      });
    }
    return false;
  };

  const flagTamper = (socket: GameSocket, detail: string): void => {
    const decision = antiCheat.recordViolation(socket.id, 2);
    console.warn(
      `[anti-cheat] invalid payload user=${socket.data.userId} detail=${detail} strikes=${decision.strikes}`,
    );
    if (decision.kick) {
      socket.emit('session:kicked', { reason: 'banned' });
      socket.disconnect(true);
    }
  };

  io.on('connection', (socket) => {
    const userId = socket.data.userId;

    // Auto-Save any existing character on the older session BEFORE kicking it.
    void sessions
      .register(userId, socket, async (previousSocket) => {
        const prevCharId = previousSocket.data.characterId;
        previousSocket.data.characterId = null;
        if (prevCharId) {
          console.info(`[auto-save] character=${prevCharId} reason=duplicate_login_kick`);
          await leaveWorldAndSave(prevCharId);
        }
      })
      .then((kickedPrevious) => {
        console.info(
          `[socket] connected user=${userId} socket=${socket.id}${socket.data.isGm ? ' [GM]' : ''}${kickedPrevious ? ' (auto-saved & kicked previous session)' : ''}`,
        );
      });

    socket.on('character:list', (ack) => {
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      listCharacters(admin, userId)
        .then((res) => safeAck(ack, res))
        .catch((err: unknown) => {
          console.error('[socket] character:list error:', err);
          safeAck(ack, { ok: false, error: 'เกิดข้อผิดพลาดฝั่งเซิร์ฟเวอร์' });
        });
    });

    socket.on('character:create', (payload, ack) => {
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      createCharacter(admin, userId, payload)
        .then((res) => safeAck(ack, res))
        .catch((err: unknown) => {
          console.error('[socket] character:create error:', err);
          safeAck(ack, { ok: false, error: 'เกิดข้อผิดพลาดขณะสร้างตัวละคร' });
        });
    });

    socket.on('character:delete', (payload, ack) => {
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      deleteCharacter(admin, userId, payload)
        .then((res) => {
          if (res.ok && socket.data.characterId === res.data.characterId) {
            const prevRoom = world.getPlayerRoom(socket.data.characterId);
            world.removePlayer(socket.data.characterId);
            if (prevRoom) void socket.leave(prevRoom);
            socket.data.characterId = null;
          }
          safeAck(ack, res);
        })
        .catch((err: unknown) => {
          console.error('[socket] character:delete error:', err);
          safeAck(ack, { ok: false, error: 'เกิดข้อผิดพลาดขณะลบตัวละคร' });
        });
    });

    socket.on('character:select', (payload, ack) => {
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      selectCharacter(admin, userId, payload, socket.data.isGm)
        .then(async (res) => {
          if (!res.ok) {
            safeAck(ack, res);
            return;
          }
          if (socket.data.characterId && socket.data.characterId !== res.data.selfState.characterId) {
            const oldRoom = await leaveWorldAndSave(socket.data.characterId);
            if (oldRoom) void socket.leave(oldRoom);
          }

          socket.data.characterId = res.data.selfState.characterId;
          const added = world.addPlayer(
            res.data.mapId,
            userId,
            socket.id,
            res.data.selfState,
            res.data.position,
          );
          const room = mapRoomName(added.mapId);
          void socket.join(room);
          socket.emit('self:update', added.selfState);
          io.to(room).emit('world:snapshot', world.buildSnapshot(added.mapId));
          safeAck(ack, { ok: true, data: added.selfState });
        })
        .catch((err: unknown) => {
          console.error('[socket] character:select error:', err);
          safeAck(ack, { ok: false, error: 'เกิดข้อผิดพลาดขณะเข้าสู่ตัวละคร' });
        });
    });

    socket.on('character:deselect', () => {
      const charId = socket.data.characterId;
      socket.data.characterId = null;
      void leaveWorldAndSave(charId).then((oldRoom) => {
        if (oldRoom) void socket.leave(oldRoom);
      });
    });

    socket.on('move:to', (payload: unknown) => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'move')) return;
      const target = parseVec2(payload);
      const currentMapId = world.getPlayerMapId(charId) ?? DEFAULT_MAP_ID;
      if (!target || !antiCheat.isSaneCoordinate(target.x, target.z, currentMapId)) {
        flagTamper(socket, 'move:to out-of-range coordinate');
        return;
      }
      world.setMoveTo(charId, target);
    });

    socket.on('move:dir', (payload: unknown) => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'move')) return;
      const dir = parseMoveDir(payload);
      if (!dir) {
        flagTamper(socket, 'move:dir malformed');
        return;
      }
      world.setMoveDir(charId, dir);
    });

    socket.on('attack:target', (payload: unknown) => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'combat')) return;
      if (!isRecord(payload) || typeof payload['monsterId'] !== 'string') return;
      world.setAttackTarget(charId, payload['monsterId']);
    });

    socket.on('attack:stop', () => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'combat')) return;
      world.stopAttack(charId);
    });

    socket.on('skill:use', (payload: unknown) => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'combat')) return;
      if (!isRecord(payload) || !isSkillId(payload['skillId'])) return;
      const rawTarget = payload['targetId'];
      const targetId = typeof rawTarget === 'string' ? rawTarget : null;
      world.useSkill(charId, payload['skillId'], targetId);
    });

    socket.on('item:use', (payload: unknown) => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'combat')) return;
      if (!isRecord(payload) || !isItemId(payload['itemId'])) return;
      world.useItem(charId, payload['itemId']);
    });

    socket.on('item:equip', (payload: unknown) => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'economy')) return;
      if (
        !isRecord(payload) ||
        !isItemId(payload['itemId']) ||
        typeof payload['equip'] !== 'boolean'
      ) {
        return;
      }
      world.toggleEquip(charId, payload['itemId'], payload['equip']);
    });

    // Phase 6: NPC Shop & Equipment Upgrade (+1..+10)
    socket.on('shop:buy', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ทำรายการถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (
        !isRecord(payload) ||
        !isItemId(payload['itemId']) ||
        typeof payload['quantity'] !== 'number'
      ) {
        flagTamper(socket, 'shop:buy malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลซื้อไอเทมไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.buyItem(charId, payload['itemId'], payload['quantity']));
    });

    socket.on('shop:sell', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ทำรายการถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (
        !isRecord(payload) ||
        !isItemId(payload['itemId']) ||
        typeof payload['quantity'] !== 'number'
      ) {
        flagTamper(socket, 'shop:sell malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลขายไอเทมไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.sellItem(charId, payload['itemId'], payload['quantity']));
    });

    socket.on('shop:sell_junk', (ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ทำรายการถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      safeAck(ack, world.sellAllJunk(charId));
    });

    socket.on('item:upgrade', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ตีบวกถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || !isItemId(payload['itemId'])) {
        flagTamper(socket, 'item:upgrade malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลตีบวกไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.upgradeItem(charId, payload['itemId']));
    });

    socket.on('drop:pickup', (payload: unknown) => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'combat')) return;
      if (!isRecord(payload) || typeof payload['dropId'] !== 'string') return;
      world.pickupDrop(charId, payload['dropId']);
    });

    socket.on('stat:allocate', (payload: unknown) => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'economy')) return;
      if (
        !isRecord(payload) ||
        !isStatKey(payload['stat']) ||
        typeof payload['amount'] !== 'number'
      ) {
        flagTamper(socket, 'stat:allocate malformed');
        return;
      }
      world.allocateStat(charId, payload['stat'], payload['amount']);
    });

    socket.on('dice:roll', (ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ทอยลูกเต๋าถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      safeAck(ack, world.rollChaosDice(charId));
    });

    socket.on('dice:resolve', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำสั่งถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      const choice = isRecord(payload) ? parseAffixChoice(payload['choice']) : null;
      if (!choice) {
        flagTamper(socket, 'dice:resolve invalid choice');
        safeAck(ack, { ok: false, error: 'ตัวเลือก Keep/Replace ไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.resolveChaosDice(charId, choice));
    });

    // Phase 7: Party System
    socket.on('party:create', (ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำสั่งถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      safeAck(ack, world.createParty(charId));
    });

    socket.on('party:invite', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำเชิญถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || typeof payload['targetCharacterId'] !== 'string') {
        flagTamper(socket, 'party:invite malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลผู้เล่นที่เชิญไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.inviteToParty(charId, payload['targetCharacterId']));
    });

    socket.on('party:respond', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำสั่งถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (
        !isRecord(payload) ||
        typeof payload['inviteId'] !== 'string' ||
        typeof payload['accept'] !== 'boolean'
      ) {
        flagTamper(socket, 'party:respond malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลคำเชิญปาร์ตี้ไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.respondPartyInvite(charId, payload['inviteId'], payload['accept']));
    });

    socket.on('party:leave', (ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำสั่งถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      safeAck(ack, world.leaveParty(charId));
    });

    socket.on('party:kick', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำสั่งถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || typeof payload['targetCharacterId'] !== 'string') {
        flagTamper(socket, 'party:kick malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลสมาชิกไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.kickPartyMember(charId, payload['targetCharacterId']));
    });

    // Phase 8: Warp Portals & Skill Tree
    socket.on('warp:use', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'วาร์ปถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || !isWarpPortalId(payload['portalId'])) {
        flagTamper(socket, 'warp:use malformed');
        safeAck(ack, { ok: false, error: 'รหัสประตูวาร์ปไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.warpPlayer(charId, payload['portalId']));
    });

    socket.on('map:travel', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'วาร์ปถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || !isMapId(payload['targetMapId'])) {
        flagTamper(socket, 'map:travel malformed');
        safeAck(ack, { ok: false, error: 'รหัสแผนที่ปลายทางไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.travelToMap(charId, payload['targetMapId']));
    });

    socket.on('skill:upgrade', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'อัปสกิลถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || !isSkillTreeNodeId(payload['nodeId'])) {
        flagTamper(socket, 'skill:upgrade malformed');
        safeAck(ack, { ok: false, error: 'รหัสโหนดสกิลไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.upgradeSkillNode(charId, payload['nodeId']));
    });

    socket.on('hotbar:set', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ตั้งค่าช่องคีย์ลัดถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || typeof payload['slotIndex'] !== 'number') {
        flagTamper(socket, 'hotbar:set malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลช่องคีย์ลัดไม่ถูกต้อง' });
        return;
      }
      const rawSlot = payload['slot'];
      let parsedSlot: HotbarSlot = null;
      if (rawSlot !== null) {
        if (!isRecord(rawSlot)) {
          flagTamper(socket, 'hotbar:set invalid slot');
          safeAck(ack, { ok: false, error: 'รูปแบบช่องคีย์ลัดไม่ถูกต้อง' });
          return;
        }
        if (rawSlot['kind'] === 'skill' && isSkillId(rawSlot['skillId'])) {
          parsedSlot = { kind: 'skill', skillId: rawSlot['skillId'] };
        } else if (rawSlot['kind'] === 'item' && isItemId(rawSlot['itemId'])) {
          parsedSlot = { kind: 'item', itemId: rawSlot['itemId'] };
        } else {
          flagTamper(socket, 'hotbar:set unknown kind');
          safeAck(ack, { ok: false, error: 'สกิลหรือไอเทมที่เลือกไม่ถูกต้อง' });
          return;
        }
      }
      safeAck(ack, world.setHotbarSlot(charId, payload['slotIndex'], parsedSlot));
    });

    socket.on('quest:accept', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำสั่งถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || !isQuestId(payload['questId'])) {
        flagTamper(socket, 'quest:accept malformed');
        safeAck(ack, { ok: false, error: 'รหัสเควสไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.acceptQuest(charId, payload['questId']));
    });

    socket.on('quest:claim', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำสั่งถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || !isQuestId(payload['questId'])) {
        flagTamper(socket, 'quest:claim malformed');
        safeAck(ack, { ok: false, error: 'รหัสเควสไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.claimQuestReward(charId, payload['questId']));
    });

    socket.on('job:advance', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำสั่งถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || !isJobId(payload['targetJob'])) {
        flagTamper(socket, 'job:advance malformed');
        safeAck(ack, { ok: false, error: 'อาชีพเป้าหมายไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.advanceJob(charId, payload['targetJob']));
    });

    socket.on('rift:enter', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (
        !isRecord(payload) ||
        !isRiftTierId(payload['tier']) ||
        (payload['mode'] !== 'solo' && payload['mode'] !== 'party')
      ) {
        flagTamper(socket, 'rift:enter malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลระดับดันเจี้ยนไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.enterRift(charId, payload['tier'], payload['mode']));
    });

    socket.on('rift:leave', (ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      safeAck(ack, world.leaveRift(charId));
    });

    // --- Heartwood Systems: Gathering, Crafting, Mounts, Marketplace & Bank ---
    socket.on('gather:start', (payload: unknown) => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'combat')) return;
      if (!isRecord(payload) || typeof payload['nodeId'] !== 'string') return;
      world.startGather(charId, payload['nodeId']);
    });

    socket.on('craft:item', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || !isCraftRecipeId(payload['recipeId'])) {
        flagTamper(socket, 'craft:item malformed');
        safeAck(ack, { ok: false, error: 'สูตรคราฟต์ไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.craftItem(charId, payload['recipeId']));
    });

    socket.on('mount:toggle', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      let requestedMount: Parameters<typeof world.toggleMount>[1] = undefined;
      if (isRecord(payload) && 'mountId' in payload) {
        const raw = payload['mountId'];
        if (raw === null) requestedMount = null;
        else if (isMountId(raw)) requestedMount = raw;
      }
      safeAck(ack, world.toggleMount(charId, requestedMount));
    });

    socket.on('market:list', (ack) => {
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      void listMarketListings(admin).then((res) => safeAck(ack, res));
    });

    socket.on('market:sell', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (
        !isRecord(payload) ||
        !isItemId(payload['itemId']) ||
        typeof payload['quantity'] !== 'number' ||
        typeof payload['priceGold'] !== 'number'
      ) {
        flagTamper(socket, 'market:sell malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลตั้งขายไม่ถูกต้อง' });
        return;
      }
      const loop = world.getPlayerLoop(charId);
      const player = loop?.getPlayer(charId);
      if (!loop || !player) {
        safeAck(ack, { ok: false, error: 'ไม่พบข้อมูลตัวละคร' });
        return;
      }
      void createMarketListing(
        admin,
        player,
        loop.mapId === DEFAULT_MAP_ID,
        payload['itemId'],
        payload['quantity'],
        payload['priceGold'],
        () => loop.toPersistPayload(player),
        () => loop.toSelfState(player),
      ).then((res) => {
        if (res.ok) socket.emit('self:update', res.data.state);
        safeAck(ack, res);
      });
    });

    socket.on('market:buy', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || typeof payload['listingId'] !== 'string') {
        flagTamper(socket, 'market:buy malformed');
        safeAck(ack, { ok: false, error: 'รหัสรายการขายไม่ถูกต้อง' });
        return;
      }
      const loop = world.getPlayerLoop(charId);
      const player = loop?.getPlayer(charId);
      if (!loop || !player) {
        safeAck(ack, { ok: false, error: 'ไม่พบข้อมูลตัวละคร' });
        return;
      }
      void buyMarketListing(
        admin,
        player,
        loop.mapId === DEFAULT_MAP_ID,
        payload['listingId'],
        (sellerId, netGold, itemName) => world.creditOnlineSeller(sellerId, netGold, itemName),
        () => loop.toPersistPayload(player),
        () => loop.toSelfState(player),
      ).then((res) => {
        if (res.ok) socket.emit('self:update', res.data.state);
        safeAck(ack, res);
      });
    });

    socket.on('market:cancel', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || typeof payload['listingId'] !== 'string') {
        flagTamper(socket, 'market:cancel malformed');
        safeAck(ack, { ok: false, error: 'รหัสรายการขายไม่ถูกต้อง' });
        return;
      }
      const loop = world.getPlayerLoop(charId);
      const player = loop?.getPlayer(charId);
      if (!loop || !player) {
        safeAck(ack, { ok: false, error: 'ไม่พบข้อมูลตัวละคร' });
        return;
      }
      void cancelMarketListing(
        admin,
        player,
        payload['listingId'],
        () => loop.toPersistPayload(player),
        () => loop.toSelfState(player),
      ).then((res) => {
        if (res.ok) socket.emit('self:update', res.data.state);
        safeAck(ack, res);
      });
    });

    socket.on('bank:list', (ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      void listBankItems(admin, charId).then((res) => safeAck(ack, res));
    });

    socket.on('bank:deposit', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (
        !isRecord(payload) ||
        !isItemId(payload['itemId']) ||
        typeof payload['quantity'] !== 'number'
      ) {
        flagTamper(socket, 'bank:deposit malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลฝากไอเทมไม่ถูกต้อง' });
        return;
      }
      const loop = world.getPlayerLoop(charId);
      const player = loop?.getPlayer(charId);
      if (!loop || !player) {
        safeAck(ack, { ok: false, error: 'ไม่พบข้อมูลตัวละคร' });
        return;
      }
      void depositToBank(
        admin,
        player,
        loop.mapId === DEFAULT_MAP_ID,
        payload['itemId'],
        payload['quantity'],
        () => loop.toPersistPayload(player),
        () => loop.toSelfState(player),
      ).then((res) => {
        if (res.ok) socket.emit('self:update', res.data.state);
        safeAck(ack, res);
      });
    });

    socket.on('bank:withdraw', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (
        !isRecord(payload) ||
        !isItemId(payload['itemId']) ||
        typeof payload['quantity'] !== 'number'
      ) {
        flagTamper(socket, 'bank:withdraw malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลถอนไอเทมไม่ถูกต้อง' });
        return;
      }
      const loop = world.getPlayerLoop(charId);
      const player = loop?.getPlayer(charId);
      if (!loop || !player) {
        safeAck(ack, { ok: false, error: 'ไม่พบข้อมูลตัวละคร' });
        return;
      }
      void withdrawFromBank(
        admin,
        player,
        loop.mapId === DEFAULT_MAP_ID,
        payload['itemId'],
        payload['quantity'],
        () => loop.toPersistPayload(player),
        () => loop.toSelfState(player),
      ).then((res) => {
        if (res.ok) socket.emit('self:update', res.data.state);
        safeAck(ack, res);
      });
    });

    // --- Direct Player-to-Player Trade ---
    socket.on('trade:request', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (!isRecord(payload) || typeof payload['targetCharacterId'] !== 'string') {
        flagTamper(socket, 'trade:request malformed');
        safeAck(ack, { ok: false, error: 'รหัสผู้เล่นปลายทางไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.requestTrade(charId, payload['targetCharacterId']));
    });

    socket.on('trade:respond', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (
        !isRecord(payload) ||
        typeof payload['inviteId'] !== 'string' ||
        typeof payload['accept'] !== 'boolean'
      ) {
        flagTamper(socket, 'trade:respond malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลตอบรับการแลกเปลี่ยนไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.respondTradeInvite(charId, payload['inviteId'], payload['accept']));
    });

    socket.on('trade:set_offer', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (
        !isRecord(payload) ||
        !Array.isArray(payload['items']) ||
        typeof payload['gold'] !== 'number'
      ) {
        flagTamper(socket, 'trade:set_offer malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลข้อเสนอแลกเปลี่ยนไม่ถูกต้อง' });
        return;
      }
      const parsedItems: Array<{ itemId: ItemId; quantity: number }> = [];
      for (const raw of payload['items']) {
        if (
          !isRecord(raw) ||
          !isItemId(raw['itemId']) ||
          typeof raw['quantity'] !== 'number'
        ) {
          flagTamper(socket, 'trade:set_offer item malformed');
          safeAck(ack, { ok: false, error: 'รายการไอเทมแลกเปลี่ยนไม่ถูกต้อง' });
          return;
        }
        parsedItems.push({ itemId: raw['itemId'], quantity: raw['quantity'] });
      }
      safeAck(ack, world.setTradeOffer(charId, parsedItems, payload['gold']));
    });

    socket.on('trade:lock', (ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      safeAck(ack, world.lockTradeOffer(charId));
    });

    socket.on('trade:confirm', (ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      safeAck(ack, world.confirmTrade(charId));
    });

    socket.on('trade:cancel', (ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      safeAck(ack, world.cancelTrade(charId));
    });

    // --- Personal Player Stalls (Vending Shops) ---
    socket.on('stall:open', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (
        !isRecord(payload) ||
        typeof payload['title'] !== 'string' ||
        !Array.isArray(payload['items'])
      ) {
        flagTamper(socket, 'stall:open malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลเปิดร้านค้าไม่ถูกต้อง' });
        return;
      }
      const parsedItems: Array<{ itemId: ItemId; quantity: number; priceGold: number }> = [];
      for (const raw of payload['items']) {
        if (
          !isRecord(raw) ||
          !isItemId(raw['itemId']) ||
          typeof raw['quantity'] !== 'number' ||
          typeof raw['priceGold'] !== 'number'
        ) {
          flagTamper(socket, 'stall:open item malformed');
          safeAck(ack, { ok: false, error: 'รายการสินค้าที่ตั้งขายไม่ถูกต้อง' });
          return;
        }
        parsedItems.push({
          itemId: raw['itemId'],
          quantity: raw['quantity'],
          priceGold: raw['priceGold'],
        });
      }
      safeAck(ack, world.openPlayerStall(charId, payload['title'], parsedItems));
    });

    socket.on('stall:close', (ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      safeAck(ack, world.closePlayerStall(charId));
    });

    socket.on('stall:view', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!isRecord(payload) || typeof payload['ownerId'] !== 'string') {
        flagTamper(socket, 'stall:view malformed');
        safeAck(ack, { ok: false, error: 'รหัสร้านค้าไม่ถูกต้อง' });
        return;
      }
      safeAck(ack, world.viewPlayerStall(charId, payload['ownerId']));
    });

    socket.on('stall:buy', (payload: unknown, ack) => {
      const charId = socket.data.characterId;
      if (!charId) {
        safeAck(ack, { ok: false, error: 'ยังไม่เข้าสู่แผนที่' });
        return;
      }
      if (!guardIntent(socket, 'economy')) {
        safeAck(ack, { ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        return;
      }
      if (
        !isRecord(payload) ||
        typeof payload['ownerId'] !== 'string' ||
        typeof payload['slotIndex'] !== 'number' ||
        typeof payload['quantity'] !== 'number'
      ) {
        flagTamper(socket, 'stall:buy malformed');
        safeAck(ack, { ok: false, error: 'ข้อมูลซื้อสินค้าไม่ถูกต้อง' });
        return;
      }
      safeAck(
        ack,
        world.buyFromPlayerStall(
          charId,
          payload['ownerId'],
          payload['slotIndex'],
          payload['quantity'],
        ),
      );
    });

    socket.on('player:respawn', () => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'economy')) return;
      world.respawnPlayer(charId);
    });

    socket.on('chat:send', (payload: unknown) => {
      const charId = socket.data.characterId;
      if (!charId || !guardIntent(socket, 'chat')) return;
      if (!isRecord(payload) || typeof payload['text'] !== 'string') return;

      const trimmed = payload['text'].trim();
      if (trimmed.startsWith('/')) {
        const player = world.getPlayer(charId);
        const mapId = world.getPlayerMapId(charId);
        if (!player || !mapId) return;
        void executeGmCommand(trimmed, player, mapId, {
          world,
          broadcastGlobalAnnounce: (message) => {
            io.emit('world:announce', {
              id: randomUUID(),
              kind: 'system',
              message,
              sentAt: Date.now(),
            });
          },
          kickPlayer: async (target, reason) => {
            const targetSocket = io.sockets.sockets.get(target.socketId);
            if (targetSocket) {
              targetSocket.data.characterId = null;
            }
            await leaveWorldAndSave(target.characterId);
            if (targetSocket) {
              targetSocket.emit('session:kicked', { reason });
              targetSocket.disconnect(true);
            }
          },
          persistBan: (targetUserId, reason) => persistAccountBan(admin, targetUserId, reason),
        }).then((cmdRes) => {
          socket.emit('error:notice', {
            code: cmdRes.ok ? 'invalid_intent' : 'invalid_intent',
            message: cmdRes.feedback,
          });
        });
        return;
      }

      const { room, result } = world.handleChat(charId, payload['text']);
      if (!result.ok || !room) {
        socket.emit('error:notice', {
          code: result.ok ? 'invalid_intent' : result.code,
          message: result.ok ? 'ยังไม่เข้าสู่แผนที่' : result.message,
        });
        return;
      }
      io.to(room).emit('chat:message', result.message);
    });

    socket.on('disconnect', (reason) => {
      const charId = socket.data.characterId;
      socket.data.characterId = null;
      void leaveWorldAndSave(charId);
      antiCheat.clear(socket.id);
      sessions.unregister(userId, socket.id);
      console.info(`[socket] disconnected user=${userId} socket=${socket.id} reason=${reason}`);
    });
  });

  return io;
}
