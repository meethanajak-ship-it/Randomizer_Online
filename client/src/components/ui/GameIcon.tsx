import type { ReactElement } from 'react';
import { ITEMS } from '@game/shared';
import type { ItemId, MountId, SkillId } from '@game/shared';

export type GameIconKind = 'item' | 'skill' | 'mount';

interface GameIconProps {
  readonly kind: GameIconKind;
  readonly id: ItemId | SkillId | MountId;
  readonly size?: number;
  readonly className?: string;
}

/**
 * Optional drop-in PNG icon override map (Art Pass).
 * Example: `{ laser_katana: '/assets/icons/laser_katana.png' }`
 */
const CUSTOM_ICON_PATHS: Readonly<Partial<Record<string, string>>> = {};

interface PixelArtSpec {
  readonly bg: string;
  readonly primary: string;
  readonly accent: string;
  readonly shape:
    | 'potion'
    | 'flask'
    | 'food'
    | 'blade'
    | 'gun'
    | 'staff'
    | 'dagger'
    | 'shield'
    | 'helm'
    | 'armor'
    | 'gloves'
    | 'legs'
    | 'boots'
    | 'ring'
    | 'dice'
    | 'ore'
    | 'wood'
    | 'herb'
    | 'chip'
    | 'orb'
    | 'slash'
    | 'bolt'
    | 'meteor'
    | 'heal'
    | 'holy'
    | 'mount';
}

function getItemSpec(itemId: ItemId): PixelArtSpec {
  switch (itemId) {
    case 'red_potion':
      return { bg: '#2a0c16', primary: '#ef4444', accent: '#fecaca', shape: 'potion' };
    case 'hi_potion':
      return { bg: '#320b18', primary: '#f43f5e', accent: '#fde047', shape: 'potion' };
    case 'mega_potion':
      return { bg: '#3b0b24', primary: '#ec4899', accent: '#ffffff', shape: 'flask' };
    case 'energy_drink':
      return { bg: '#092238', primary: '#38bdf8', accent: '#bae6fd', shape: 'flask' };
    case 'mana_serum':
      return { bg: '#15103d', primary: '#6366f1', accent: '#38f6ff', shape: 'flask' };
    case 'cyber_ramen':
      return { bg: '#2c1808', primary: '#f59e0b', accent: '#fef08a', shape: 'food' };
    case 'sakura_mochi':
      return { bg: '#311127', primary: '#f472b6', accent: '#fce7f3', shape: 'food' };
    case 'multiverse_elixir':
      return { bg: '#29143d', primary: '#d946ef', accent: '#fde047', shape: 'flask' };
    case 'chaos_dice':
      return { bg: '#2d0c42', primary: '#d946ef', accent: '#38f6ff', shape: 'dice' };
    case 'slime_core':
      return { bg: '#08291d', primary: '#34d399', accent: '#d1fae5', shape: 'orb' };
    case 'cyber_chip':
      return { bg: '#082532', primary: '#06b6d4', accent: '#fde047', shape: 'chip' };
    case 'oak_log':
    case 'sakura_log':
      return { bg: '#29170b', primary: '#b45309', accent: itemId === 'sakura_log' ? '#f9a8d4' : '#fde68a', shape: 'wood' };
    case 'iron_ore':
    case 'hell_ore_chunk':
    case 'cyber_crystal_ore':
      return {
        bg: '#161f2e',
        primary: itemId === 'hell_ore_chunk' ? '#ef4444' : itemId === 'cyber_crystal_ore' ? '#38f6ff' : '#94a3b8',
        accent: '#ffffff',
        shape: 'ore',
      };
    case 'moon_herb_leaf':
      return { bg: '#0a291a', primary: '#22c55e', accent: '#bbf7d0', shape: 'herb' };
    case 'mount_forest_steed':
    case 'mount_shadow_wolf':
    case 'mount_cyber_hoverbike':
      return {
        bg: '#141d30',
        primary: itemId === 'mount_cyber_hoverbike' ? '#38f6ff' : itemId === 'mount_shadow_wolf' ? '#a855f7' : '#d97706',
        accent: '#fde047',
        shape: 'mount',
      };
    default: {
      const def = ITEMS[itemId];
      if (def.effect.type !== 'equip') {
        return { bg: '#162033', primary: '#94a3b8', accent: '#e2e8f0', shape: 'orb' };
      }
      const price = def.buyPrice ?? def.sellPrice * 2;
      const isHighTier = price >= 2500;
      const primary = isHighTier ? '#f59e0b' : price >= 700 ? '#38bdf8' : '#cbd5e1';
      const accent = isHighTier ? '#fef08a' : '#38f6ff';
      switch (def.effect.slot) {
        case 'main_hand':
          if (itemId.includes('pistol') || itemId.includes('blaster') || itemId.includes('gun') || itemId.includes('bow')) {
            return { bg: '#0c2336', primary: '#22d3ee', accent: '#fde047', shape: 'gun' };
          }
          if (itemId.includes('wand') || itemId.includes('staff') || itemId.includes('mace')) {
            return { bg: '#24103a', primary: '#c084fc', accent: '#fde047', shape: 'staff' };
          }
          if (itemId.includes('dagger') || itemId.includes('katar') || itemId.includes('knuckle')) {
            return { bg: '#26112d', primary: '#a855f7', accent: '#f43f5e', shape: 'dagger' };
          }
          return { bg: '#2b1019', primary: '#f43f5e', accent: '#fde047', shape: 'blade' };
        case 'off_hand':
          return { bg: '#102438', primary, accent, shape: 'shield' };
        case 'head':
          return { bg: '#1d1c36', primary, accent, shape: 'helm' };
        case 'body':
          return { bg: '#162436', primary, accent, shape: 'armor' };
        case 'gloves':
          return { bg: '#241c14', primary, accent, shape: 'gloves' };
        case 'legs':
          return { bg: '#131d2e', primary, accent, shape: 'legs' };
        case 'boots':
          return { bg: '#241912', primary, accent, shape: 'boots' };
        case 'accessory':
          return { bg: '#291233', primary: '#e879f9', accent: '#fde047', shape: 'ring' };
      }
    }
  }
}

function getSkillSpec(skillId: SkillId): PixelArtSpec {
  if (
    skillId === 'nano_heal' ||
    skillId === 'divine_heal' ||
    skillId === 'bushido_guard' ||
    skillId === 'stim_pack' ||
    skillId === 'data_barrier' ||
    skillId === 'blessing_surge' ||
    skillId === 'sanctuary_pulse'
  ) {
    return { bg: '#092920', primary: '#34d399', accent: '#fef08a', shape: 'heal' };
  }
  if (
    skillId === 'meteor_storm' ||
    skillId === 'astral_collapse' ||
    skillId === 'chaos_meteor' ||
    skillId === 'dragon_breath' ||
    skillId === 'reality_break'
  ) {
    return { bg: '#32101a', primary: '#f97316', accent: '#fde047', shape: 'meteor' };
  }
  if (
    skillId === 'plasma_bolt' ||
    skillId === 'glitch_chain' ||
    skillId === 'nova_pulse' ||
    skillId === 'chaos_wave'
  ) {
    return { bg: '#210e3b', primary: '#d946ef', accent: '#38f6ff', shape: 'bolt' };
  }
  if (skillId === 'holy_light' || skillId === 'magnus_wave' || skillId === 'judex_nova') {
    return { bg: '#2e2208', primary: '#fbbf24', accent: '#ffffff', shape: 'holy' };
  }
  if (
    skillId === 'rapid_shot' ||
    skillId === 'rail_snipe' ||
    skillId === 'plasma_grenade' ||
    skillId === 'arrow_storm' ||
    skillId === 'orbital_barrage'
  ) {
    return { bg: '#0a2538', primary: '#22d3ee', accent: '#fde047', shape: 'gun' };
  }
  return { bg: '#2d0e1a', primary: '#fb7185', accent: '#fde047', shape: 'slash' };
}

function renderPixelGlyph(spec: PixelArtSpec): ReactElement {
  const { primary: p, accent: a } = spec;
  switch (spec.shape) {
    case 'potion':
      return (
        <>
          <rect x="6" y="2" width="4" height="2" fill="#d4a652" />
          <rect x="7" y="4" width="2" height="2" fill="#cbd5e1" />
          <rect x="4" y="6" width="8" height="7" fill={p} />
          <rect x="5" y="13" width="6" height="1" fill={p} />
          <rect x="5" y="7" width="2" height="3" fill={a} />
        </>
      );
    case 'flask':
      return (
        <>
          <rect x="6" y="2" width="4" height="2" fill="#e2e8f0" />
          <rect x="5" y="4" width="6" height="9" fill={p} />
          <rect x="6" y="6" width="2" height="4" fill={a} />
          <rect x="4" y="12" width="8" height="2" fill={p} />
        </>
      );
    case 'food':
      return (
        <>
          <rect x="3" y="8" width="10" height="5" fill={p} />
          <rect x="5" y="13" width="6" height="1" fill="#d4a652" />
          <rect x="4" y="6" width="8" height="2" fill={a} />
          <rect x="5" y="3" width="1" height="2" fill="#ffffff" />
          <rect x="10" y="3" width="1" height="2" fill="#ffffff" />
        </>
      );
    case 'blade':
      return (
        <>
          <rect x="11" y="2" width="3" height="2" fill={a} />
          <rect x="9" y="4" width="3" height="3" fill={p} />
          <rect x="7" y="6" width="3" height="3" fill={p} />
          <rect x="5" y="8" width="3" height="3" fill={a} />
          <rect x="3" y="9" width="4" height="2" fill="#d4a652" />
          <rect x="2" y="11" width="3" height="3" fill="#78350f" />
        </>
      );
    case 'dagger':
      return (
        <>
          <rect x="10" y="3" width="3" height="2" fill={a} />
          <rect x="8" y="5" width="3" height="3" fill={p} />
          <rect x="6" y="7" width="3" height="3" fill={p} />
          <rect x="4" y="9" width="3" height="2" fill="#d4a652" />
          <rect x="3" y="11" width="2" height="2" fill="#64748b" />
        </>
      );
    case 'gun':
      return (
        <>
          <rect x="3" y="5" width="10" height="3" fill={p} />
          <rect x="11" y="6" width="3" height="1" fill={a} />
          <rect x="4" y="8" width="3" height="5" fill="#475569" />
          <rect x="7" y="8" width="2" height="2" fill={a} />
        </>
      );
    case 'staff':
      return (
        <>
          <rect x="9" y="2" width="4" height="4" fill={a} />
          <rect x="10" y="3" width="2" height="2" fill={p} />
          <rect x="8" y="6" width="2" height="2" fill="#d4a652" />
          <rect x="6" y="8" width="2" height="2" fill="#92400e" />
          <rect x="4" y="10" width="2" height="2" fill="#92400e" />
          <rect x="2" y="12" width="2" height="2" fill="#78350f" />
        </>
      );
    case 'shield':
      return (
        <>
          <rect x="3" y="3" width="10" height="7" fill={p} />
          <rect x="4" y="10" width="8" height="2" fill={p} />
          <rect x="6" y="12" width="4" height="2" fill={p} />
          <rect x="7" y="4" width="2" height="8" fill={a} />
          <rect x="4" y="6" width="8" height="2" fill={a} />
        </>
      );
    case 'helm':
      return (
        <>
          <rect x="4" y="3" width="8" height="8" fill={p} />
          <rect x="3" y="7" width="10" height="4" fill={p} />
          <rect x="5" y="7" width="6" height="2" fill="#0f172a" />
          <rect x="6" y="7" width="4" height="1" fill={a} />
          <rect x="7" y="2" width="2" height="2" fill={a} />
        </>
      );
    case 'armor':
      return (
        <>
          <rect x="3" y="3" width="10" height="4" fill={p} />
          <rect x="5" y="7" width="6" height="6" fill={p} />
          <rect x="7" y="4" width="2" height="8" fill={a} />
          <rect x="4" y="3" width="2" height="2" fill={a} />
          <rect x="10" y="3" width="2" height="2" fill={a} />
        </>
      );
    case 'gloves':
      return (
        <>
          <rect x="4" y="4" width="8" height="6" fill={p} />
          <rect x="3" y="6" width="2" height="4" fill={p} />
          <rect x="5" y="10" width="6" height="3" fill={a} />
        </>
      );
    case 'legs':
      return (
        <>
          <rect x="4" y="3" width="8" height="3" fill={a} />
          <rect x="4" y="6" width="3" height="8" fill={p} />
          <rect x="9" y="6" width="3" height="8" fill={p} />
        </>
      );
    case 'boots':
      return (
        <>
          <rect x="5" y="3" width="4" height="7" fill={p} />
          <rect x="5" y="10" width="8" height="3" fill={p} />
          <rect x="5" y="4" width="4" height="2" fill={a} />
        </>
      );
    case 'ring':
      return (
        <>
          <rect x="5" y="6" width="6" height="6" fill={p} />
          <rect x="7" y="8" width="2" height="2" fill="#0f172a" />
          <rect x="6" y="3" width="4" height="3" fill={a} />
        </>
      );
    case 'dice':
      return (
        <>
          <rect x="3" y="3" width="10" height="10" fill={p} />
          <rect x="4" y="4" width="8" height="8" fill="#1e1033" />
          <rect x="5" y="5" width="2" height="2" fill={a} />
          <rect x="9" y="5" width="2" height="2" fill={a} />
          <rect x="7" y="7" width="2" height="2" fill="#fde047" />
          <rect x="5" y="9" width="2" height="2" fill={a} />
          <rect x="9" y="9" width="2" height="2" fill={a} />
        </>
      );
    case 'ore':
      return (
        <>
          <rect x="4" y="5" width="8" height="7" fill="#475569" />
          <rect x="5" y="4" width="6" height="2" fill={p} />
          <rect x="6" y="6" width="3" height="3" fill={p} />
          <rect x="9" y="8" width="2" height="2" fill={a} />
        </>
      );
    case 'wood':
      return (
        <>
          <rect x="3" y="5" width="10" height="6" fill={p} />
          <rect x="3" y="6" width="2" height="4" fill={a} />
          <rect x="6" y="7" width="5" height="1" fill="#451a03" />
        </>
      );
    case 'herb':
      return (
        <>
          <rect x="7" y="4" width="2" height="9" fill={p} />
          <rect x="4" y="6" width="3" height="3" fill={p} />
          <rect x="9" y="5" width="3" height="3" fill={a} />
        </>
      );
    case 'chip':
      return (
        <>
          <rect x="4" y="4" width="8" height="8" fill={p} />
          <rect x="6" y="6" width="4" height="4" fill={a} />
          <rect x="2" y="6" width="2" height="1" fill="#94a3b8" />
          <rect x="2" y="9" width="2" height="1" fill="#94a3b8" />
          <rect x="12" y="6" width="2" height="1" fill="#94a3b8" />
          <rect x="12" y="9" width="2" height="1" fill="#94a3b8" />
        </>
      );
    case 'slash':
      return (
        <>
          <rect x="3" y="10" width="3" height="3" fill={p} />
          <rect x="5" y="8" width="4" height="3" fill={p} />
          <rect x="8" y="5" width="4" height="3" fill={a} />
          <rect x="10" y="3" width="3" height="3" fill="#ffffff" />
        </>
      );
    case 'bolt':
      return (
        <>
          <rect x="8" y="2" width="4" height="3" fill={a} />
          <rect x="6" y="5" width="4" height="3" fill={p} />
          <rect x="7" y="8" width="4" height="3" fill={a} />
          <rect x="5" y="11" width="4" height="3" fill={p} />
        </>
      );
    case 'meteor':
      return (
        <>
          <rect x="10" y="2" width="3" height="3" fill={a} />
          <rect x="7" y="4" width="4" height="4" fill={p} />
          <rect x="4" y="7" width="6" height="6" fill={p} />
          <rect x="5" y="8" width="3" height="3" fill={a} />
        </>
      );
    case 'heal':
      return (
        <>
          <rect x="6" y="3" width="4" height="10" fill={p} />
          <rect x="3" y="6" width="10" height="4" fill={p} />
          <rect x="7" y="5" width="2" height="6" fill={a} />
        </>
      );
    case 'holy':
      return (
        <>
          <rect x="7" y="2" width="2" height="12" fill={a} />
          <rect x="3" y="6" width="10" height="2" fill={a} />
          <rect x="6" y="5" width="4" height="4" fill={p} />
        </>
      );
    case 'mount':
      return (
        <>
          <rect x="4" y="6" width="8" height="4" fill={p} />
          <rect x="10" y="4" width="3" height="3" fill={a} />
          <rect x="4" y="10" width="2" height="3" fill={p} />
          <rect x="10" y="10" width="2" height="3" fill={p} />
        </>
      );
    default:
      return (
        <>
          <rect x="4" y="4" width="8" height="8" fill={p} />
          <rect x="6" y="6" width="3" height="3" fill={a} />
        </>
      );
  }
}

/**
 * Unified Icon Gateway (`GameIcon.tsx`):
 * Renders pixel-crisp 16x16 icons with [image-rendering:pixelated] across all
 * HUD, Hotbar, Inventory, Shop, Trade, and Craft screens, supporting drop-in PNG overrides.
 */
export function GameIcon({ kind, id, size = 24, className = '' }: GameIconProps) {
  const customSrc = CUSTOM_ICON_PATHS[id];
  if (customSrc) {
    return (
      <img
        src={customSrc}
        alt={id}
        width={size}
        height={size}
        draggable={false}
        className={`pixelated object-contain select-none ${className}`}
      />
    );
  }

  const spec: PixelArtSpec =
    kind === 'item'
      ? getItemSpec(id as ItemId)
      : kind === 'skill'
        ? getSkillSpec(id as SkillId)
        : (() => {
            const mId = id as MountId;
            return {
              bg: '#141d30',
              primary:
                mId === 'cyber_hoverbike'
                  ? '#38f6ff'
                  : mId === 'shadow_wolf_mount'
                    ? '#a855f7'
                    : '#d97706',
              accent: '#fde047',
              shape: 'mount' as const,
            };
          })();

  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={`pixelated shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      <rect x="0" y="0" width="16" height="16" rx="2" fill={spec.bg} />
      {renderPixelGlyph(spec)}
    </svg>
  );
}
