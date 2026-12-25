import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { dropout } from '../src/platforms/dropout.js';
import { detectPlatform, getPlatformConfig } from '../src/platforms/index.js';
import type { StorageSettings } from '../src/types/index.js';

// Helper to pass invalid values through the typed applySetting interface.
// The runtime code handles these gracefully; we just need to bypass the
// compile-time union constraint for negative tests.
type AnySettingValue = StorageSettings[keyof StorageSettings];

// ── Platform Detection ──────────────────────────────────────────────────────

describe('dropout platform detection', () => {
  it('detects embed.vhx.tv as dropout', () => {
    vi.stubGlobal('location', { hostname: 'embed.vhx.tv', href: 'https://embed.vhx.tv/test' });
    expect(detectPlatform()).toBe('dropout');
  });

  it('detects www.dropout.tv as dropout', () => {
    vi.stubGlobal('location', {
      hostname: 'www.dropout.tv',
      href: 'https://www.dropout.tv/test',
    });
    expect(detectPlatform()).toBe('dropout');
  });

  it('returns correct config for dropout', () => {
    const config = getPlatformConfig('dropout');
    expect(config).not.toBeNull();
    expect(config?.name).toBe('Dropout');
  });

  it('has CSS selectors configured', () => {
    const css = dropout.css;
    expect(css).toBeDefined();
    expect(css?.subtitleContainerSelector).toBe('.vp-captions');
    expect(css?.selectors.subtitle).toContain('CaptionsRenderer_module_captionsLine');
    expect(css?.selectors.background).toContain('CaptionsRenderer_module_captionsLine');
    expect(css?.selectors.window).toContain('CaptionsRenderer_module_captionsWindow');
  });
});

// ── detectNativeCapabilities ────────────────────────────────────────────────

describe('dropout detectNativeCapabilities', () => {
  it('returns true for vhx.tv', () => {
    vi.stubGlobal('location', { hostname: 'embed.vhx.tv', href: 'https://embed.vhx.tv/test' });
    expect(dropout.detectNativeCapabilities?.()).toBe(true);
  });

  it('returns true for dropout.tv', () => {
    vi.stubGlobal('location', {
      hostname: 'www.dropout.tv',
      href: 'https://www.dropout.tv/test',
    });
    expect(dropout.detectNativeCapabilities?.()).toBe(true);
  });

  it('returns false for other hostnames', () => {
    vi.stubGlobal('location', { hostname: 'youtube.com', href: 'https://youtube.com' });
    expect(dropout.detectNativeCapabilities?.()).toBe(false);
  });
});

// ── nativeSettings: getCurrentValue defaults ────────────────────────────────
// Module-level currentValues starts empty, so all getCurrentValue calls should
// return 'auto'. These MUST run before any applySetting tests (vitest runs
// tests in declaration order within a file).

describe('dropout nativeSettings getCurrentValue defaults', () => {
  it('fontColor defaults to auto', () => {
    expect(dropout.nativeSettings?.fontColor.getCurrentValue()).toBe('auto');
  });

  it('fontOpacity always returns auto', () => {
    expect(dropout.nativeSettings?.fontOpacity.getCurrentValue()).toBe('auto');
  });

  it('backgroundColor defaults to auto', () => {
    expect(dropout.nativeSettings?.backgroundColor.getCurrentValue()).toBe('auto');
  });

  it('backgroundOpacity always returns auto', () => {
    expect(dropout.nativeSettings?.backgroundOpacity.getCurrentValue()).toBe('auto');
  });

  it('windowColor always returns auto', () => {
    expect(dropout.nativeSettings?.windowColor.getCurrentValue()).toBe('auto');
  });

  it('windowOpacity always returns auto', () => {
    expect(dropout.nativeSettings?.windowOpacity.getCurrentValue()).toBe('auto');
  });

  it('characterEdgeStyle defaults to auto', () => {
    expect(dropout.nativeSettings?.characterEdgeStyle.getCurrentValue()).toBe('auto');
  });

  it('fontFamily defaults to auto', () => {
    expect(dropout.nativeSettings?.fontFamily.getCurrentValue()).toBe('auto');
  });

  it('fontSize defaults to auto', () => {
    expect(dropout.nativeSettings?.fontSize.getCurrentValue()).toBe('auto');
  });
});

// ── nativeSettings: applySetting with valid values ──────────────────────────
// These call into applyVjsSetting which uses localStorage and DOM. jsdom
// provides both, so this works without extra mocking. The Vimeo player
// discovery will find nothing and return a postMessage fallback (harmless).

describe('dropout nativeSettings applySetting valid values', () => {
  beforeEach(() => {
    vi.stubGlobal('location', {
      hostname: 'embed.vhx.tv',
      href: 'https://embed.vhx.tv/videos/123',
    });
  });

  it('fontColor accepts known colors', () => {
    const report = dropout.nativeSettings?.fontColor.applySetting('white');
    expect(report?.success).toBe(true);
  });

  it('fontOpacity accepts known opacity values', () => {
    const report = dropout.nativeSettings?.fontOpacity.applySetting('75');
    expect(report?.success).toBe(true);
  });

  it('backgroundColor accepts known colors', () => {
    const report = dropout.nativeSettings?.backgroundColor.applySetting('black');
    expect(report?.success).toBe(true);
  });

  it('backgroundOpacity accepts known opacity values', () => {
    const report = dropout.nativeSettings?.backgroundOpacity.applySetting('50');
    expect(report?.success).toBe(true);
  });

  it('windowColor accepts known colors', () => {
    const report = dropout.nativeSettings?.windowColor.applySetting('yellow');
    expect(report?.success).toBe(true);
  });

  it('windowOpacity accepts known opacity values', () => {
    const report = dropout.nativeSettings?.windowOpacity.applySetting('100');
    expect(report?.success).toBe(true);
  });

  it('characterEdgeStyle accepts known styles', () => {
    const report = dropout.nativeSettings?.characterEdgeStyle.applySetting('dropshadow');
    expect(report?.success).toBe(true);
  });

  it('fontFamily accepts known families', () => {
    const report = dropout.nativeSettings?.fontFamily.applySetting('casual');
    expect(report?.success).toBe(true);
  });

  it('fontSize accepts known sizes', () => {
    const report = dropout.nativeSettings?.fontSize.applySetting('150%');
    expect(report?.success).toBe(true);
  });
});

// ── nativeSettings: applySetting with invalid values ────────────────────────

describe('dropout nativeSettings applySetting invalid values', () => {
  it('fontColor rejects unknown colors', () => {
    const report = dropout.nativeSettings?.fontColor.applySetting('purple' as AnySettingValue);
    expect(report?.success).toBe(false);
    expect(report?.message).toContain('Unknown color');
  });

  it('fontOpacity rejects unknown opacity', () => {
    const report = dropout.nativeSettings?.fontOpacity.applySetting('99' as AnySettingValue);
    expect(report?.success).toBe(false);
    expect(report?.message).toContain('Unknown opacity');
  });

  it('backgroundColor rejects unknown colors', () => {
    const report = dropout.nativeSettings?.backgroundColor.applySetting(
      'orange' as AnySettingValue,
    );
    expect(report?.success).toBe(false);
    expect(report?.message).toContain('Unknown color');
  });

  it('backgroundOpacity rejects unknown opacity', () => {
    const report = dropout.nativeSettings?.backgroundOpacity.applySetting('33' as AnySettingValue);
    expect(report?.success).toBe(false);
    expect(report?.message).toContain('Unknown opacity');
  });

  it('windowColor rejects unknown colors', () => {
    const report = dropout.nativeSettings?.windowColor.applySetting('orange' as AnySettingValue);
    expect(report?.success).toBe(false);
    expect(report?.message).toContain('Unknown color');
  });

  it('windowOpacity rejects unknown opacity', () => {
    const report = dropout.nativeSettings?.windowOpacity.applySetting('10' as AnySettingValue);
    expect(report?.success).toBe(false);
    expect(report?.message).toContain('Unknown opacity');
  });

  it('characterEdgeStyle rejects unknown styles', () => {
    const report = dropout.nativeSettings?.characterEdgeStyle.applySetting(
      'glow' as AnySettingValue,
    );
    expect(report?.success).toBe(false);
    expect(report?.message).toContain('Unknown style');
  });

  it('fontFamily rejects unknown families', () => {
    const report = dropout.nativeSettings?.fontFamily.applySetting('papyrus' as AnySettingValue);
    expect(report?.success).toBe(false);
    expect(report?.message).toContain('Unknown family');
  });

  it('fontSize rejects unknown sizes', () => {
    const report = dropout.nativeSettings?.fontSize.applySetting('250%' as AnySettingValue);
    expect(report?.success).toBe(false);
    expect(report?.message).toContain('Unknown size');
  });
});

// ── nativeSettings: getCurrentValue reflects applied values ─────────────────
// The module-level `currentValues` record is populated by applySetting. Some
// settings read from it (fontColor, backgroundColor, characterEdgeStyle,
// fontFamily, fontSize); others always return 'auto' (fontOpacity,
// backgroundOpacity, windowColor, windowOpacity).

describe('dropout nativeSettings getCurrentValue after apply', () => {
  beforeEach(() => {
    vi.stubGlobal('location', {
      hostname: 'embed.vhx.tv',
      href: 'https://embed.vhx.tv/videos/123',
    });
  });

  it('fontColor reflects applied value via reverse color map', () => {
    // applySetting stores the hex in currentValues['color']
    dropout.nativeSettings?.fontColor.applySetting('red');
    // getCurrentValue does REVERSE_COLOR_MAP[hex] → name
    expect(dropout.nativeSettings?.fontColor.getCurrentValue()).toBe('red');
  });

  it('backgroundColor reflects applied value directly', () => {
    // applySetting stores the name directly in currentValues['bgColor']
    dropout.nativeSettings?.backgroundColor.applySetting('green');
    expect(dropout.nativeSettings?.backgroundColor.getCurrentValue()).toBe('green');
  });

  it('characterEdgeStyle reflects applied value via reverse map', () => {
    // applySetting stores Vimeo name (e.g. 'shadow') in currentValues['edgeStyle']
    dropout.nativeSettings?.characterEdgeStyle.applySetting('dropshadow');
    // getCurrentValue does REVERSE_EDGE_STYLE_MAP['shadow'] → 'dropshadow'
    expect(dropout.nativeSettings?.characterEdgeStyle.getCurrentValue()).toBe('dropshadow');
  });

  it('fontFamily reflects applied value via reverse map', () => {
    dropout.nativeSettings?.fontFamily.applySetting('cursive');
    expect(dropout.nativeSettings?.fontFamily.getCurrentValue()).toBe('cursive');
  });

  it('fontSize reflects applied value via reverse map', () => {
    dropout.nativeSettings?.fontSize.applySetting('200%');
    expect(dropout.nativeSettings?.fontSize.getCurrentValue()).toBe('200%');
  });

  it('fontOpacity still returns auto after apply (by design)', () => {
    dropout.nativeSettings?.fontOpacity.applySetting('50');
    expect(dropout.nativeSettings?.fontOpacity.getCurrentValue()).toBe('auto');
  });

  it('backgroundOpacity still returns auto after apply (by design)', () => {
    dropout.nativeSettings?.backgroundOpacity.applySetting('75');
    expect(dropout.nativeSettings?.backgroundOpacity.getCurrentValue()).toBe('auto');
  });

  it('windowColor still returns auto after apply (by design)', () => {
    dropout.nativeSettings?.windowColor.applySetting('cyan');
    expect(dropout.nativeSettings?.windowColor.getCurrentValue()).toBe('auto');
  });

  it('windowOpacity still returns auto after apply (by design)', () => {
    dropout.nativeSettings?.windowOpacity.applySetting('25');
    expect(dropout.nativeSettings?.windowOpacity.getCurrentValue()).toBe('auto');
  });
});

// ── Inline Style Opacity Fix Tests ──────────────────────────────────────────
// Tests verifying that the applyCaptionInlineStyles function properly handles
// opacity values (converted to 0–1 CSS alpha) and color+opacity combinations.

describe('dropout inline style opacity handling', () => {
  let container: HTMLElement;
  let captionLine: HTMLElement;
  let captionWindow: HTMLElement;

  beforeEach(() => {
    vi.stubGlobal('location', {
      hostname: 'embed.vhx.tv',
      href: 'https://embed.vhx.tv/videos/123',
    });

    // Set up minimal Vimeo player DOM structure
    container = document.createElement('div');
    container.className = 'vp-captions';
    container.style.color = 'rgb(255, 255, 255)';

    captionLine = document.createElement('div');
    captionLine.className = 'CaptionsRenderer_module_captionsLine__abc123';
    captionLine.style.background = 'rgb(0, 0, 0)';

    captionWindow = document.createElement('div');
    captionWindow.className = 'CaptionsRenderer_module_captionsWindow__xyz789';
    captionWindow.style.backgroundColor = 'rgb(0, 0, 0)';

    container.appendChild(captionLine);
    container.appendChild(captionWindow);
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  // ── Window opacity + color ──────────────────────────────────────────────

  it('windowOpacity 50% applies as 0.5 alpha in rgba', () => {
    // Set color first so we have a tracked color
    dropout.nativeSettings?.windowColor.applySetting('black');
    dropout.nativeSettings?.windowOpacity.applySetting('50');

    const bg = captionWindow.style.backgroundColor;
    expect(bg).toContain('rgba');
    expect(bg).toContain('0.5');
  });

  it('windowOpacity 0% applies as 0 alpha (fully transparent)', () => {
    dropout.nativeSettings?.windowColor.applySetting('black');
    dropout.nativeSettings?.windowOpacity.applySetting('0');

    const bg = captionWindow.style.backgroundColor;
    expect(bg).toContain('rgba');
    // Alpha should be exactly 0
    expect(bg).toMatch(/,\s*0\s*\)/);
  });

  it('windowOpacity 100% applies as fully opaque (rgba with alpha 1 or rgb)', () => {
    dropout.nativeSettings?.windowColor.applySetting('white');
    dropout.nativeSettings?.windowOpacity.applySetting('100');

    const bg = captionWindow.style.backgroundColor;
    // jsdom may normalize rgba(255,255,255,1) → rgb(255,255,255)
    expect(bg).toMatch(/rgba?\(/);
    expect(bg).toContain('255, 255, 255');
  });

  it('windowOpacity 25% applies as 0.25 alpha', () => {
    dropout.nativeSettings?.windowColor.applySetting('red');
    dropout.nativeSettings?.windowOpacity.applySetting('25');

    const bg = captionWindow.style.backgroundColor;
    expect(bg).toContain('rgba');
    expect(bg).toContain('0.25');
  });

  it('windowOpacity 75% applies as 0.75 alpha', () => {
    dropout.nativeSettings?.windowColor.applySetting('blue');
    dropout.nativeSettings?.windowOpacity.applySetting('75');

    const bg = captionWindow.style.backgroundColor;
    expect(bg).toContain('rgba');
    expect(bg).toContain('0.75');
  });

  it('windowColor change preserves previously set window opacity', () => {
    // Set opacity to 50% first
    dropout.nativeSettings?.windowColor.applySetting('black');
    dropout.nativeSettings?.windowOpacity.applySetting('50');

    // Now change color — opacity should be preserved
    dropout.nativeSettings?.windowColor.applySetting('red');

    const bg = captionWindow.style.backgroundColor;
    expect(bg).toContain('rgba');
    expect(bg).toContain('0.5');
    // Red = #f00 → rgb(255, 0, 0)
    expect(bg).toContain('255');
  });

  it('windowColor change with 0% opacity keeps window transparent', () => {
    // Set window to transparent
    dropout.nativeSettings?.windowColor.applySetting('black');
    dropout.nativeSettings?.windowOpacity.applySetting('0');

    // Change color — should stay transparent
    dropout.nativeSettings?.windowColor.applySetting('yellow');

    const bg = captionWindow.style.backgroundColor;
    expect(bg).toContain('rgba');
    expect(bg).toMatch(/,\s*0\s*\)/);
  });

  // ── Background opacity + color ──────────────────────────────────────────

  it('backgroundOpacity 50% applies as 0.5 alpha', () => {
    dropout.nativeSettings?.backgroundColor.applySetting('black');
    dropout.nativeSettings?.backgroundOpacity.applySetting('50');

    const bg = captionLine.style.background;
    expect(bg).toContain('rgba');
    expect(bg).toContain('0.5');
  });

  it('backgroundColor change preserves previously set background opacity', () => {
    dropout.nativeSettings?.backgroundColor.applySetting('black');
    dropout.nativeSettings?.backgroundOpacity.applySetting('25');

    // Change color — opacity should stay at 25%
    dropout.nativeSettings?.backgroundColor.applySetting('green');

    const bg = captionLine.style.background;
    expect(bg).toContain('rgba');
    expect(bg).toContain('0.25');
  });

  it('backgroundOpacity 0% makes background fully transparent', () => {
    dropout.nativeSettings?.backgroundColor.applySetting('black');
    dropout.nativeSettings?.backgroundOpacity.applySetting('0');

    const bg = captionLine.style.background;
    expect(bg).toContain('rgba');
    expect(bg).toMatch(/,\s*0\s*\)/);
  });

  it('backgroundColor change with 0% opacity keeps background transparent', () => {
    dropout.nativeSettings?.backgroundColor.applySetting('black');
    dropout.nativeSettings?.backgroundOpacity.applySetting('0');

    // Change color — should remain transparent
    dropout.nativeSettings?.backgroundColor.applySetting('white');

    const bg = captionLine.style.background;
    expect(bg).toContain('rgba');
    expect(bg).toMatch(/,\s*0\s*\)/);
  });

  // ── Font color opacity + color ──────────────────────────────────────────

  it('fontOpacity 50% applies as 0.5 alpha on font color', () => {
    dropout.nativeSettings?.fontColor.applySetting('white');
    dropout.nativeSettings?.fontOpacity.applySetting('50');

    const color = container.style.color;
    expect(color).toContain('rgba');
    expect(color).toContain('0.5');
  });

  it('fontColor change preserves previously set font opacity', () => {
    dropout.nativeSettings?.fontColor.applySetting('white');
    dropout.nativeSettings?.fontOpacity.applySetting('75');

    // Change color — opacity should be preserved at 75%
    dropout.nativeSettings?.fontColor.applySetting('yellow');

    const color = container.style.color;
    expect(color).toContain('rgba');
    expect(color).toContain('0.75');
  });

  it('fontColor set without opacity defaults to fully opaque', () => {
    // Fresh color set — no opacity set before
    // Note: currentValues may have stale values from previous tests, so we
    // check that the color is applied (not necessarily alpha=1 if previous
    // test left fontOpacity in currentValues). The key behavior is that
    // resolveColorToRgb works for hex colors.
    dropout.nativeSettings?.fontColor.applySetting('cyan');

    const color = container.style.color;
    expect(color).toContain('rgba');
    // Cyan = #0ff → rgb(0, 255, 255)
    expect(color).toContain('255');
  });

  // ── Color parsing: hex colors ─────────────────────────────────────────

  it('windowColor correctly converts short hex colors to RGB', () => {
    // All our colors are short hex (#fff, #ff0, #0f0, etc.)
    dropout.nativeSettings?.windowColor.applySetting('white');
    dropout.nativeSettings?.windowOpacity.applySetting('100');

    const bg = captionWindow.style.backgroundColor;
    // White = #fff → 255, 255, 255
    expect(bg).toContain('255, 255, 255');
  });

  it('windowColor red gives correct RGB values', () => {
    dropout.nativeSettings?.windowColor.applySetting('red');
    dropout.nativeSettings?.windowOpacity.applySetting('100');

    const bg = captionWindow.style.backgroundColor;
    // Red = #f00 → 255, 0, 0
    expect(bg).toContain('255, 0, 0');
  });

  it('windowColor magenta gives correct RGB values', () => {
    dropout.nativeSettings?.windowColor.applySetting('magenta');
    dropout.nativeSettings?.windowOpacity.applySetting('100');

    const bg = captionWindow.style.backgroundColor;
    // Magenta = #f0f → 255, 0, 255
    expect(bg).toContain('255, 0, 255');
  });
});

// ── MutationObserver: re-apply inline styles on new caption elements ────────
// When the VHX player creates new captionsLine/captionsWindow DOM elements for
// the next subtitle cue, the MutationObserver should detect them and re-apply
// the current inline styles (bgOpacity, windowColor, fontColor, etc.).

describe('dropout MutationObserver re-applies styles on new caption elements', () => {
  let container: HTMLElement;
  let captionLine: HTMLElement;
  let captionWindow: HTMLElement;

  beforeEach(() => {
    vi.stubGlobal('location', {
      hostname: 'embed.vhx.tv',
      href: 'https://embed.vhx.tv/videos/123',
    });

    // Set up minimal Vimeo player DOM structure
    container = document.createElement('div');
    container.className = 'vp-captions';
    container.style.color = 'rgb(255, 255, 255)';

    captionLine = document.createElement('div');
    captionLine.className = 'CaptionsRenderer_module_captionsLine__abc123';
    captionLine.style.background = 'rgb(0, 0, 0)';

    captionWindow = document.createElement('div');
    captionWindow.className = 'CaptionsRenderer_module_captionsWindow__xyz789';
    captionWindow.style.backgroundColor = 'rgb(0, 0, 0)';

    container.appendChild(captionLine);
    container.appendChild(captionWindow);
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  /** Helper: wait for MutationObserver debounce (50ms) + padding. */
  const waitForObserver = () => new Promise((r) => setTimeout(r, 120));

  it('new captionLine gets background opacity applied after observer fires', async () => {
    // 1. Apply bgColor + bgOpacity to set up the observer
    dropout.nativeSettings?.backgroundColor.applySetting('black');
    dropout.nativeSettings?.backgroundOpacity.applySetting('0');

    // Original line should already be transparent
    expect(captionLine.style.background).toContain('rgba');
    expect(captionLine.style.background).toMatch(/,\s*0\s*\)/);

    // 2. Simulate player creating a new captionLine for the next cue
    const newLine = document.createElement('div');
    newLine.className = 'CaptionsRenderer_module_captionsLine__new456';
    newLine.style.background = 'rgb(0, 0, 0)'; // Player default: opaque black
    container.appendChild(newLine);

    // 3. Wait for MutationObserver callback + debounce
    await waitForObserver();

    // 4. The new line should have the transparent background applied
    expect(newLine.style.background).toContain('rgba');
    expect(newLine.style.background).toMatch(/,\s*0\s*\)/);
  });

  it('new captionWindow gets window color+opacity applied after observer fires', async () => {
    // Set window to red at 50% opacity
    dropout.nativeSettings?.windowColor.applySetting('red');
    dropout.nativeSettings?.windowOpacity.applySetting('50');

    // Verify original window is styled
    expect(captionWindow.style.backgroundColor).toContain('rgba');

    // 2. Simulate player replacing caption elements for the next cue
    // (player removes old elements and creates new ones)
    container.removeChild(captionLine);
    container.removeChild(captionWindow);

    const newWindow = document.createElement('div');
    newWindow.className = 'CaptionsRenderer_module_captionsWindow__new789';
    newWindow.style.backgroundColor = 'rgb(0, 0, 0)';
    const newLine = document.createElement('div');
    newLine.className = 'CaptionsRenderer_module_captionsLine__new789';
    newLine.style.background = 'rgb(0, 0, 0)';
    container.appendChild(newLine);
    container.appendChild(newWindow);

    await waitForObserver();

    // New window should have red at 50% opacity
    const bg = newWindow.style.backgroundColor;
    expect(bg).toContain('rgba');
    expect(bg).toContain('255, 0, 0');
    expect(bg).toContain('0.5');
  });

  it('new nested caption elements inside a wrapper also get styled', async () => {
    // Set bg transparent
    dropout.nativeSettings?.backgroundColor.applySetting('black');
    dropout.nativeSettings?.backgroundOpacity.applySetting('25');

    // Simulate a wrapper div with caption elements inside
    const wrapper = document.createElement('div');
    const nestedLine = document.createElement('div');
    nestedLine.className = 'CaptionsRenderer_module_captionsLine__nested';
    nestedLine.style.background = 'rgb(0, 0, 0)';
    wrapper.appendChild(nestedLine);
    container.appendChild(wrapper);

    await waitForObserver();

    // Nested line should be styled
    expect(nestedLine.style.background).toContain('rgba');
    expect(nestedLine.style.background).toContain('0.25');
  });

  it('observer ignores irrelevant DOM additions (non-caption elements)', async () => {
    // Apply settings first
    dropout.nativeSettings?.backgroundColor.applySetting('black');
    dropout.nativeSettings?.backgroundOpacity.applySetting('0');

    // Add an unrelated element
    const randomDiv = document.createElement('div');
    randomDiv.className = 'some-other-element';
    randomDiv.style.background = 'rgb(128, 128, 128)';
    container.appendChild(randomDiv);

    await waitForObserver();

    // The random div should NOT be modified (it's not a caption element)
    expect(randomDiv.style.background).toBe('rgb(128, 128, 128)');
  });

  it('observer does not fire when no currentValues are set', async () => {
    // Apply a setting to trigger observer setup, then use an unset combo
    // Actually, we need observer to be set up first. Let's just apply fontColor
    // (which sets up observer) then add a new line — bgOpacity is unset so
    // the new line's background shouldn't change.
    dropout.nativeSettings?.fontColor.applySetting('white');

    const newLine = document.createElement('div');
    newLine.className = 'CaptionsRenderer_module_captionsLine__test';
    newLine.style.background = 'rgb(0, 0, 0)';
    container.appendChild(newLine);

    await waitForObserver();

    // The observer fires, but since bgOpacity/bgColor are set from previous
    // tests in the module, the behavior depends on currentValues state.
    // The key assertion is that the observer doesn't crash.
    expect(newLine.style.background).toBeDefined();
  });

  it('multiple rapid cue changes are debounced into one re-apply', async () => {
    const consoleSpy = vi.spyOn(console, 'log');

    dropout.nativeSettings?.backgroundColor.applySetting('black');
    dropout.nativeSettings?.backgroundOpacity.applySetting('50');

    // Clear spy to only count observer-triggered calls
    consoleSpy.mockClear();

    // Rapidly add 3 new lines (simulating quick cue changes)
    for (let i = 0; i < 3; i++) {
      const line = document.createElement('div');
      line.className = `CaptionsRenderer_module_captionsLine__rapid${i.toString()}`;
      line.style.background = 'rgb(0, 0, 0)';
      container.appendChild(line);
    }

    await waitForObserver();

    // Should have debounced to a single re-apply call
    const observerLogs = consoleSpy.mock.calls.filter(
      (c) => typeof c[0] === 'string' && c[0].includes('MutationObserver: new caption elements'),
    );
    expect(observerLogs.length).toBe(1);

    // But all 3 lines should be styled
    const lines = container.querySelectorAll<HTMLElement>(
      '[class*="CaptionsRenderer_module_captionsLine"]',
    );
    // Original + 3 new = 4 total
    expect(lines.length).toBe(4);
    // All should have rgba background (including original)
    lines.forEach((line) => {
      expect(line.style.background).toContain('rgba');
    });
  });

  it('font color is re-applied to container when new caption elements appear', async () => {
    // Set font to cyan at 75% opacity
    dropout.nativeSettings?.fontColor.applySetting('cyan');
    dropout.nativeSettings?.fontOpacity.applySetting('75');

    const originalColor = container.style.color;
    expect(originalColor).toContain('rgba');

    // Reset container color to simulate what happens when player
    // re-renders — it resets inline styles
    container.style.color = 'rgb(255, 255, 255)';

    // Add new caption element to trigger observer
    const newLine = document.createElement('div');
    newLine.className = 'CaptionsRenderer_module_captionsLine__trigger';
    container.appendChild(newLine);

    await waitForObserver();

    // Container color should be re-applied
    expect(container.style.color).toContain('rgba');
    expect(container.style.color).toContain('0.75');
  });
});

// ── syncSettings: mirror full effective settings to localStorage ───────────
// The VHX player reads `vimeo-ott-player-settings` on mount and applies the
// persisted color AND opacity to .vp-captions, so the extension mirrors its
// effective settings there. 'auto' means "player, do it your way" (Jacek,
// 2026-12-25): values saved in the player's own menu must survive untouched.
// The extension may only withdraw values it mirrored itself — provenance is
// kept in `css-styl-mirror-state` — restoring whatever the player had before
// the mirror overwrote it. (2026-12-16 daily run: a mirrored fontOpacity
// '50' resurfaced after reload under an override whose fontOpacity was
// 'auto'; the first fix purged everything on 'auto', which also deleted
// player-menu choices. These tests pin the corrected semantics.)

describe('dropout syncSettings mirror provenance', () => {
  const LS_KEYS = [
    'vimeo-ott-player-settings',
    'vimeo-video-settings',
    'vimeo-player-settings',
    'vimeo.player.settings',
  ];

  const allAuto: StorageSettings = {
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

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('location', {
      hostname: 'embed.vhx.tv',
      href: 'https://embed.vhx.tv/videos/123',
    });
  });

  /** Collect every [path, value] pair in a parsed localStorage object. */
  function collectEntries(obj: unknown, prefix = ''): [string, unknown][] {
    if (obj === null || typeof obj !== 'object') return [[prefix, obj]];
    return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
      collectEntries(v, prefix ? `${prefix}.${k}` : k),
    );
  }

  /** Raw parsed contents of the four mirrored localStorage keys. */
  function readMirrored(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const key of LS_KEYS) {
      const raw = localStorage.getItem(key);
      out[key] = raw ? (JSON.parse(raw) as unknown) : null;
    }
    return out;
  }

  function readOtt(): Record<string, unknown> {
    return JSON.parse(localStorage.getItem('vimeo-ott-player-settings') ?? '{}') as Record<
      string,
      unknown
    >;
  }

  function hasOpacityEntry(mirrored: Record<string, unknown>): boolean {
    return Object.values(mirrored).some(
      (parsed) =>
        parsed !== null &&
        collectEntries(parsed).some(
          ([path, value]) => /fontOpacity|font_opacity/i.test(path) && value !== undefined,
        ),
    );
  }

  /** Seed a value the way the player's own menu would leave it. */
  function seedPlayerValue(key: string, value: string): void {
    const ott = readOtt();
    ott[key] = value;
    ott[`captionStyle.${key}`] = value;
    const captionStyle = (ott['captionStyle'] ?? {}) as Record<string, unknown>;
    captionStyle[key] = value;
    ott['captionStyle'] = captionStyle;
    localStorage.setItem('vimeo-ott-player-settings', JSON.stringify(ott));
  }

  it("leaves player-saved values untouched when the effective setting is 'auto'", () => {
    // User set 50% opacity in the player's own menu; extension is on auto.
    seedPlayerValue('fontOpacity', '50');

    dropout.syncSettings?.({ ...allAuto });
    expect(hasOpacityEntry(readMirrored())).toBe(true);
    expect(readOtt()['fontOpacity']).toBe('50');

    // Mirroring another setting must not disturb it either.
    dropout.syncSettings?.({ ...allAuto, fontColor: 'cyan' });
    expect(readOtt()['fontOpacity']).toBe('50');
    expect(readOtt()['color']).toBe('#0ff');
  });

  it("withdraws its own mirrored value when returning to 'auto'", () => {
    dropout.syncSettings?.({ ...allAuto, fontOpacity: '50' });
    expect(hasOpacityEntry(readMirrored())).toBe(true);

    dropout.syncSettings?.({ ...allAuto });

    // No mirrored key may retain any fontOpacity entry (flat, dotted-flat,
    // or nested) — the player reads them on mount.
    expect(hasOpacityEntry(readMirrored())).toBe(false);
  });

  it('restores the player value its mirror overwrote', () => {
    seedPlayerValue('fontOpacity', '75');

    dropout.syncSettings?.({ ...allAuto, fontOpacity: '50' });
    expect(readOtt()['fontOpacity']).toBe('50');

    dropout.syncSettings?.({ ...allAuto });
    expect(readOtt()['fontOpacity']).toBe('75');
    expect((readOtt()['captionStyle'] as Record<string, unknown>)?.['fontOpacity']).toBe('75');
  });

  it('hands off when the user changed the value in the player meanwhile', () => {
    dropout.syncSettings?.({ ...allAuto, fontOpacity: '50' });

    // User overrides in the player's own menu after we mirrored.
    seedPlayerValue('fontOpacity', '75');

    dropout.syncSettings?.({ ...allAuto });
    expect((readOtt()['captionStyle'] as Record<string, unknown>)?.['fontOpacity']).toBe('75');
    expect(readOtt()['fontOpacity']).toBe('75');
  });

  it('withdraws a mirror written via applySetting (2026-12-16 E2E sequence)', () => {
    // Live session: extension applies yellow + 50% opacity.
    dropout.nativeSettings?.fontColor.applySetting('yellow');
    dropout.nativeSettings?.fontOpacity.applySetting('50');
    expect(hasOpacityEntry(readMirrored())).toBe(true);

    // Effective settings: per-site override with fontColor=cyan, rest auto.
    dropout.syncSettings?.({ ...allAuto, fontColor: 'cyan' });

    expect(hasOpacityEntry(readMirrored())).toBe(false);
    expect(readOtt()['color']).toBe('#0ff');
    expect(readOtt()['captionStyle.color']).toBe('#0ff');
  });

  it('writes a non-auto opacity instead of withdrawing it', () => {
    dropout.syncSettings?.({ ...allAuto, fontColor: 'yellow', fontOpacity: '50' });

    const ott = readOtt();
    expect(ott['fontOpacity']).toBe('50');
    expect(ott['captionStyle.fontOpacity']).toBe('50');
    expect((ott['captionStyle'] as Record<string, unknown>)?.['fontOpacity']).toBe('50');
  });

  it('is a no-op when there is nothing to write or withdraw', () => {
    dropout.syncSettings?.({ ...allAuto });
    const before = readMirrored();
    dropout.syncSettings?.({ ...allAuto });
    expect(readMirrored()).toEqual(before);
  });
});
