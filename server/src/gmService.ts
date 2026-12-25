/**
 * GmService (Phase 8): authoritative GM role & ban lookups against Supabase
 * `public.account_roles` (plus optional `GM_USER_IDS` env allowlist), and
 * slash command execution (`/announce`, `/event`, `/spawn`, `/kick`, `/ban`).
 */
import {
  AFFIXES,
  FIELD_EVENTS,
  FIELD_EVENT_IDS,
  ITEMS,
  ITEM_IDS,
  JOBS,
  JOB_IDS,
  MAPS,
  MAP_IDS,
  MAX_BASE_LEVEL,
  MAX_JOB_LEVEL,
  MAX_STAT,
  MAX_UPGRADE_LEVEL,
  MONSTER_IDS,
  MUTATION_TYPES,
  STAT_KEYS,
  clamp,
  isAffixId,
  isFieldEventId,
  isItemId,
  isJobId,
  isMapId,
  isMonsterId,
  isMutationType,
  isStatKey,
} from '@game/shared';
import type { AffixId, ItemId, MapId, MutationType } from '@game/shared';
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
  email: string | null,
  gmUserIds: ReadonlySet<string>,
  gmEmails: ReadonlySet<string>,
): Promise<AccountAccess> {
  const envGm =
    gmUserIds.has(userId.toLowerCase()) ||
    (email !== null && gmEmails.has(email.trim().toLowerCase()));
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
          'คำสั่ง GM: /god | /heal | /job <jobId> | /give <itemId> [จำนวน] [+ตีบวก] | /gold <จำนวน> | /level <base> [job] | /stat <stat|all> <ค่า> | /affix <affixId|legendary> | /tp <mapId> | /spawn <mon> [mut] | /clear | /event <eventId> | /announce <ข้อความ> | /kick <ชื่อ> | /ban <ชื่อ>',
      };

    case '/job': {
      const jobArg = args[0]?.toLowerCase();
      if (!isJobId(jobArg)) {
        return {
          ok: false,
          feedback: `วิธีใช้: /job <${JOB_IDS.join(' | ')}>`,
        };
      }
      const def = JOBS[jobArg];
      deps.world.mutatePlayerAsGm(executor.characterId, (p) => {
        p.job = jobArg;
        p.hotbar = def.defaultHotbar;
        p.skillCooldowns = {};
        p.hp = 999_999;
        p.sp = 999_999;
      });
      return {
        ok: true,
        feedback: `⚔️ เปลี่ยนอาชีพ GM เป็น ${def.name} (${def.nameTh}) [Tier ${def.tier}] พร้อมสลับ Hotbar แล้ว`,
      };
    }

    case '/god': {
      const ok = deps.world.mutatePlayerAsGm(executor.characterId, (p) => {
        p.baseLevel = MAX_BASE_LEVEL;
        p.jobLevel = MAX_JOB_LEVEL;
        p.baseExp = 0;
        p.jobExp = 0;
        p.statusPoints = 999;
        p.skillPoints = 99;
        for (const statKey of STAT_KEYS) {
          p.stats[statKey] = MAX_STAT;
        }
        p.gold = Math.max(p.gold, 999_999);
        p.state = 'idle';
        p.skillCooldowns = {};
        p.chaosAffix = {
          affixId: 'multiverse_avatar',
          tier: 'legendary',
          modifiers: { ...AFFIXES.multiverse_avatar.modifiers },
          rolledAt: new Date().toISOString(),
        };

        const giveOrUpgrade = (itemId: ItemId, qty: number, upgradeLevel: number): void => {
          const def = ITEMS[itemId];
          const existing = p.inventory.find((e) => e.itemId === itemId);
          if (existing) {
            existing.quantity = def.stackable ? Math.min(def.maxStack, Math.max(existing.quantity, qty)) : 1;
            if (def.effect.type === 'equip') {
              existing.upgradeLevel = Math.max(existing.upgradeLevel, upgradeLevel);
            }
          } else {
            p.inventory.push({
              itemId,
              quantity: def.stackable ? Math.min(def.maxStack, qty) : 1,
              equipped: false,
              upgradeLevel: def.effect.type === 'equip' ? upgradeLevel : 0,
            });
          }
        };

        giveOrUpgrade('red_potion', 50, 0);
        giveOrUpgrade('energy_drink', 50, 0);
        giveOrUpgrade('chaos_dice', 50, 0);
        giveOrUpgrade('laser_katana', 1, 10);
        giveOrUpgrade('plasma_staff', 1, 10);
        giveOrUpgrade('neon_blaster', 1, 10);
        giveOrUpgrade('shadow_katar', 1, 10);
        giveOrUpgrade('holy_mace', 1, 10);
        giveOrUpgrade('aegis_buckler', 1, 10);
        giveOrUpgrade('shadow_wakizashi', 1, 10);
        giveOrUpgrade('arcane_grimoire', 1, 10);
        giveOrUpgrade('iron_kabuto', 1, 10);
        giveOrUpgrade('neon_visor', 1, 10);
        giveOrUpgrade('samurai_armor', 1, 10);
        giveOrUpgrade('cyber_cloak', 1, 10);
        giveOrUpgrade('power_gauntlets', 1, 10);
        giveOrUpgrade('cyber_gloves', 1, 10);
        giveOrUpgrade('ronin_hakama', 1, 10);
        giveOrUpgrade('tech_greaves', 1, 10);
        giveOrUpgrade('wind_boots', 1, 10);
        giveOrUpgrade('hover_boots', 1, 10);
        giveOrUpgrade('crimson_ring', 1, 10);
        giveOrUpgrade('cyber_amulet', 1, 10);
        giveOrUpgrade('cursed_talisman', 1, 10);
        p.hp = 999_999;
        p.sp = 999_999;
      });
      return ok
        ? {
            ok: true,
            feedback:
              '⚡ เปิดโหมด GM เทพ! LV.99/50, Status 99 ทุกค่า, 999,999 G, Multiverse Avatar + อุปกรณ์ +10 ครบชุด!',
          }
        : { ok: false, feedback: 'ไม่สามารถเปิดโหมดเทพได้' };
    }

    case '/heal': {
      const ok = deps.world.mutatePlayerAsGm(executor.characterId, (p) => {
        p.state = 'idle';
        p.hp = 999_999;
        p.sp = 999_999;
        p.skillCooldowns = {};
      });
      return ok
        ? { ok: true, feedback: '❤️ ฟื้นฟู HP/SP เต็ม 100% และล้างคูลดาวน์สกิลทั้งหมดแล้ว' }
        : { ok: false, feedback: 'ไม่สามารถฟื้นฟูได้' };
    }

    case '/gold': {
      const amount = Number.parseInt(args[0] ?? '', 10);
      if (!Number.isInteger(amount) || amount < 1 || amount > 999_999_999) {
        return { ok: false, feedback: 'วิธีใช้: /gold <จำนวน 1..999999999>' };
      }
      deps.world.mutatePlayerAsGm(executor.characterId, (p) => {
        p.gold = Math.min(999_999_999, p.gold + amount);
      });
      return { ok: true, feedback: `💰 เสก +${amount.toLocaleString()} Gold เข้ากระเป๋าแล้ว` };
    }

    case '/give': {
      const itemArg = args[0]?.toLowerCase();
      if (!isItemId(itemArg)) {
        return {
          ok: false,
          feedback: `วิธีใช้: /give <${ITEM_IDS.join(' | ')}> [จำนวน] [+ตีบวก 0..10]`,
        };
      }
      const def = ITEMS[itemArg];
      const rawQty = args[1] !== undefined ? Number.parseInt(args[1], 10) : 1;
      const qty = Number.isInteger(rawQty) ? clamp(rawQty, 1, def.maxStack) : 1;
      const rawUpgrade = args[2] !== undefined ? Number.parseInt(args[2].replace('+', ''), 10) : 0;
      const upgradeLv =
        def.effect.type === 'equip' && Number.isInteger(rawUpgrade)
          ? clamp(rawUpgrade, 0, MAX_UPGRADE_LEVEL)
          : 0;

      deps.world.mutatePlayerAsGm(executor.characterId, (p) => {
        const existing = p.inventory.find((e) => e.itemId === itemArg);
        if (existing) {
          existing.quantity = def.stackable ? Math.min(def.maxStack, existing.quantity + qty) : 1;
          if (def.effect.type === 'equip' && upgradeLv > 0) {
            existing.upgradeLevel = upgradeLv;
          }
        } else {
          p.inventory.push({
            itemId: itemArg,
            quantity: def.stackable ? qty : 1,
            equipped: false,
            upgradeLevel: upgradeLv,
          });
        }
      });
      const plusTag = upgradeLv > 0 ? ` +${upgradeLv}` : '';
      return {
        ok: true,
        feedback: `🎁 เสกไอเทม ${def.name}${plusTag} (${def.nameTh}) ×${def.stackable ? qty : 1} เข้ากระเป๋าแล้ว`,
      };
    }

    case '/level': {
      const baseLv = Number.parseInt(args[0] ?? '', 10);
      const jobLv = args[1] !== undefined ? Number.parseInt(args[1], 10) : executor.jobLevel;
      if (!Number.isInteger(baseLv) || baseLv < 1 || baseLv > MAX_BASE_LEVEL) {
        return { ok: false, feedback: `วิธีใช้: /level <1..${MAX_BASE_LEVEL}> [jobLv 1..${MAX_JOB_LEVEL}]` };
      }
      const clampedJob = Number.isInteger(jobLv) ? clamp(jobLv, 1, MAX_JOB_LEVEL) : executor.jobLevel;
      deps.world.mutatePlayerAsGm(executor.characterId, (p) => {
        p.baseLevel = baseLv;
        p.jobLevel = clampedJob;
        p.baseExp = 0;
        p.jobExp = 0;
        p.statusPoints = Math.max(p.statusPoints, 200);
        p.skillPoints = Math.max(p.skillPoints, 20);
        p.hp = 999_999;
        p.sp = 999_999;
      });
      return {
        ok: true,
        feedback: `✨ ปรับระดับตัวละครเป็น Base LV.${baseLv} / Job LV.${clampedJob} เรียบร้อย`,
      };
    }

    case '/stat': {
      const targetStat = args[0]?.toLowerCase();
      const val = Number.parseInt(args[1] ?? '', 10);
      if (!Number.isInteger(val) || val < 1 || val > MAX_STAT) {
        return { ok: false, feedback: `วิธีใช้: /stat <str|agi|vit|int|dex|luk|all> <1..${MAX_STAT}>` };
      }
      if (targetStat === 'all') {
        deps.world.mutatePlayerAsGm(executor.characterId, (p) => {
          for (const key of STAT_KEYS) p.stats[key] = val;
          p.hp = 999_999;
          p.sp = 999_999;
        });
        return { ok: true, feedback: `💪 ปรับ Status ทั้ง 6 ค่าเป็น ${val} แล้ว` };
      }
      if (!isStatKey(targetStat)) {
        return { ok: false, feedback: `วิธีใช้: /stat <str|agi|vit|int|dex|luk|all> <1..${MAX_STAT}>` };
      }
      deps.world.mutatePlayerAsGm(executor.characterId, (p) => {
        p.stats[targetStat] = val;
      });
      return { ok: true, feedback: `💪 ปรับ ${targetStat.toUpperCase()} เป็น ${val} แล้ว` };
    }

    case '/affix': {
      const arg = args[0]?.toLowerCase();
      const resolvedId: AffixId | null =
        arg === 'legendary' ? 'multiverse_avatar' : isAffixId(arg) ? arg : null;
      if (!resolvedId) {
        return {
          ok: false,
          feedback: 'วิธีใช้: /affix <legendary | multiverse_avatar | chaos_singularity | midas_rift>',
        };
      }
      const def = AFFIXES[resolvedId];
      deps.world.mutatePlayerAsGm(executor.characterId, (p) => {
        p.chaosAffix = {
          affixId: resolvedId,
          tier: def.tier,
          modifiers: { ...def.modifiers },
          rolledAt: new Date().toISOString(),
        };
        p.pendingAffix = null;
      });
      return { ok: true, feedback: `🎲 ติดตั้ง Chaos Affix: ${def.name} (${def.nameTh}) แล้ว` };
    }

    case '/tp': {
      const mapArg = args[0]?.toLowerCase();
      if (!isMapId(mapArg)) {
        return { ok: false, feedback: `วิธีใช้: /tp <${MAP_IDS.join(' | ')}>` };
      }
      const res = deps.world.gmTeleportPlayer(executor.characterId, mapArg);
      if (!res.ok) return { ok: false, feedback: res.error };
      return { ok: true, feedback: `🌀 วาร์ปไปยัง ${MAPS[mapArg].name} แล้ว` };
    }

    case '/clear': {
      const removed = deps.world.clearGmSpawns(executorMapId);
      return { ok: true, feedback: `🧹 ล้างมอนสเตอร์ที่ GM เสกเสริมออกแล้ว ${removed} ตัว` };
    }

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
