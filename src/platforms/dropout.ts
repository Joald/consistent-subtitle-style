import type { StorageSettings, PlatformConfig, SettingApplicationReport } from '../types/index.js';

// ── Value Maps ──────────────────────────────────────────────────────────────

const COLOR_HEX_MAP: Record<string, string> = {
  white: '#fff',
  yellow: '#ff0',
  green: '#0f0',
  cyan: '#0ff',
  blue: '#00f',
  magenta: '#f0f',
  red: '#f00',
  black: '#000',
};

const REVERSE_COLOR_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(COLOR_HEX_MAP).map(([k, v]) => [v, k]),
);

const OPACITY_MAP: Record<string, string> = {
  '0': '0',
  '25': '25',
  '50': '50',
  '75': '75',
  '100': '100',
};

const EDGE_STYLE_MAP: Record<string, string> = {
  none: 'none',
  dropshadow: 'shadow',
  raised: 'raised',
  depressed: 'depressed',
  outline: 'uniform',
};

const REVERSE_EDGE_STYLE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(EDGE_STYLE_MAP).map(([k, v]) => [v, k]),
);

const FONT_FAMILY_MAP: Record<string, string> = {
  'proportional-sans-serif': 'proportionalSansSerif',
  'monospaced-sans-serif': 'monospaceSansSerif',
  'proportional-serif': 'proportionalSerif',
  'monospaced-serif': 'monospaceSerif',
  casual: 'casual',
  cursive: 'cursive',
  'small-caps': 'smallCaps',
};

const REVERSE_FONT_FAMILY_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(FONT_FAMILY_MAP).map(([k, v]) => [v, k]),
);

const FONT_SIZE_MAP: Record<string, string> = {
  '50%': '0.5',
  '75%': '0.75',
  '100%': '1',
  '150%': '1.5',
  '200%': '2',
  '300%': '3',
  '400%': '4',
};

const REVERSE_FONT_SIZE_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(FONT_SIZE_MAP).map(([k, v]) => [v, k]),
);

// ── Types ───────────────────────────────────────────────────────────────────

interface AnyRecord {
  [key: string]: unknown;
  textTrackSettings?: unknown;
  textTracks?: unknown;
  getTextTracks?: unknown;
  setValues?: unknown;
  updateDisplay?: unknown;
  mode?: unknown;
  language?: unknown;
  kind?: unknown;
  srclang?: unknown;
  label?: unknown;
  showing?: unknown;
  videojs?: unknown;
  vjs?: unknown;
  players?: unknown;
  getPlayers?: unknown;
  player?: unknown;
  vimeoPlayer?: unknown;
  __vimeoPlayer?: unknown;
  __player?: unknown;
  ottPlayer?: unknown;
  vhxPlayer?: unknown;
  VHX?: unknown;
  vjsPlayer?: unknown;
  VjsPlayer?: unknown;
  VimeoPlayer?: unknown;
  Vimeo?: unknown;
  _player?: unknown;
  _vjs_player?: unknown;
  _vjs?: unknown;
  _vimeo?: unknown;
  Player?: unknown;
  memoizedProps?: unknown;
  memoizedState?: unknown;
  stateNode?: unknown;
  api?: unknown;
  child?: unknown;
  sibling?: unknown;
}

interface VimeoPlayer {
  setCaptionStyle(property: string, value: string): void;
  enableTextTrack?(language: string, kind?: string): void;
  disableTextTrack?(): void;
  // textTracks can be a method (Video.js style) or a plain array property
  // (native HTMLVideoElement / Vimeo OTT). We cast to `any` at call-sites.
  textTracks?: (() => unknown[]) | unknown[];
  getTextTracks?(): unknown[];
  isFallback?: boolean;
}

function isRecord(obj: unknown): obj is AnyRecord {
  return obj !== null && typeof obj === 'object';
}

function hasFn(obj: AnyRecord, key: string): boolean {
  return typeof obj[key] === 'function';
}

// ── Globals ─────────────────────────────────────────────────────────────────

const currentValues: Record<string, string | null> = {};
let cachedPlayer: VimeoPlayer | null = null;
let lastScanTime = 0;
const SCAN_THROTTLE_MS = 2000;
let captionObserver: MutationObserver | null = null;
let captionObserverDebounce: ReturnType<typeof setTimeout> | null = null;
let captionObserverContainer: Element | null = null;

/** Disconnect the caption MutationObserver (cleanup). */
function disconnectCaptionObserver(): void {
  if (captionObserverDebounce) {
    clearTimeout(captionObserverDebounce);
    captionObserverDebounce = null;
  }
  if (captionObserver) {
    captionObserver.disconnect();
    captionObserver = null;
  }
  captionObserverContainer = null;
}

// ── Discovery Helpers ───────────────────────────────────────────────────────

function findAllReactRoots(root: Document | ShadowRoot, roots: HTMLElement[] = []): HTMLElement[] {
  const all = root.querySelectorAll('*');
  for (const el of Array.from(all)) {
    const reactKey = Object.keys(el).find((k) => k.startsWith('__reactContainer'));
    if (reactKey) {
      console.log(
        `[CSS-STYL] Found React root: ${el.tagName}#${el.id}.${el.className} [key: ${reactKey}]`,
      );
      roots.push(el as HTMLElement);
    }
    if (el.shadowRoot) {
      findAllReactRoots(el.shadowRoot, roots);
    }
  }
  return roots;
}

// ── Helper: Sync to LocalStorage ───────────────────────────────────────────
//
// The VHX player reads `vimeo-ott-player-settings` on mount and applies the
// persisted caption style itself, so the extension mirrors its effective
// settings into the player's localStorage keys; otherwise the player's own
// persisted values win over the extension's live apply after a reload.
//
// 'auto' means "player, do it your way" (Jacek, 2026-12-25): values the
// player/user saved in the player's own menu must survive untouched. The
// extension may only withdraw values it mirrored itself. To tell them
// apart it keeps provenance in `css-styl-mirror-state` (origin
// localStorage, survives reloads): per setting, the value it last
// mirrored and a snapshot of the slots that value overwrote. Returning
// to 'auto' restores the snapshot — but only while the player's
// canonical slot still holds our mirrored value. If the user changed it
// in the player menu meanwhile, hands off: that value is theirs now.

const PLAYER_LS_KEYS = [
  'vimeo-ott-player-settings',
  'vimeo-video-settings',
  'vimeo-player-settings',
  'vimeo.player.settings',
] as const;

const MIRROR_STATE_KEY = 'css-styl-mirror-state';

interface MirrorEntry {
  /** VJS value the extension last mirrored for this setting. */
  mirrored: string;
  /** lsk -> slotId (`flat:<variant>` / `deep:<variant>`) -> overwritten value. */
  previous: Record<string, Record<string, unknown>>;
}

type MirrorState = Record<string, MirrorEntry>;

function loadMirrorState(): MirrorState {
  try {
    const raw = localStorage.getItem(MIRROR_STATE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!isRecord(parsed)) return {};
    const state: MirrorState = {};
    for (const [k, entry] of Object.entries(parsed)) {
      if (isRecord(entry) && typeof entry['mirrored'] === 'string' && isRecord(entry['previous'])) {
        state[k] = {
          mirrored: entry['mirrored'],
          previous: entry['previous'] as Record<string, Record<string, unknown>>,
        };
      }
    }
    return state;
  } catch {
    return {};
  }
}

function saveMirrorState(state: MirrorState): void {
  try {
    if (Object.keys(state).length === 0) localStorage.removeItem(MIRROR_STATE_KEY);
    else localStorage.setItem(MIRROR_STATE_KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
}

/** All storage path variants a mirrored setting is written to. */
function settingVariants(k: string): string[] {
  const snakeKey = k.replace(/([A-Z])/g, '_$1').toLowerCase();
  return [
    k,
    snakeKey,
    `captionStyle.${k}`,
    `captionStyle.${snakeKey}`,
    `caption_style.${k}`,
    `caption_style.${snakeKey}`,
  ];
}

/** Vimeo stores values in snake_case too (e.g. "monospace_serif"). */
function snakeValue(v: string): string {
  return v.replace(/([A-Z])/g, '_$1').toLowerCase();
}

function getDeep(obj: Record<string, unknown>, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split('.')) {
    if (!isRecord(cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

/** Set a nested `a.b.c` leaf, creating parents. Returns true if changed. */
function setDeep(obj: Record<string, unknown>, path: string, val: unknown): boolean {
  const parts = path.split('.');
  let cur = obj;
  let changed = false;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (part === undefined) continue;
    if (!isRecord(cur[part])) {
      cur[part] = {};
      changed = true;
    }
    cur = cur[part] as Record<string, unknown>;
  }
  const lastPart = parts[parts.length - 1];
  if (lastPart !== undefined && cur[lastPart] !== val) {
    cur[lastPart] = val;
    changed = true;
  }
  return changed;
}

/** Remove a nested `a.b.c` leaf without creating parents. */
function deleteDeep(obj: Record<string, unknown>, path: string): boolean {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (part === undefined) return false;
    const next = cur[part];
    if (!isRecord(next)) return false;
    cur = next;
  }
  const lastPart = parts[parts.length - 1];
  if (lastPart !== undefined && lastPart in cur) {
    Reflect.deleteProperty(cur, lastPart);
    return true;
  }
  return false;
}

/** Capture the slots a mirror write is about to overwrite. */
function snapshotSlots(existing: Record<string, unknown>, k: string): Record<string, unknown> {
  const slots: Record<string, unknown> = {};
  for (const variant of settingVariants(k)) {
    if (variant in existing) slots[`flat:${variant}`] = existing[variant];
    if (variant.includes('.')) {
      const deep = getDeep(existing, variant);
      if (deep !== undefined) slots[`deep:${variant}`] = deep;
    }
  }
  return slots;
}

/** Delete every slot for a setting. Returns true if anything changed. */
function clearSlots(existing: Record<string, unknown>, k: string): boolean {
  let changed = false;
  for (const variant of settingVariants(k)) {
    if (variant in existing) {
      Reflect.deleteProperty(existing, variant);
      changed = true;
    }
    if (variant.includes('.') && deleteDeep(existing, variant)) changed = true;
  }
  return changed;
}

/** Undo a mirror write: clear our slots, restore the snapshot verbatim. */
function restoreSlots(
  existing: Record<string, unknown>,
  k: string,
  slots: Record<string, unknown>,
): boolean {
  let changed = clearSlots(existing, k);
  for (const [slotId, value] of Object.entries(slots)) {
    const sep = slotId.indexOf(':');
    const kind = slotId.slice(0, sep);
    const variant = slotId.slice(sep + 1);
    if (kind === 'flat') {
      if (existing[variant] !== value) {
        existing[variant] = value;
        changed = true;
      }
    } else if (setDeep(existing, variant, value)) {
      changed = true;
    }
  }
  return changed;
}

/** Write a mirrored value to every path variant. Returns true if changed. */
function writeMirrored(existing: Record<string, unknown>, k: string, val: string): boolean {
  let changed = false;
  const snakeVal = snakeValue(val);
  for (const variant of settingVariants(k)) {
    // Vimeo-native format: captionStyle.{camelKey} = snake_value
    const writeVal = variant.startsWith('captionStyle.') ? snakeVal : val;
    if (existing[variant] !== writeVal) {
      existing[variant] = writeVal;
      changed = true;
    }
    if (variant.includes('.') && setDeep(existing, variant, writeVal)) changed = true;
  }
  return changed;
}

function syncLocalStorageForVimeo(values: Record<string, string | null>): void {
  // Parse all player keys up front; write back only the modified ones.
  const parsed = new Map<string, Record<string, unknown>>();
  for (const lsk of PLAYER_LS_KEYS) {
    try {
      const raw = localStorage.getItem(lsk);
      const obj: unknown = raw ? JSON.parse(raw) : {};
      parsed.set(lsk, isRecord(obj) ? (obj as Record<string, unknown>) : {});
    } catch {
      parsed.set(lsk, {});
    }
  }
  const modifiedKeys = new Set<string>();
  const state = loadMirrorState();
  let stateChanged = false;

  for (const [k, v] of Object.entries(values)) {
    if (v !== null) {
      // Extension has an opinion: mirror it. The first overwrite snapshots
      // whatever the player had, so returning to 'auto' can restore it.
      const entry = state[k];
      if (!entry) {
        const previous: MirrorEntry['previous'] = {};
        for (const lsk of PLAYER_LS_KEYS) {
          const obj = parsed.get(lsk);
          if (!obj) continue;
          const slots = snapshotSlots(obj, k);
          if (Object.keys(slots).length > 0) previous[lsk] = slots;
        }
        state[k] = { mirrored: v, previous };
        stateChanged = true;
      } else if (entry.mirrored !== v) {
        entry.mirrored = v;
        stateChanged = true;
      }
      for (const lsk of PLAYER_LS_KEYS) {
        const obj = parsed.get(lsk);
        if (obj && writeMirrored(obj, k, v)) modifiedKeys.add(lsk);
      }
    } else {
      // 'auto': hands off, except withdrawing our own mirror. The
      // canonical slot decides whose value is live: still ours → restore
      // the player's previous slots; changed or gone → the player/user
      // owns it now, leave it exactly as found.
      const entry = state[k];
      if (!entry) continue;
      const ott = parsed.get('vimeo-ott-player-settings');
      const canonical = ott
        ? (getDeep(ott, `captionStyle.${k}`) ?? ott[`captionStyle.${k}`])
        : undefined;
      if (
        (typeof canonical === 'string' || typeof canonical === 'number') &&
        String(canonical) === snakeValue(entry.mirrored)
      ) {
        for (const lsk of PLAYER_LS_KEYS) {
          const obj = parsed.get(lsk);
          if (obj && restoreSlots(obj, k, entry.previous[lsk] ?? {})) modifiedKeys.add(lsk);
        }
      }
      Reflect.deleteProperty(state, k);
      stateChanged = true;
    }
  }

  if (stateChanged) saveMirrorState(state);

  for (const lsk of modifiedKeys) {
    try {
      const existing = parsed.get(lsk);
      if (!existing) continue;
      existing['updated_at'] = new Date().toISOString();
      const newValue = JSON.stringify(existing);
      localStorage.setItem(lsk, newValue);
      // Manually dispatch a StorageEvent so the player notices live.
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: lsk,
          newValue,
          storageArea: localStorage,
          url: window.location.href,
        }),
      );
      console.log(`[CSS-STYL] Sync: Updated localStorage key [${lsk}] and fired StorageEvent`);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Map the full effective settings to the VJS values the player understands,
 * with `null` for settings at 'auto' (meaning: hands off — withdraw only
 * our own mirrored value, leave the player's own saved values alone).
 * Mirrors the per-setting mapping in `nativeSettings` exactly: font/window
 * colors are hex, background color is the plain name.
 */
function toVjsValues(settings: StorageSettings): Record<string, string | null> {
  const mapOrNull = (value: string, map: Record<string, string>): string | null =>
    value === 'auto' ? null : (map[value] ?? null);
  return {
    color: mapOrNull(settings.fontColor, COLOR_HEX_MAP),
    fontOpacity: mapOrNull(settings.fontOpacity, OPACITY_MAP),
    bgColor: settings.backgroundColor === 'auto' ? null : settings.backgroundColor,
    bgOpacity: mapOrNull(settings.backgroundOpacity, OPACITY_MAP),
    windowColor: mapOrNull(settings.windowColor, COLOR_HEX_MAP),
    windowOpacity: mapOrNull(settings.windowOpacity, OPACITY_MAP),
    edgeStyle: mapOrNull(settings.characterEdgeStyle, EDGE_STYLE_MAP),
    fontFamily: mapOrNull(settings.fontFamily, FONT_FAMILY_MAP),
    fontSize: mapOrNull(settings.fontSize, FONT_SIZE_MAP),
  };
}

function getVimeoPlayer(): VimeoPlayer | null {
  const now = Date.now();
  if (cachedPlayer && !cachedPlayer.isFallback) return cachedPlayer;

  if (now - lastScanTime < SCAN_THROTTLE_MS && cachedPlayer) {
    return cachedPlayer;
  }

  lastScanTime = now;
  cachedPlayer = _getVimeoPlayer();
  return cachedPlayer;
}

function _getVimeoPlayer(): VimeoPlayer | null {
  console.log('[CSS-STYL] Searching for Vimeo Player (URL:', window.location.href, ')');
  try {
    const win = window as unknown as AnyRecord;

    const checkIsPlayer = (obj: unknown): boolean => {
      try {
        if (!isRecord(obj)) return false;
        if (hasFn(obj, 'setCaptionStyle')) return true;
        if (hasFn(obj, 'setSubtitleStyle')) return true;
        // Native Video.js player check:
        const tts = obj.textTrackSettings;
        if (isRecord(tts) && hasFn(tts, 'setValues')) {
          return true;
        }
      } catch {
        /* ignore */
      }
      return false;
    };

    const wrapPlayer = (obj: unknown): VimeoPlayer => {
      if (!isRecord(obj))
        return {
          setCaptionStyle(): void {
            /* empty */
          },
        };

      if (hasFn(obj, 'setCaptionStyle') || hasFn(obj, 'setSubtitleStyle')) {
        return obj as unknown as VimeoPlayer;
      }
      // If it's a Video.js player config wrapper
      return {
        setCaptionStyle(property: string, value: string): void {
          try {
            const tts = obj.textTrackSettings;
            if (isRecord(tts) && hasFn(tts, 'setValues')) {
              const underscored = property.replace(/([A-Z])/g, '_$1').toLowerCase();
              (tts.setValues as (v: unknown) => void)({ [property]: value, [underscored]: value });
              if (hasFn(tts, 'updateDisplay')) {
                (tts.updateDisplay as () => void)(); // Force CC update in Video.js
              }
            }
          } catch (e) {
            console.warn('[CSS-STYL] VideoJS wrapper err:', e);
          }
        },
        disableTextTrack(): void {
          const tracksFn = obj.textTracks;
          const tracks =
            typeof tracksFn === 'function' ? (tracksFn as () => unknown[])() : tracksFn;
          if (Array.isArray(tracks)) {
            for (const track of tracks) {
              if (isRecord(track) && track.mode === 'showing') track.mode = 'hidden';
            }
          }
        },
        enableTextTrack(lang: string, kind: string): void {
          const tracksFn = obj.textTracks;
          const tracks =
            typeof tracksFn === 'function' ? (tracksFn as () => unknown[])() : tracksFn;
          if (Array.isArray(tracks)) {
            for (const track of tracks) {
              if (isRecord(track) && track.language === lang && track.kind === kind) {
                track.mode = 'showing';
                break;
              }
            }
          }
        },
      };
    };

    // 1. Explicit Global Candidates
    const videojs = isRecord(win.videojs) ? win.videojs : null;
    const vjs = isRecord(win.vjs) ? win.vjs : null;

    const vjsPlayers = videojs
      ? Object.values((videojs.players as AnyRecord | undefined) ?? {})
      : [];
    const plainVjsPlayers = vjs ? Object.values((vjs.players as AnyRecord | undefined) ?? {}) : [];
    const getPlayersRes =
      videojs && hasFn(videojs, 'getPlayers') ? (videojs.getPlayers as () => AnyRecord)() : {};

    const globalCandidates = [
      win.player,
      win.vimeoPlayer,
      win.__vimeoPlayer,
      win.__player,
      win.ottPlayer,
      win.vhxPlayer,
      isRecord(win.VHX) ? win.VHX.player : null,
      win.vjsPlayer,
      win.VjsPlayer,
      win.VimeoPlayer,
      isRecord(win.Vimeo) ? win.Vimeo.Player : null,
      win._player,
      win._vjs_player,
      win._vjs,
      win._vimeo,
      ...vjsPlayers,
      ...plainVjsPlayers,
      ...Object.values(getPlayersRes),
    ];

    for (const candidate of globalCandidates) {
      if (checkIsPlayer(candidate)) {
        console.log('[CSS-STYL] Found player via global candidate!');
        return wrapPlayer(candidate);
      }
    }

    // 2. High-Broad Window Scan
    for (const key in win) {
      try {
        const val = win[key];
        if (isRecord(val) && key !== 'window' && key !== 'top' && key !== 'self') {
          if (checkIsPlayer(val)) {
            console.log(`[CSS-STYL] Found player via broad window scan [key: ${key}]`);
            return wrapPlayer(val);
          }
        }
      } catch {
        /* ignore */
      }
    }

    // 3. Recursive DOM / React Fiber Scan
    const videoEl = document.querySelector('video');
    if (videoEl) {
      console.log('[CSS-STYL] Found <video>, scanning ancestors and Fiber...');
      let cur: HTMLElement | null = videoEl;
      while (cur) {
        const anyCur = cur as unknown as AnyRecord;
        const playerKeys = [
          'player',
          '_player',
          'vjsPlayer',
          '_vjs_player',
          'vimeoPlayer',
          'api',
          'controller',
          'tech',
        ];
        for (const pk of playerKeys) {
          if (checkIsPlayer(anyCur[pk])) {
            console.log(`[CSS-STYL] Found player via DOM property scan [key: ${pk}]`);
            return wrapPlayer(anyCur[pk]);
          }
        }

        // Scan React Fiber
        const fiberKey = Object.keys(cur).find(
          (k) => k.startsWith('__reactFiber') || k.startsWith('__reactProps'),
        );
        if (fiberKey) {
          const fiber = anyCur[fiberKey];
          const seen = new Set();

          const deepScan = (obj: unknown, depth = 0): unknown => {
            if (!isRecord(obj) || depth > 5 || seen.has(obj)) return null;
            seen.add(obj);
            if (checkIsPlayer(obj)) return obj;

            // Check common sub-properties
            const subKeys = [
              'player',
              'controller',
              'api',
              'vimeo',
              'vjs',
              'delegate',
              'val',
              'value',
            ];
            for (const sk of subKeys) {
              if (checkIsPlayer(obj[sk])) return obj[sk];
            }

            for (const k in obj) {
              try {
                const v = obj[k];
                if (isRecord(v)) {
                  const res = deepScan(v, depth + 1);
                  if (res) return res;
                }
              } catch {
                /* ignore */
              }
            }
            return null;
          };

          if (isRecord(fiber)) {
            const found =
              deepScan(fiber.memoizedProps) ??
              deepScan(fiber.memoizedState) ??
              deepScan(fiber.stateNode);
            if (found) {
              console.log('[CSS-STYL] Found player via Deep Fiber Scan!');
              return wrapPlayer(found);
            }
          }
        }
        cur = cur.parentElement;
      }
    }

    // 4. Fallback: Scan every React Root in the document
    const roots = findAllReactRoots(document);
    for (const root of roots) {
      const containerKey = Object.keys(root).find((k) => k.startsWith('__reactContainer'));
      if (!containerKey) continue;
      const rootFiber = (root as unknown as AnyRecord)[containerKey];

      let foundInRoot: unknown = null;
      const walk = (fiber: unknown, depth = 0): void => {
        if (!isRecord(fiber) || foundInRoot || depth > 500) return;

        if (checkIsPlayer(fiber.stateNode)) {
          foundInRoot = fiber.stateNode;
          return;
        }
        if (checkIsPlayer(fiber.memoizedProps)) {
          foundInRoot = fiber.memoizedProps;
          return;
        }

        // Look into props/state for player objects
        const p = fiber.memoizedProps;
        if (isRecord(p)) {
          if (checkIsPlayer(p.player)) {
            foundInRoot = p.player;
            return;
          }
          if (checkIsPlayer(p.api)) {
            foundInRoot = p.api;
            return;
          }
          if (checkIsPlayer(p.vjs)) {
            foundInRoot = p.vjs;
            return;
          }
        }

        if (fiber.child) walk(fiber.child, depth + 1);
        if (fiber.sibling) walk(fiber.sibling, depth);
      };
      walk(rootFiber);
      if (foundInRoot) {
        console.log('[CSS-STYL] Found player via Exhaustive React Walk!');
        return wrapPlayer(foundInRoot);
      }
    }

    // 5. Ultimate Fallback: Return a Dummy Player that triggers PostMessage
    console.log('[CSS-STYL] API missing. Returning postMessage fallback adapter.');
    return {
      isFallback: true,
      setCaptionStyle(property: string, value: string): void {
        try {
          // Broadblast to the window to invoke Vimeo SDK listeners if they exist globally
          window.postMessage({ method: 'setCaptionStyle', value: [property, value] }, '*');
          window.postMessage({ method: 'setCaptionStyle', value: { property, value } }, '*');
        } catch {
          /* silent */
        }
      },
    };
  } catch (error) {
    console.error(
      '[CSS-STYL] Discovery Error:',
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}

/**
 * Convert an opacity percentage string ('0','25','50','75','100') to a CSS alpha
 * value in the 0–1 range. Returns '1' for null/undefined/invalid.
 */
function opacityPercentToAlpha(pct: string | null | undefined): string {
  if (pct == null) return '1';
  const num = parseInt(pct, 10);
  if (isNaN(num)) return '1';
  return (num / 100).toString();
}

/**
 * Resolve a hex color (#fff, #ff0000) or known color name to [r, g, b].
 * Returns null if the color can't be resolved.
 */
function resolveColorToRgb(color: string): [number, number, number] | null {
  if (color.startsWith('#')) {
    const hex = color.slice(1);
    if (hex.length === 3) {
      const r = hex[0];
      const g = hex[1];
      const b = hex[2];
      if (r === undefined || g === undefined || b === undefined) return null;
      return [parseInt(r + r, 16), parseInt(g + g, 16), parseInt(b + b, 16)];
    }
    if (hex.length === 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
      ];
    }
    return null;
  }
  // Look up known color names via COLOR_HEX_MAP
  const hexColor = COLOR_HEX_MAP[color];
  if (hexColor) return resolveColorToRgb(hexColor);
  return null;
}

/**
 * Extract RGB components from a CSS color string (rgb/rgba/hex).
 * Falls back to null if parsing fails.
 */
function extractRgbFromCss(cssColor: string): [number, number, number] | null {
  const match = cssColor.match(/\d+/g);
  if (match && match.length >= 3) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- length >= 3 checked
    return [parseInt(match[0], 10), parseInt(match[1]!, 10), parseInt(match[2]!, 10)];
  }
  return null;
}

/**
 * Format an rgba CSS color string from RGB components and alpha.
 */
function formatRgba(rgb: [number, number, number], alpha: string): string {
  return `rgba(${String(rgb[0])}, ${String(rgb[1])}, ${String(rgb[2])}, ${alpha})`;
}

/**
 * Directly set inline styles on .vp-captions, mirroring how the Vimeo player's
 * own Customize UI applies caption styles. The React CaptionsRenderer reads
 * these inline styles when rendering caption cues.
 *
 * This is the primary mechanism for live visual updates — localStorage alone
 * only takes effect on reload, and the player's setCaptionStyle API is
 * typically unavailable from the page world.
 *
 * Color and opacity are always applied together — changing a color preserves
 * the current opacity, and vice versa. Opacity percentages (0–100) are
 * converted to CSS alpha (0–1).
 */
/**
 * Watches for new captionsLine/captionsWindow elements created by the VHX player
 * when subtitle cues change, and re-applies inline styles from currentValues.
 *
 * Without this, bgOpacity=0, colors, etc. only apply to the first set of subtitle
 * elements and reset when the player creates new DOM nodes for the next cue.
 */
function setupCaptionMutationObserver(): void {
  const container = document.querySelector('.vp-captions');
  if (!container) return;

  // If the container has changed (e.g. player re-rendered), reconnect
  if (captionObserver && captionObserverContainer !== container) {
    disconnectCaptionObserver();
  }

  if (captionObserver) return; // Already observing this container

  captionObserverContainer = container;

  captionObserver = new MutationObserver((mutations) => {
    // Check if any added nodes are caption elements we care about
    let hasRelevantNodes = false;
    for (const mutation of mutations) {
      for (const node of Array.from(mutation.addedNodes)) {
        if (!(node instanceof HTMLElement)) continue;
        const className = node.className || '';
        if (
          className.includes('CaptionsRenderer_module_captionsLine') ||
          className.includes('CaptionsRenderer_module_captionsWindow') ||
          node.querySelector(
            '[class*="CaptionsRenderer_module_captionsLine"], [class*="CaptionsRenderer_module_captionsWindow"]',
          )
        ) {
          hasRelevantNodes = true;
          break;
        }
      }
      if (hasRelevantNodes) break;
    }

    if (!hasRelevantNodes) return;

    // Debounce: multiple nodes may be added rapidly during a cue change
    if (captionObserverDebounce) clearTimeout(captionObserverDebounce);
    captionObserverDebounce = setTimeout(() => {
      captionObserverDebounce = null;
      // Re-apply all current inline styles to the new elements
      const hasValues = Object.values(currentValues).some((v) => v != null);
      if (hasValues) {
        console.log(
          '[CSS-STYL] MutationObserver: new caption elements detected, re-applying inline styles',
        );
        applyCaptionInlineStyles(currentValues);
      }
    }, 50);
  });

  captionObserver.observe(container, {
    childList: true,
    subtree: true,
  });

  console.log('[CSS-STYL] Caption MutationObserver set up on .vp-captions');
}

function applyCaptionInlineStyles(values: Record<string, string | null>): void {
  const container = document.querySelector<HTMLElement>('.vp-captions');
  if (!container) return;

  for (const [key, value] of Object.entries(values)) {
    if (value == null) continue;
    switch (key) {
      case 'color':
      case 'fontOpacity': {
        // Always apply combined color + opacity from currentValues
        const colorVal = currentValues['color'];
        const alpha = opacityPercentToAlpha(currentValues['fontOpacity']);
        const rgb = colorVal ? resolveColorToRgb(colorVal) : null;
        if (rgb) {
          container.style.color = formatRgba(rgb, alpha);
        } else {
          // No tracked color — read from DOM and apply opacity
          const cssColor = container.style.color || getComputedStyle(container).color;
          const domRgb = extractRgbFromCss(cssColor);
          if (domRgb) {
            container.style.color = formatRgba(domRgb, alpha);
          }
        }
        break;
      }
      case 'bgColor':
      case 'bgOpacity': {
        // Always apply combined background color + opacity
        const colorVal = currentValues['bgColor'];
        const alpha = opacityPercentToAlpha(currentValues['bgOpacity']);
        const rgb = colorVal ? resolveColorToRgb(colorVal) : null;
        const lines = document.querySelectorAll<HTMLElement>(
          '[class*="CaptionsRenderer_module_captionsLine"]',
        );
        lines.forEach((line) => {
          if (rgb) {
            line.style.background = formatRgba(rgb, alpha);
          } else {
            // No tracked color — read from DOM
            const bg = line.style.background || getComputedStyle(line).backgroundColor;
            const domRgb = extractRgbFromCss(bg);
            if (domRgb) {
              line.style.background = formatRgba(domRgb, alpha);
            }
          }
        });
        break;
      }
      case 'windowColor':
      case 'windowOpacity': {
        // Always apply combined window color + opacity
        const colorVal = currentValues['windowColor'];
        const alpha = opacityPercentToAlpha(currentValues['windowOpacity']);
        const rgb = colorVal ? resolveColorToRgb(colorVal) : null;
        const win = document.querySelector<HTMLElement>(
          '[class*="CaptionsRenderer_module_captionsWindow"]',
        );
        if (win) {
          if (rgb) {
            win.style.backgroundColor = formatRgba(rgb, alpha);
          } else {
            // No tracked color — read from DOM
            const bg = win.style.backgroundColor || getComputedStyle(win).backgroundColor;
            const domRgb = extractRgbFromCss(bg);
            if (domRgb) {
              win.style.backgroundColor = formatRgba(domRgb, alpha);
            }
          }
        }
        break;
      }
      case 'fontFamily':
        container.style.fontFamily = VIMEO_FONT_CSS[value] ?? '';
        if (value === 'smallCaps') {
          container.style.fontVariant = 'small-caps';
        } else {
          container.style.fontVariant = 'initial';
        }
        break;
      case 'fontSize': {
        // Vimeo uses a base size (~49px at 1080p) multiplied by the scale factor
        const computed = getComputedStyle(container).fontSize;
        const basePx = parseFloat(computed) || 49;
        const anyContainer = container as unknown as Record<string, unknown>;
        const origBase = anyContainer['__baseFontSize'] as number | undefined;
        const base = origBase ?? basePx;
        if (!origBase) anyContainer['__baseFontSize'] = base;
        container.style.fontSize = `${(base * parseFloat(value)).toString()}px`;
        break;
      }
      case 'edgeStyle':
        container.style.textShadow = VIMEO_EDGE_CSS[value] ?? 'none';
        break;
    }
  }

  // Set up observer so new caption elements (created on cue change) also get styled
  setupCaptionMutationObserver();
}

/**
 * Maps Vimeo internal font family names to CSS font-family values.
 * These match what the Vimeo CaptionsRenderer produces in inline styles.
 */
const VIMEO_FONT_CSS: Record<string, string> = {
  proportionalSansSerif: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  monospaceSansSerif: '"Andale Mono", "Lucida Console", monospace',
  proportionalSerif: '"Times New Roman", Times, Georgia, serif',
  monospaceSerif: '"Courier New", Courier, "Lucida Console", monospace',
  casual: '"Comic Sans MS", Impact, Handlee, fantasy',
  cursive: '"Monotype Corsiva", "URW Chancery L", "Apple Chancery", cursive',
  smallCaps: '"Helvetica Neue", Helvetica, Arial, sans-serif',
};

/**
 * Maps Vimeo edge style names to CSS text-shadow values.
 */
const VIMEO_EDGE_CSS: Record<string, string> = {
  none: 'none',
  shadow: 'rgb(0, 0, 0) 2px 2px 4px',
  raised: 'rgb(0, 0, 0) 1px 1px 0px, rgb(0, 0, 0) 2px 2px 0px',
  depressed: 'rgb(0, 0, 0) -1px -1px 0px, rgb(0, 0, 0) -2px -2px 0px',
  uniform:
    'rgb(0, 0, 0) -1px 0px 0px, rgb(0, 0, 0) 0px -1px 0px, rgb(0, 0, 0) 1px 0px 0px, rgb(0, 0, 0) 0px 1px 0px',
};

function applyVjsSetting(values: Record<string, string | null>): SettingApplicationReport {
  console.log('[CSS-STYL] applyVjsSetting called with:', JSON.stringify(values));

  for (const [k, v] of Object.entries(values)) {
    currentValues[k] = v;
  }

  // Sync to localStorage IMMEDIATELY (Synchronously)
  syncLocalStorageForVimeo(values);

  // Apply inline styles directly to the caption container — this is how the
  // player's own Customize UI works (React sets inline styles on .vp-captions).
  applyCaptionInlineStyles(values);

  const player = getVimeoPlayer();
  if (player && typeof player.setCaptionStyle === 'function') {
    for (const [k, v] of Object.entries(values)) {
      try {
        player.setCaptionStyle(k, String(v));
      } catch {
        /* ignore */
      }
    }

    // If it was a fallback, schedule a retry in case the real player mounts soon
    if (player.isFallback) {
      setTimeout(() => {
        const realPlayer = getVimeoPlayer();
        if (realPlayer && !realPlayer.isFallback) {
          console.log('[CSS-STYL] Real player arrived after fallback retry!');
          for (const [k, v] of Object.entries(values)) {
            realPlayer.setCaptionStyle(k, String(v));
          }
        }
      }, 1500);
    }
  }

  return { success: true, message: 'Styles queued' };
}

// ── Platform config ──────────────────────────────────────────────────────────

export const dropout: PlatformConfig = {
  name: 'Dropout',

  baselineCss: {
    subtitle: '',
  },
  // The Dropout/VHX embed player uses a React CaptionsRenderer, NOT VideoJS.
  // Class names are CSS modules (hashed), so we match on stable prefixes with [class*=].
  //   .vp-captions                                = stable root container
  //   CaptionsRenderer_module_captionsLine__*      = individual subtitle text (has its own bg)
  //   CaptionsRenderer_module_captionsWindow__*    = the box/window around cues
  css: {
    subtitleContainerSelector: '.vp-captions',
    selectors: {
      subtitle: '[class*="CaptionsRenderer_module_captionsLine"]',
      background: '[class*="CaptionsRenderer_module_captionsLine"]',
      window: '[class*="CaptionsRenderer_module_captionsWindow"]',
    },
  },

  detectNativeCapabilities(): boolean {
    return (
      window.location.hostname.includes('vhx.tv') || window.location.hostname.includes('dropout.tv')
    );
  },

  nativeSettings: {
    fontColor: {
      getCurrentValue(): StorageSettings['fontColor'] {
        const color = currentValues['color'];
        return ((color != null ? REVERSE_COLOR_MAP[color] : undefined) ??
          'auto') as StorageSettings['fontColor'];
      },
      applySetting(value: string): SettingApplicationReport {
        const color = COLOR_HEX_MAP[value];
        if (!color) return { success: false, message: `Unknown color: ${value}` };
        return applyVjsSetting({ color });
      },
    },

    fontOpacity: {
      getCurrentValue(): StorageSettings['fontOpacity'] {
        return 'auto';
      },
      applySetting(value: string): SettingApplicationReport {
        const fontOpacity = OPACITY_MAP[value];
        if (fontOpacity === undefined)
          return { success: false, message: `Unknown opacity: ${value}` };
        return applyVjsSetting({ fontOpacity });
      },
    },

    backgroundColor: {
      getCurrentValue(): StorageSettings['backgroundColor'] {
        const color = currentValues['bgColor'];
        return (color ?? 'auto') as StorageSettings['backgroundColor'];
      },
      applySetting(value: string): SettingApplicationReport {
        if (!COLOR_HEX_MAP[value]) return { success: false, message: `Unknown color: ${value}` };
        return applyVjsSetting({ bgColor: value });
      },
    },

    backgroundOpacity: {
      getCurrentValue(): StorageSettings['backgroundOpacity'] {
        return 'auto';
      },
      applySetting(value: string): SettingApplicationReport {
        const bgOpacity = OPACITY_MAP[value];
        if (bgOpacity === undefined)
          return { success: false, message: `Unknown opacity: ${value}` };
        return applyVjsSetting({ bgOpacity });
      },
    },

    windowColor: {
      getCurrentValue(): StorageSettings['windowColor'] {
        return 'auto';
      },
      applySetting(value: string): SettingApplicationReport {
        const windowColor = COLOR_HEX_MAP[value];
        if (!windowColor) return { success: false, message: `Unknown color: ${value}` };
        return applyVjsSetting({ windowColor });
      },
    },

    windowOpacity: {
      getCurrentValue(): StorageSettings['windowOpacity'] {
        return 'auto';
      },
      applySetting(value: string): SettingApplicationReport {
        const windowOpacity = OPACITY_MAP[value];
        if (windowOpacity === undefined)
          return { success: false, message: `Unknown opacity: ${value}` };
        return applyVjsSetting({ windowOpacity });
      },
    },

    characterEdgeStyle: {
      getCurrentValue(): StorageSettings['characterEdgeStyle'] {
        const edgeStyle = currentValues['edgeStyle'];
        return ((edgeStyle != null ? REVERSE_EDGE_STYLE_MAP[edgeStyle] : undefined) ??
          'auto') as StorageSettings['characterEdgeStyle'];
      },
      applySetting(value: string): SettingApplicationReport {
        const edgeStyle = EDGE_STYLE_MAP[value];
        if (!edgeStyle) return { success: false, message: `Unknown style: ${value}` };
        return applyVjsSetting({ edgeStyle });
      },
    },

    fontFamily: {
      getCurrentValue(): StorageSettings['fontFamily'] {
        const fontFamily = currentValues['fontFamily'];
        return ((fontFamily != null ? REVERSE_FONT_FAMILY_MAP[fontFamily] : undefined) ??
          'auto') as StorageSettings['fontFamily'];
      },
      applySetting(value: string): SettingApplicationReport {
        const fontFamily = FONT_FAMILY_MAP[value];
        if (!fontFamily) return { success: false, message: `Unknown family: ${value}` };
        return applyVjsSetting({ fontFamily });
      },
    },

    fontSize: {
      getCurrentValue(): StorageSettings['fontSize'] {
        const fontSize = currentValues['fontSize'];
        return ((fontSize != null ? REVERSE_FONT_SIZE_MAP[fontSize] : undefined) ??
          'auto') as StorageSettings['fontSize'];
      },
      applySetting(value: string): SettingApplicationReport {
        const fontSize = FONT_SIZE_MAP[value];
        if (!fontSize) return { success: false, message: `Unknown size: ${value}` };
        return applyVjsSetting({ fontSize });
      },
    },
  },

  /**
   * Mirror the full effective settings into the player's localStorage keys.
   * The player reads `vimeo-ott-player-settings` on mount and applies the
   * persisted color AND opacity, so without mirroring its own persisted
   * values would override the extension after a reload. Settings at
   * 'auto' are hands-off: only the extension's own mirrored value is
   * withdrawn (restoring what the player had before), never a value the
   * player/user saved in the player's menu.
   */
  syncSettings(settings: StorageSettings): void {
    syncLocalStorageForVimeo(toVjsValues(settings));
  },
};
