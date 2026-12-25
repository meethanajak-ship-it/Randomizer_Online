/**
 * Persistent in-game Settings store (Audio, Graphics, UI Panels) for RANDOMIZER ONLINE.
 * Stored in localStorage and consumed cleanly by SoundEngine, GameEngine, and React UI.
 */

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra' | 'custom';
export type ResolutionScale = 0.75 | 1 | 1.5 | 2;
export type CameraStyle = 'hd2d' | 'heartwood';

export interface AudioSettings {
  readonly muted: boolean;
  readonly masterVolume: number; // 0..100
  readonly combatVolume: number; // 0..100
  readonly uiVolume: number; // 0..100
  readonly eventVolume: number; // 0..100
}

export interface GraphicsSettings {
  readonly preset: GraphicsPreset;
  readonly cameraStyle: CameraStyle;
  readonly resolutionScale: ResolutionScale;
  readonly shadows: boolean;
  readonly bloom: boolean;
  readonly tiltShift: boolean;
  readonly showDamageNumbers: boolean;
  readonly showNameplates: boolean;
  readonly showFps: boolean;
}

export interface UiVisibilitySettings {
  readonly hudVisible: boolean;
  readonly characterHud: boolean;
  readonly topRightBar: boolean;
  readonly fieldBanner: boolean;
  readonly questTracker: boolean;
  readonly partyPanel: boolean;
  readonly chatBox: boolean;
  readonly hotbar: boolean;
}

export interface GameSettings {
  readonly audio: AudioSettings;
  readonly graphics: GraphicsSettings;
  readonly ui: UiVisibilitySettings;
}

export type UiPanelKey = Exclude<keyof UiVisibilitySettings, 'hudVisible'>;

const SETTINGS_STORAGE_KEY = 'randomizer_online_settings_v1';
const LEGACY_MUTE_KEY = 'randomizer_online_muted';

export const GRAPHICS_PRESETS: Readonly<
  Record<
    Exclude<GraphicsPreset, 'custom'>,
    Omit<GraphicsSettings, 'cameraStyle' | 'showDamageNumbers' | 'showNameplates' | 'showFps'>
  >
> = {
  low: {
    preset: 'low',
    resolutionScale: 0.75,
    shadows: false,
    bloom: false,
    tiltShift: false,
  },
  medium: {
    preset: 'medium',
    resolutionScale: 1,
    shadows: true,
    bloom: true,
    tiltShift: false,
  },
  high: {
    preset: 'high',
    resolutionScale: 1.5,
    shadows: true,
    bloom: true,
    tiltShift: true,
  },
  ultra: {
    preset: 'ultra',
    resolutionScale: 2,
    shadows: true,
    bloom: true,
    tiltShift: true,
  },
};

export const DEFAULT_UI_VISIBILITY: UiVisibilitySettings = {
  hudVisible: true,
  characterHud: true,
  topRightBar: true,
  fieldBanner: true,
  questTracker: true,
  partyPanel: true,
  chatBox: true,
  hotbar: true,
};

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  audio: {
    muted: false,
    masterVolume: 80,
    combatVolume: 85,
    uiVolume: 80,
    eventVolume: 90,
  },
  graphics: {
    preset: 'high',
    cameraStyle: 'hd2d',
    resolutionScale: 1.5,
    shadows: true,
    bloom: true,
    tiltShift: true,
    showDamageNumbers: true,
    showNameplates: true,
    showFps: false,
  },
  ui: DEFAULT_UI_VISIBILITY,
};

function clampPct(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asResolutionScale(value: unknown, fallback: ResolutionScale): ResolutionScale {
  if (value === 0.75 || value === 1 || value === 1.5 || value === 2) return value;
  return fallback;
}

function asCameraStyle(value: unknown, fallback: CameraStyle): CameraStyle {
  if (value === 'hd2d' || value === 'heartwood') return value;
  return fallback;
}

function asPreset(value: unknown, fallback: GraphicsPreset): GraphicsPreset {
  if (
    value === 'low' ||
    value === 'medium' ||
    value === 'high' ||
    value === 'ultra' ||
    value === 'custom'
  ) {
    return value;
  }
  return fallback;
}

export function loadGameSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      const legacyMuted = window.localStorage.getItem(LEGACY_MUTE_KEY) === '1';
      return {
        ...DEFAULT_GAME_SETTINGS,
        audio: {
          ...DEFAULT_GAME_SETTINGS.audio,
          muted: legacyMuted,
        },
      };
    }

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_GAME_SETTINGS;

    const record = parsed as Record<string, unknown>;
    const rawAudio =
      typeof record['audio'] === 'object' && record['audio'] !== null
        ? (record['audio'] as Record<string, unknown>)
        : {};
    const rawGraphics =
      typeof record['graphics'] === 'object' && record['graphics'] !== null
        ? (record['graphics'] as Record<string, unknown>)
        : {};
    const rawUi =
      typeof record['ui'] === 'object' && record['ui'] !== null
        ? (record['ui'] as Record<string, unknown>)
        : {};

    return {
      audio: {
        muted: asBool(rawAudio['muted'], DEFAULT_GAME_SETTINGS.audio.muted),
        masterVolume: clampPct(rawAudio['masterVolume'], DEFAULT_GAME_SETTINGS.audio.masterVolume),
        combatVolume: clampPct(rawAudio['combatVolume'], DEFAULT_GAME_SETTINGS.audio.combatVolume),
        uiVolume: clampPct(rawAudio['uiVolume'], DEFAULT_GAME_SETTINGS.audio.uiVolume),
        eventVolume: clampPct(rawAudio['eventVolume'], DEFAULT_GAME_SETTINGS.audio.eventVolume),
      },
      graphics: {
        preset: asPreset(rawGraphics['preset'], DEFAULT_GAME_SETTINGS.graphics.preset),
        cameraStyle: asCameraStyle(rawGraphics['cameraStyle'], DEFAULT_GAME_SETTINGS.graphics.cameraStyle),
        resolutionScale: asResolutionScale(
          rawGraphics['resolutionScale'],
          DEFAULT_GAME_SETTINGS.graphics.resolutionScale,
        ),
        shadows: asBool(rawGraphics['shadows'], DEFAULT_GAME_SETTINGS.graphics.shadows),
        bloom: asBool(rawGraphics['bloom'], DEFAULT_GAME_SETTINGS.graphics.bloom),
        tiltShift: asBool(rawGraphics['tiltShift'], DEFAULT_GAME_SETTINGS.graphics.tiltShift),
        showDamageNumbers: asBool(
          rawGraphics['showDamageNumbers'],
          DEFAULT_GAME_SETTINGS.graphics.showDamageNumbers,
        ),
        showNameplates: asBool(
          rawGraphics['showNameplates'],
          DEFAULT_GAME_SETTINGS.graphics.showNameplates,
        ),
        showFps: asBool(rawGraphics['showFps'], DEFAULT_GAME_SETTINGS.graphics.showFps),
      },
      ui: {
        hudVisible: asBool(rawUi['hudVisible'], DEFAULT_UI_VISIBILITY.hudVisible),
        characterHud: asBool(rawUi['characterHud'], DEFAULT_UI_VISIBILITY.characterHud),
        topRightBar: asBool(rawUi['topRightBar'], DEFAULT_UI_VISIBILITY.topRightBar),
        fieldBanner: asBool(rawUi['fieldBanner'], DEFAULT_UI_VISIBILITY.fieldBanner),
        questTracker: asBool(rawUi['questTracker'], DEFAULT_UI_VISIBILITY.questTracker),
        partyPanel: asBool(rawUi['partyPanel'], DEFAULT_UI_VISIBILITY.partyPanel),
        chatBox: asBool(rawUi['chatBox'], DEFAULT_UI_VISIBILITY.chatBox),
        hotbar: asBool(rawUi['hotbar'], DEFAULT_UI_VISIBILITY.hotbar),
      },
    };
  } catch {
    return DEFAULT_GAME_SETTINGS;
  }
}

export function saveGameSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    window.localStorage.setItem(LEGACY_MUTE_KEY, settings.audio.muted ? '1' : '0');
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}
