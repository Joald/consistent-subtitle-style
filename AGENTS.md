# Consistent Subtitle Style - AGENTS.md

Chrome extension that provides persistent subtitle styling across streaming platforms

## Quick Architecture

> **IIFE scripts** (bridge.ts, injection.ts) run in page context via postMessage to polyfill chrome.storage APIs.

```
src/
├── main.ts          # Orchestration: platform detection, setting application, observers
├── debug.ts         # Debug logging utilities (debug.log, debug.error, debug.warn)
├── platforms/
│   ├── index.ts     # Platform registry, detection, and CSS helpers
│   ├── youtube.ts   # YouTube-specific per-setting configuration (native player API)
│   └── dropout.ts   # Dropout.tv-specific per-setting configuration (Video.js API via embed.vhx.tv)
├── storage.ts       # Type-safe Chrome storage with StorageSettings interface
├── ui/              # interface for changing the settings
│   ├── popup.ts
│   ├── index.html
│   └── styles.css
├── types/index.ts   # TypeScript type definitions including PlatformSettingConfig
├── bridge.ts        # IIFE: Polyfills chrome.storage APIs in page context via postMessage
├── injection.ts     # IIFE: Entry point - injects bridge, then loads main scripts sequentially
dist/                # Build output (load this folder in Chrome)
```

## Core Features

- **Per-Platform Per-Setting Strategy**: Each setting on each platform chooses optimal method (native vs CSS)
- **Comprehensive Styling**: Supports font family, size, color, opacity, edge style, background/window color and opacity.
- **YouTube Native Integration**: Uses YouTube's internal player API for seamless, non-intrusive styling.
- **Dropout.tv Native Integration**: Uses Video.js `textTrackSettings` API (`setValues`/`updateDisplay`) via the `embed.vhx.tv` cross-origin iframe. Content scripts must match `embed.vhx.tv` directly — the player does not live on `watch.dropout.tv`.
- **Dynamic Style Injection**: CSS styling is now done via an injected `<style>` tag, avoiding performance issues with layout thrashing from MutationObservers.
- **Type Safety**: Full TypeScript with strict interfaces
- **Persistent Settings**: Chrome storage with validation

## Product Constraints

Decisions issued by Jacek. Changes to this extension — product or tests — must stay within these constraints. If a needed decision does not follow from them, flag it to Jacek instead of committing.

- **`auto` means hands off.** Setting a value to `auto` hands control to the player; the resulting state is nondetermined from the extension's point of view (2026-12-25). For `auto` settings the extension must not touch the player's own storage at all: never delete values the user saved in the player's menu, never restore earlier settings, no snapshots or provenance machinery. Two changes that violated this — purging player storage entries on `auto` (`34027c7`) and provenance-based withdrawal/restore (`1f1d8bb`) — were reverted on 2026-12-25. Do not reintroduce them.
- **E2E assertions cover constraints only.** An outcome that is merely an accident of a site's architecture under an `auto` setting (e.g. rendered alpha while opacity is `auto`) gets no assertion. For an actual non-`auto` setting, do verify that the site's architecture behaves as expected so our changes take effect (e.g. alpha assertions where opacity is explicitly set stay).

## Development Commands

### Build System

```bash
# Install dependencies
npm install

# Default build (development with source maps)
npm run build

# Production build (minified)
npm run build:prod

# Watch mode (automatically rebuilds on changes)
npm run watch

# Type checking only
npm run typecheck

# Clean build directory
npm run clean
```

### Loading Extension

```bash
npm run build
# Load in Chrome: Extensions > Load unpacked > select dist/ folder

# For auto-rebuild on changes:
npm run watch
```

### Testing & Debugging

```bash
npm run typecheck
npm test         # Run unit tests
npm run test:watch  # Run tests in watch mode
subtitleStylerDebug()  # Console: shows typed state and stats
```

### Logo Icons

Extension icons are generated from HTML files using Puppeteer during build.

**Source files:** `images/logo-16.html`, `images/logo-48.html`, `images/logo-128.html`, `images/logo-512.html`

**Generated files:** `dist/images/logo-16.png`, `dist/images/logo-48.png`, `dist/images/logo-128.png`, `dist/images/logo-512.png`

**Sizes:**

- **16x16**: Three letters "C", "S", "S" arranged in a staggered layout (C mid-left, S center-low, S top-right), each with different text-shadow styles
- **48x48**: Same staggered layout as 16x16, scaled up
- **128x128**: Full text "Consistent Subtitle Style" with three lines, each styled differently
- **512x512**: Same as 128x128, used for README header

**Text-shadow styles used (from extension's characterEdgeStyle options):**

- **Raised**: White shadow on all corners (used on first word/letter)
- **Outline**: Black outline around text (used on second word/letter)
- **Drop shadow**: Dark shadow offset (used on third word/letter)

**To modify icons:**

1. Edit the corresponding HTML file in `images/`
2. Run `npm run build` - Puppeteer will regenerate PNGs automatically
3. PNGs are generated fresh each build (not committed to repo)

## Agent Development Guidelines

### When Working With This TypeScript Codebase

#### Code Quality Standards

- **TypeScript**: Use strict mode and proper type annotations
- **ES6+ Features**: Modern JavaScript with type safety
- **Error Handling**: Typed Chrome API calls with proper error boundaries
- **Console Logging**: Use `debug.log()` instead of `console.log()` for all logging. The `debug.log()` function only outputs when DEBUG mode is enabled. Note: IIFE scripts (bridge.ts, injection.ts) cannot import debug and should keep `console.log()` for critical initialization messages.
- **Interface Design**: Define clear interfaces for all major data structures

#### Adding New Platform Support

In `src/platforms/index.ts`, add to PLATFORMS:

```typescript
newplatform: {
  name: 'New Platform',
  css: {
    subtitleContainerSelector: '.video-player',
    selectors: {
      subtitle: '.subtitle-text',
      background: '.subtitle-background',
      window: '.subtitle-window'
    }
  },
  detectNativeCapabilities: () => false,
  getCurrentNativeSettings: () => null
}
```

**Note:** Provide a `css` configuration for platforms that need CSS manipulation via injected `<style>` tags. Use `nativeSettings` when APIs are available (like YouTube or Dropout/Video.js).

**Dropout/VHX specifics:** The player runs inside a cross-origin iframe (`embed.vhx.tv`). The Video.js `textTrackSettings` API is used: `player.textTrackSettings.setValues(values)` then `player.textTrackSettings.updateDisplay()`. Key value format differences vs YouTube: opacity is coarse (0/0.5/1 only), `outline` maps to `'uniform'`, font families use camelCase strings, `fontPercent` is a Number (`null` = 100% default).

#### Testing New Features

1. Run `npm run typecheck` to verify type safety
2. Run `npm test` to run unit tests
3. Run `npm run build` to ensure compilation works
4. Load dist/ folder in Chrome developer mode
5. Test on target streaming platforms
6. Use `subtitleStylerDebug()` for typed state verification
7. Check console for typed debug information

#### Type Safety Checklist

- All functions have proper return type annotations
- Chrome API calls are typed correctly
- Storage operations use StorageSettings interface
- Platform configurations implement PlatformConfig interface
- Error handling includes proper type information
- No `any` types (except where unavoidable)

### Security & Performance

- **Local Processing**: All logic runs locally
- **Minimal Permissions**: Type-checked Chrome API usage
- **Efficient DOM Queries**: Typed DOM operations
- **Graceful Degradation**: Typed fallback mechanisms, including `detectNativeCapabilities` (preferably URL-based) to skip native settings when the platform features are not expected on the current page.
- **Dynamic Player Sensing**: Uses a MutationObserver to detect when player elements (like YouTube's mini-players or previews) are added to the DOM, ensuring styles are applied even without a page navigation.
- **SPA Support**: Listens for platform-specific events (like YouTube's `yt-navigate-finish`) to re-apply styles during SPA navigation.
- **Memory Safety**: Proper null/undefined handling

## Agentic Developer Experience (ADX)

This project is optimized for AI-driven development and testing.

### Stable Extension ID

The `manifest.json` contains a hardcoded `key` that ensures the extension always has the ID `fdhobonfeacceokemphmkngikeeakbok`. This allows for persistent settings across builds and predictable URL-based testing.

### Headless Popup Testing

The popup script (`src/ui/popup.ts`) automatically imports `mock-chrome.ts`. When running outside of an extension context (e.g., as a local file in the browser agent), it injects mocks for `chrome.storage.sync` and `chrome.runtime`.

- **Mock Storage**: Uses `localStorage` (`cs_style_mock_storage`) to simulate sync storage.
- **Interactivity**: The mocks allow the popup UI to be fully functional (dropdowns, save, reset) when opened as `file:///.../dist/index.html`.

### Automated Reload/Test Cycle

The browser agent can automate the entire development cycle using the `/reload-and-test` workflow:

1. Rebuild the project.
2. Open the popup locally in the agent to verify UI changes.
3. Open a live site (e.g., Dropout, YouTube) in the agent.
4. **Refresh the page** to force-load the new content scripts.
5. Verify style application via DOM inspection and screenshots.

**CRITICAL: Always run `npm run ci` after every edit.**
**CRITICAL: At the end of each major change, update this AGENTS.md with ACTUALLY NECESSARY info**

### Nebula subtitle DOM is depth-fragile (lesson 2026-09-24)

Nebula renders subtitles as custom React DOM (react-vtt, native cues disabled) with
Emotion-hashed classes, so selectors must be structural (`[data-subtitles-container] > div > …`).
Nebula silently added a wrapper div: the text pill moved from the 3rd to the 4th nested
div. Signature of this failure mode: **bg color/opacity breaks while font color keeps
working** — `color`/`font-weight` inherit down to the text, `background-color` does not,
so a too-shallow selector paints an invisible full-width band instead of the pill.
When only bg styling breaks on Nebula, re-verify the live DOM depth first
(free video page, no login needed) — don't touch the CSS generation logic.

### Nebula promo dialog swallows the "Watch video" click (lesson 2026-09-28)

Nebula shows a promo dialog ("Special price for fans of …", with a
`button[aria-label="close"]`) on page load that overlays the video thumbnail
and partially covers the `button[aria-label="Play video"]` free-play button.
Puppeteer's `page.click()` clicks coordinates — it does NOT verify the click
landed on the element — so the click hits the dialog, the free-sample redeem
(`freeVideoFriendlySlug` store write → player mount) never fires, and
`#video-player` never appears. Signature: button found + clicked immediately,
then the full 18 s `#video-player` polling loop expires with nothing.
Fix in the E2E suite: dismiss the dialog via
`button[aria-label="close"]` before searching for the play button AND again
right before clicking (it can pop up late). There is no cookie-consent banner
on Nebula — don't add cookie handling, dismiss the promo dialog.

### E2E suite gotchas (lessons 2026-10-14)

- A resolved `page.goto` is NOT proof a player loaded. Suites must verify
  a player mounted (`video`/`.player`) before running visual assertions —
  per-site/presets ran for weeks against a dead Vimeo video (824804225)
  with no `.vp-captions` element at all (every style read: null). Share
  the known-good Vimeo video IDs with `vimeo.e2e.js`.
- The popup preset selector and per-site storage changed shape: presets
  are a custom-select component (`#preset-select` div, `.select-option`
  children, `dataset.selectedValue`) — NOT a native `<select>`; and
  `siteSettings` values are wrapped `{ value, enabled }` objects.
- Dropout native/inline styles survive a storage clear on the live page:
  E2E sections that reset must also reload the embed, or stale values
  (e.g. fontOpacity 50%) leak into later assertions.
- Nebula reload returns to the pre-play gate: after `page.reload()` the
  suite must re-dismiss the promo dialog and re-click "Watch video".
- Never check for the Vimeo player once after a fixed sleep. Use the
  shared `loadVimeoPlayer` helper (fresh page per attempt,
  `waitForFunction` up to 20 s, one full retry pass over the URL list).
  A single `sleep(2000)` check false-failed per-site on 2026-10-25
  ("No player found" ×3, whole daily run red with zero failed
  assertions) while the vimeo suite loaded fine in the same run.
- YouTube consent gate (lesson 2026-11-02): a normal watch page can sit
  under a "Before you continue to YouTube" dialog, and on a runner the
  gate can leave no `.html5-video-player`, no `<video>` and no bridge
  logs at all — which cascade-failed 14 YouTube assertions on
  2026-11-02 at the same commit that passed the day before. The suite
  now polls up to 25 s for a mounted player, dismisses the gate on
  every pass with a text-based, shadow-DOM-walking "Reject all" click
  (never class-based), and SKIPs with URL/title/body diagnostics when
  no player mounts — a missing watch page is a precondition, not a
  product assertion, same as Vimeo's no-video skip. The old two-string
  bot check is subsumed by that path.
