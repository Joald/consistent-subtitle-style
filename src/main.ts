import { loadSettings, Settings, loadActivePreset, DEFAULTS } from './storage.js';
import { detectPlatform, getPlatformConfig } from './platforms/index.js';
import { debug } from './debug.js';
import { CSS_SETTING_MAPPINGS, generateCombinedCssRules } from './css-mappings.js';
import { getEffectiveSettings } from './site-settings.js';
import type {
  StorageSettings,
  PlatformConfig,
  ApplicationLog,
  Platform,
  ExtendedWindow,
  AppliesTo,
} from './types/index.js';

type DebugWindow = typeof window & { subtitleStylerDebug?: () => Record<string, unknown> };

class SubtitleStylerApp {
  private currentSettings: StorageSettings = {
    characterEdgeStyle: 'auto',
    backgroundOpacity: 'auto',
    windowOpacity: 'auto',
    fontColor: 'auto',
    fontOpacity: 'auto',
    backgroundColor: 'auto',
    windowColor: 'auto',
    fontFamily: 'auto',
    fontSize: 'auto',
  };
  private settings = new Settings(this.currentSettings);
  private currentPlatform: Platform | 'unknown' = 'unknown';
  private platformConfig: PlatformConfig | null = null;
  private applicationLog: ApplicationLog = {};
  private styleElement: HTMLStyleElement | null = null;
  private shadowStyleElement: HTMLStyleElement | null = null;
  private shadowHost: Element | null = null;

  constructor() {
    this.setupDebug();
    this.setupMessageListener();
    this.setupMutationObserver();
  }

  private setupMutationObserver(): void {
    let timeout: number | null = null;
    const observer = new MutationObserver((mutations) => {
      // Only watch for DOM changes on platforms that need re-application:
      // - Platforms with native settings (need to re-apply when new player appears)
      // - Platforms with shadow DOM hosts (need to inject CSS into new shadow roots)
      const hasNative = !!this.platformConfig?.nativeSettings;
      const hasShadow = !!this.platformConfig?.css?.shadowHost;
      if (!hasNative && !hasShadow) return;

      let shouldReapply = false;

      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;

          // Check for video player elements (for native settings platforms)
          if (
            hasNative &&
            (node.tagName === 'VIDEO' ||
              node.querySelector('video') ||
              node.classList.contains('html5-video-player') ||
              node.classList.contains('vp-player') ||
              node.classList.contains('vjs-player') ||
              node.querySelector('.html5-video-player, .vp-player, .vjs-player'))
          ) {
            shouldReapply = true;
            break;
          }

          // Check for shadow host elements (e.g. disney-web-player)
          if (hasShadow) {
            const shadowHostTag = this.platformConfig?.css?.shadowHost;
            if (
              shadowHostTag &&
              (node.tagName.toLowerCase() === shadowHostTag.toLowerCase() ||
                node.querySelector(shadowHostTag))
            ) {
              shouldReapply = true;
              break;
            }
          }
        }
        if (shouldReapply) break;
      }

      if (shouldReapply) {
        if (timeout) window.clearTimeout(timeout);
        timeout = window.setTimeout(() => {
          debug.log('New player or shadow host detected via MutationObserver, re-applying styles');
          this.applyStyles();
          timeout = null;
        }, 500);
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  private setupDebug(): void {
    (window as DebugWindow).subtitleStylerDebug = (): Record<string, unknown> => {
      return {
        platform: this.currentPlatform,
        settings: this.currentSettings,
        log: this.applicationLog,
        config: this.platformConfig,
        status: 'loading',
        chromeAPIs: typeof chrome !== 'undefined',
        playerElement: !!document.querySelector('#movie_player'),
        storageBridge: !!(window as ExtendedWindow).subtitleStylerBridge,
      };
    };
  }

  private processSettings(
    platform: PlatformConfig,
    extensionSettings: StorageSettings,
  ): {
    key: keyof StorageSettings;
    value: StorageSettings[keyof StorageSettings];
    type: 'native' | 'css';
  }[] {
    const toApply: {
      key: keyof StorageSettings;
      value: StorageSettings[keyof StorageSettings];
      type: 'native' | 'css';
    }[] = [];

    for (const [settingKey, settingValue] of Object.entries(extensionSettings)) {
      const key = settingKey as keyof StorageSettings;
      const value = settingValue as StorageSettings[keyof StorageSettings];

      if (value === 'auto') continue;

      if (platform.nativeSettings?.[key]) {
        const hasNativeCapabilities =
          platform.detectNativeCapabilities === undefined || platform.detectNativeCapabilities();

        if (hasNativeCapabilities) {
          const config = platform.nativeSettings[key];
          const currentValue = config.getCurrentValue();

          if (currentValue !== undefined && currentValue === value) {
            continue;
          }

          toApply.push({ key, value, type: 'native' });
          // If we successfully identified a native setting to apply, we prefer it
          // over a CSS fallback to avoid double-application/compounding.
          continue;
        }
      }

      if (platform.css?.selectors) {
        toApply.push({ key, value, type: 'css' });
      }
    }

    return toApply;
  }

  private applyStyles(): void {
    console.log('[CSS-STYL] app.applyStyles() called');
    if (!this.platformConfig) {
      console.warn('[CSS-STYL] applyStyles failed: No platform configuration found');
      return;
    }

    const toApply = this.processSettings(this.platformConfig, this.currentSettings);
    console.log('[CSS-STYL] Settings to apply:', toApply);

    for (const { key } of toApply) {
      this.applicationLog[key] = { success: false };
    }

    const cssByAppliesTo: Partial<
      Record<AppliesTo, Partial<Record<keyof StorageSettings, string>>>
    > = {};

    for (const { key, value, type } of toApply) {
      if (type === 'native' && this.platformConfig.nativeSettings?.[key]) {
        const config = this.platformConfig.nativeSettings[key];
        const report = config.applySetting(value);
        if (this.applicationLog[key]) {
          this.applicationLog[key].success = report.success;
          this.applicationLog[key].details = report.message;
        }
      } else if (type === 'css' && this.platformConfig.css?.selectors) {
        const mapping = CSS_SETTING_MAPPINGS[key];
        const group = mapping.appliesTo;
        const groupSettings = (cssByAppliesTo[group] ??= {});
        groupSettings[key] = value as string;

        if (this.applicationLog[key]) {
          this.applicationLog[key].success = true;
          this.applicationLog[key].details = 'CSS rule queued';
        }
      }
    }

    // Mirror the full effective settings into any platform-owned persistence
    // channel (e.g. Dropout's VHX localStorage keys). Settings at 'auto'
    // are hands-off there: the platform withdraws only its own mirrored
    // values, never ones the player/user saved. Runs on init and on every
    // settings change.
    this.platformConfig.syncSettings?.(this.currentSettings);

    // Special handling for fontSize on CSS-only platforms:
    // CSS `font-size: 150%` is relative to the PARENT element's font-size, not
    // the element's own computed size. On platforms like Netflix that set absolute
    // font sizes (e.g. 2.8vw), our percentage override would produce tiny text
    // (150% of body's 16px = 24px, instead of 150% of 2.8vw ≈ 54px).
    // Fix: use `transform: scale(X)` on the subtitle container, which acts as a
    // true visual multiplier regardless of the original font-size.
    let fontSizeScaleFactor: number | null = null;
    if (cssByAppliesTo.subtitle?.fontSize) {
      const sizeValue = cssByAppliesTo.subtitle.fontSize;
      const percentage = parseInt(sizeValue);
      if (!isNaN(percentage) && percentage !== 100) {
        fontSizeScaleFactor = percentage / 100;
      }
      // Remove fontSize from the subtitle group so it doesn't generate
      // a broken `font-size: X%` rule
      delete cssByAppliesTo.subtitle.fontSize;
    }

    const cssRules: string[] = [];

    if (this.platformConfig.baselineCss && this.platformConfig.css?.selectors) {
      const { baselineCss } = this.platformConfig;
      const selectors = this.platformConfig.css.selectors;
      if (baselineCss.subtitle && selectors.subtitle) {
        cssRules.push(`${selectors.subtitle} { ${baselineCss.subtitle} }`);
      }
      if (baselineCss.background && selectors.background) {
        cssRules.push(`${selectors.background} { ${baselineCss.background} }`);
      }
      if (baselineCss.window && selectors.window) {
        cssRules.push(`${selectors.window} { ${baselineCss.window} }`);
      }
    }

    if (this.platformConfig.css?.selectors) {
      const selectors = this.platformConfig.css.selectors;
      for (const group of Object.keys(cssByAppliesTo)) {
        const appliesTo = group as AppliesTo;
        const selector = selectors[appliesTo];
        const settings = cssByAppliesTo[appliesTo];
        if (settings) {
          const combinedRules = generateCombinedCssRules(appliesTo, settings);
          if (combinedRules.length > 0) {
            cssRules.push(`${selector} { ${combinedRules.join(' ')} }`);
          }
        }
      }
    }

    // Apply fontSize as transform: scale() on the subtitle container
    if (fontSizeScaleFactor !== null && this.platformConfig.css?.subtitleContainerSelector) {
      const containerSelector = this.platformConfig.css.subtitleContainerSelector;
      cssRules.push(
        `${containerSelector} { transform: scale(${fontSizeScaleFactor.toString()}) !important; transform-origin: center bottom !important; }`,
      );
    }

    this.injectCssRules(cssRules);
  }

  private injectCssRules(rules: string[]): void {
    const cssText = rules.join('\n');

    // Always inject into document head for non-shadow-DOM elements
    if (!this.styleElement) {
      this.styleElement = document.createElement('style');
      this.styleElement.id = 'subtitle-styler-dynamic-styles';
      document.head.appendChild(this.styleElement);
    }
    this.styleElement.textContent = cssText;

    // If the platform uses a shadow DOM host, also inject into the shadow root
    if (this.platformConfig?.css?.shadowHost) {
      this.injectIntoShadowRoot(cssText);
    }
  }

  /**
   * Injects CSS rules into the shadow root of the platform's shadow host element.
   * Disney+ (and potentially other platforms) render subtitles inside a custom
   * element's Shadow DOM, so regular document-level styles can't reach them.
   */
  private injectIntoShadowRoot(cssText: string): void {
    const shadowHostTag = this.platformConfig?.css?.shadowHost;
    if (!shadowHostTag) return;

    const hostElement = document.querySelector(shadowHostTag);
    if (!hostElement?.shadowRoot) {
      // Shadow host not yet in DOM or has no shadow root — will retry on next
      // MutationObserver tick or applyStyles call.
      return;
    }

    this.shadowHost = hostElement;

    if (this.shadowStyleElement?.parentNode !== hostElement.shadowRoot) {
      this.shadowStyleElement = document.createElement('style');
      this.shadowStyleElement.id = 'subtitle-styler-shadow-styles';
      hostElement.shadowRoot.appendChild(this.shadowStyleElement);
    }
    this.shadowStyleElement.textContent = cssText;
  }

  public async initialize(): Promise<void> {
    console.log('[CSS-STYL] SubtitleStylerApp initializing...');
    try {
      this.currentPlatform = detectPlatform();
      console.log(
        `[CSS-STYL] Detected platform: ${this.currentPlatform} for host: ${window.location.host}`,
      );
      this.platformConfig = getPlatformConfig(this.currentPlatform);

      if (!this.platformConfig) {
        debug.error(`No configuration found for platform: ${this.currentPlatform}`);
        return;
      }

      this.currentSettings = await loadSettings();
      this.settings = new Settings(this.currentSettings);

      // Check for per-site override; use it if available, else use global settings.
      const effective = await getEffectiveSettings(
        this.currentPlatform,
        () => Promise.resolve(this.currentSettings),
        loadActivePreset,
      );
      if (effective.isOverride) {
        this.currentSettings = effective.settings;
        this.settings = new Settings(this.currentSettings);
      }

      this.applyStyles();

      debug.log(
        `Extension initialized - Platform: ${this.currentPlatform}, settings: ${Object.entries(
          this.currentSettings,
        )
          .filter(([, v]) => v !== 'auto')
          .map(([k, v]) => `${k}=${String(v)}`)
          .join(', ')}`,
      );
    } catch (error) {
      debug.error('Failed to initialize extension:', error);

      (window as DebugWindow).subtitleStylerDebug = (): Record<string, unknown> => {
        return {
          error: error instanceof Error ? error.message : String(error),
          platform: this.currentPlatform,
          settings: this.currentSettings,
          log: this.applicationLog,
          config: this.platformConfig,
        };
      };
    }
  }

  private setupMessageListener(): void {
    window.addEventListener('message', (event: MessageEvent<{ type?: string; data?: unknown }>) => {
      // For subtitleStylerChanged, accept messages from parent/sibling frames too
      // (injection.ts in the top frame relays storage changes to VHX iframes).
      // For other message types (bridge requests), require same-window origin.
      if (event.data.type === 'subtitleStylerChanged') {
        // Accept from any source — the message type is specific enough.
        const changes = event.data.data as Record<string, { newValue?: unknown }>;

        const settingKeys = Object.keys(changes) as (keyof StorageSettings)[];
        settingKeys.forEach((key) => {
          if (key in this.currentSettings) {
            // Depending on how bridge sends it, it might be { newValue: "dropshadow" }
            const change = changes[key];
            // A removed key (storage.clear()/remove()) carries no newValue —
            // fall back to the default instead of keeping the stale value.
            const newValue = (change?.newValue ?? DEFAULTS[key]) as string;
            if (this.settings.set(key, newValue)) {
              this.currentSettings = this.settings.toObject();
            }
          }
        });

        if (this.platformConfig) {
          try {
            this.applyStyles();
          } catch (error) {
            debug.error(`Failed to apply updated styles on ${this.platformConfig.name}:`, error);
          }
        }
      }
    });

    // YouTube SPA navigation support
    window.addEventListener('yt-navigate-finish', () => {
      if (this.currentPlatform === 'youtube') {
        debug.log('YouTube navigation detected, re-applying styles');
        this.applyStyles();
      }
    });
  }
}

const app = new SubtitleStylerApp();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    void app.initialize();
  });
} else {
  void app.initialize();
}
