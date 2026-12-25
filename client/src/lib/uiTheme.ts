/**
 * Dynamic Scene-Synced UI Theme Helpers & Rarity Classification for RANDOMIZER ONLINE.
 * Consumed by GameWorldScreen (data-time / data-field-event / data-ui-fx attributes)
 * and Unified UI primitives (RpgPanel, RpgBar, RarityFrame, GameIcon).
 */
import { ITEMS } from '@game/shared';
import type { AffixTier, FieldEventId, ItemId } from '@game/shared';
import type { GraphicsSettings } from './settings';

export type UiTimeMode = 'day' | 'night';
export type UiFieldTheme = 'normal' | FieldEventId;
export type UiFxTier = 'low' | 'medium' | 'high';
export type RarityTier = AffixTier;

export interface RarityVisualMeta {
  readonly labelTh: string;
  readonly border: string;
  readonly bg: string;
  readonly text: string;
  readonly glow: string;
  readonly shimmer: boolean;
}

export const RARITY_META: Readonly<Record<RarityTier, RarityVisualMeta>> = {
  common: {
    labelTh: 'ธรรมดา',
    border: '#8c99ad',
    bg: 'rgba(15, 24, 38, 0.88)',
    text: '#d4deec',
    glow: 'rgba(148, 163, 184, 0.22)',
    shimmer: false,
  },
  rare: {
    labelTh: 'หายาก',
    border: '#38bdf8',
    bg: 'rgba(12, 34, 54, 0.9)',
    text: '#7dd3fc',
    glow: 'rgba(56, 189, 248, 0.36)',
    shimmer: false,
  },
  epic: {
    labelTh: 'มหากาพย์',
    border: '#d946ef',
    bg: 'rgba(42, 16, 58, 0.9)',
    text: '#f0abfc',
    glow: 'rgba(217, 70, 239, 0.42)',
    shimmer: false,
  },
  legendary: {
    labelTh: 'ตำนาน',
    border: '#f5c75b',
    bg: 'rgba(52, 34, 10, 0.92)',
    text: '#fde68a',
    glow: 'rgba(245, 199, 91, 0.55)',
    shimmer: true,
  },
};

export function resolveUiFxTier(graphics: GraphicsSettings): UiFxTier {
  if (graphics.preset === 'low' || (!graphics.bloom && !graphics.shadows)) return 'low';
  if (graphics.preset === 'medium' || !graphics.tiltShift) return 'medium';
  return 'high';
}

/**
 * Derives a consistent HD-2D RarityTier for any item (boosted by upgrade level).
 */
export function getItemRarityTier(itemId: ItemId, upgradeLevel = 0): RarityTier {
  if (upgradeLevel >= 8) return 'legendary';
  if (itemId === 'chaos_dice' || itemId === 'mount_cyber_hoverbike' || itemId === 'multiverse_elixir') {
    return 'legendary';
  }
  const def = ITEMS[itemId];
  const price = def.buyPrice ?? def.sellPrice * 2;
  if (def.category === 'equipment') {
    if (upgradeLevel >= 5 || price >= 3000) return 'epic';
    if (upgradeLevel >= 2 || price >= 700) return 'rare';
    return 'common';
  }
  if (def.category === 'special') return 'epic';
  if (price >= 450) return 'rare';
  return 'common';
}
