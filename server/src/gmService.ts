/**
 * GmService (Phase 8): authoritative GM role & ban lookups against Supabase
 * `public.account_roles` (plus optional `GM_USER_IDS` env allowlist), and
 * slash command execution (`/announce`, `/event`, `/spawn`, `/kick`, `/ban`).
 */
import {
  FIELD_EVENTS,
  FIELD_EVENT_IDS,
  MONSTER_IDS,
  MUTATION_TYPES,
  isFieldEventId,
  isMonsterId,
  isMutationType,
} from '@game/shared';
import type { MapId, MutationType } from '@game/shared';
import type { SupabaseAdmin } from './supabase.js';
import type { WorldManager } from './worldManager.js';
import type { WorldPlayer } from './worldTypes.js';

export interface AccountAccess {
  readonly isGm: boolean;
  readonly isBanned: boolean;
  readonly banReason: string | null;
}

interface AccountRoleRow {
  role: string;
  is_banned: boolean;
  ban_reason: string | null;
}

export interface GmCommandDeps {
  readonly world: WorldManager;
  readonly broadcastGlobalAnnounce: (message: string) => void;
  readonly kickPlayer: (
    target: WorldPlayer,
    reason: 'banned' | 'server_shutdown',
  ) => Promise<void>;
  readonly persistBan: (userId: string, reason: string) => Promise<boolean>;
}

export interface GmCommandResult {
  readonly ok: boolean;
  readonly feedback: string;
}

export async function loadAccountAccess(
  admin: SupabaseAdmin,
  userId: string,
  gmUserIds: ReadonlySet<string>,
): Promise<AccountAccess> {
  const envGm = gmUserIds.has(userId.toLowerCase());
  const { data, error } = await admin
    .from('account_roles')
    .select('role, is_banned, ban_reason')
    .eq('user_id', userId)
    .maybeSingle<AccountRoleRow>();

  if (error) {
    // Graceful fallback if Phase 8 SQL migration has not been run yet
    console.warn('[gmService] account_roles lookup skipped:', error.message);
    return { isGm: envGm, isBanned: false, banReason: null };
  }

  return {
    isGm: envGm || data?.role === 'gm',
    isBanned: data?.is_banned === true,
    banReason: data?.ban_reason ?? null,
  };
}

export async function persistAccountBan(
  admin: SupabaseAdmin,
  userId: string,
  reason: string,
): Promise<boolean> {
  const { error } = await admin.from('account_roles').upsert(
    {
      user_id: userId,
      role: 'player',
      is_banned: true,
      ban_reason: reason.slice(0, 200),
      banned_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );

  if (error) {
    console.error(`[gmService] persistAccountBan(${userId}) failed:`, error.message);
    return false;
  }
  return true;
}

export async function executeGmCommand(
  rawText: string,
  executor: WorldPlayer,
  executorMapId: MapId,
  deps: GmCommandDeps,
): Promise<GmCommandResult> {
  if (!executor.isGm) {
    return { ok: false, feedback: 'คุณไม่มีสิทธิ์ GM ในการใช้คำสั่งระบบ' };
  }

  const trimmed = rawText.trim();
  const parts = trimmed.split(/\s+/);
  const cmd = (parts[0] ?? '').toLowerCase();
  const args = parts.slice(1);

  switch (cmd) {
    case '/help':
      return {
        ok: true,
        feedback:
          'คำสั่ง GM: /announce <ข้อความ> | /event <eventId> | /spawn <monsterId> [mutation] | /kick <ชื่อ> | /ban <ชื่อ> [เหตุผล]',
      };

    case '/announce': {
      const msg = trimmed.slice(cmd.length).trim();
      if (!msg) {
        return { ok: false, feedback: 'วิธีใช้: /announce <ข้อความประกาศทั้งเซิร์ฟเวอร์>' };
      }
      deps.broadcastGlobalAnnounce(`📢 [GM ${executor.name}] ${msg}`);
      return { ok: true, feedback: 'ส่งประกาศทั้งเซิร์ฟเวอร์เรียบร้อยแล้ว' };
    }

    case '/event': {
      const eventArg = args[0]?.toLowerCase();
      if (!isFieldEventId(eventArg)) {
        return {
          ok: false,
          feedback: `วิธีใช้: /event <${FIELD_EVENT_IDS.join(' | ')}>`,
        };
      }
      deps.world.forceFieldEvent(executorMapId, eventArg);
      const def = FIELD_EVENTS[eventArg];
      return {
        ok: true,
        feedback: `เปลี่ยน Chaos Field ของแมปนี้เป็น ${def.name} (${def.nameTh}) แล้ว`,
      };
    }

    case '/spawn': {
      const monArg = args[0]?.toLowerCase();
      const mutArg = args[1]?.toLowerCase();
      if (!isMonsterId(monArg)) {
        return {
          ok: false,
          feedback: `วิธีใช้: /spawn <${MONSTER_IDS.join(' | ')}> [${MUTATION_TYPES.join('|')}]`,
        };
      }
      let mutation: MutationType = 'none';
      if (mutArg !== undefined) {
        if (!isMutationType(mutArg)) {
          return {
            ok: false,
            feedback: `Mutation ไม่ถูกต้อง เลือกได้: ${MUTATION_TYPES.join(', ')}`,
          };
        }
        mutation = mutArg;
      }
      const res = deps.world.spawnGmMonster(executorMapId, monArg, mutation, {
        x: executor.x,
        z: executor.z,
      });
      if (!res.ok) return { ok: false, feedback: res.error };
      return { ok: true, feedback: `เสกมอนสเตอร์ ${res.data.label} ใกล้ตำแหน่งของคุณแล้ว` };
    }

    case '/kick': {
      const targetName = args[0];
      if (!targetName) {
        return { ok: false, feedback: 'วิธีใช้: /kick <ชื่อตัวละคร>' };
      }
      const found = deps.world.findPlayerByName(targetName);
      if (!found) {
        return { ok: false, feedback: `ไม่พบผู้เล่นชื่อ "${targetName}" ที่กำลังออนไลน์อยู่` };
      }
      if (found.player.characterId === executor.characterId) {
        return { ok: false, feedback: 'ไม่สามารถเตะตัวเองได้' };
      }
      await deps.kickPlayer(found.player, 'server_shutdown');
      return { ok: true, feedback: `Auto-Save และเตะ ${found.player.name} ออกจากเซิร์ฟเวอร์แล้ว` };
    }

    case '/ban': {
      const targetName = args[0];
      if (!targetName) {
        return { ok: false, feedback: 'วิธีใช้: /ban <ชื่อตัวละคร> [เหตุผล]' };
      }
      const found = deps.world.findPlayerByName(targetName);
      if (!found) {
        return { ok: false, feedback: `ไม่พบผู้เล่นชื่อ "${targetName}" ที่กำลังออนไลน์อยู่` };
      }
      if (found.player.characterId === executor.characterId) {
        return { ok: false, feedback: 'ไม่สามารถแบนบัญชีของตัวเองได้' };
      }
      const reason = args.slice(1).join(' ').trim() || `Banned by GM ${executor.name}`;
      const saved = await deps.persistBan(found.player.userId, reason);
      await deps.kickPlayer(found.player, 'banned');
      return {
        ok: true,
        feedback: saved
          ? `แบนบัญชีของ ${found.player.name} ถาวรและตัดการเชื่อมต่อแล้ว (${reason})`
          : `ตัดการเชื่อมต่อ ${found.player.name} แล้ว (ไม่สามารถเขียนตาราง account_roles ได้ กรุณาตรวจ schema.sql)`,
      };
    }

    default:
      return {
        ok: false,
        feedback: `ไม่รู้จักคำสั่ง "${cmd}" — พิมพ์ /help เพื่อดูคำสั่ง GM ทั้งหมด`,
      };
  }
}
