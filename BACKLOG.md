# Backlog

## High Priority

- [x] **Dropout 'auto' semantics: hands off player-saved values (2026-12-25)** — Jacek corrected the 2026-12-16 purge: 'auto' means "player, do it your way", so `syncSettings` must not delete values saved in the player's own menu. `syncLocalStorageForVimeo` now keeps provenance in `css-styl-mirror-state` (origin localStorage): per setting, the last mirrored value plus a snapshot of the slots it overwrote. Returning to 'auto' withdraws only the extension's own mirror and restores the player's previous slots, and only while the canonical slot (`captionStyle.<key>` in `vimeo-ott-player-settings`) still holds our value; a value changed in the player menu meanwhile is left exactly as found. Consequence: stale values written by the pre-provenance version are indistinguishable from player-menu choices and stay until changed in the player menu or site data is cleared. Tests rewritten around the corrected semantics (7 in the provenance block).
- [x] **Dropout stale localStorage opacity resurrects after reload (2026-12-16)** — Daily run 49774354459: per-site override fontColor=cyan + fontOpacity='auto' read back `rgba(0,255,255,0.5)` instead of `rgb(0,255,255)`. Root cause: `syncLocalStorageForVimeo` mirrored applied values into the VHX player's localStorage keys (`vimeo-ott-player-settings` etc.) but never removed entries for settings at 'auto'; the player reads that key on mount and applies the persisted color AND opacity, so a stale `fontOpacity: '50'` from an earlier live section resurfaced after reload (verified live: deleting the opacity keys from `vimeo-ott-player-settings` alone restored opaque; cookies/sessionStorage ruled out). Fix: new optional `PlatformConfig.syncSettings()` hook, called from `main.ts applyStyles()` on init and every settings change; Dropout implements it via `toVjsValues()` (null for 'auto') + purge of all path variants (flat, dotted-flat, nested) for null values in `syncLocalStorageForVimeo`. 5 new unit tests, 949 total. Live-verified against the real embed: after the fix, a reload following a 50% opacity session returns opaque white instead of the stale semi-transparent yellow.
- [x] **Nebula bg opacity/color broken (2026-09-24)** — Fixed: Nebula added a wrapper div to the subtitle DOM; text pill moved from 3rd to 4th nested div under `[data-subtitles-container]`. Selectors in `src/platforms/nebula.ts` shifted one `> div` deeper (subtitle/background → 4 levels, window → 3). Symptom signature: bg color/opacity broke while font color kept working (color inherits, background-color doesn't). New unit test locks the 4-level depth; e2e selectors + IMPLEMENTATION-MATRIX.md updated.
- [x] **Dropout opacity bug** — fixed: opacity percentages (0–100) now converted to CSS alpha (0–1). Color+opacity always applied together so changing color preserves opacity. 17 new tests, 626 total. Commit: `6061e01`
- [x] **Dropout: inline styles lost on new caption lines** — Fixed: MutationObserver on `.vp-captions` detects new `captionsLine`/`captionsWindow` DOM elements (created on subtitle cue change) and re-applies inline styles from `currentValues`. Tracks observed container; reconnects if container changes (player re-render). Debounced (50ms). 7 new tests, 762 total. Commit: `98785b1`
- [x] **Yellow dot badge not clearing without popup re-open** — Fixed: `handleSave()` (and `handlePresetChange()`, `handleSaveAsPreset()`) now updates local `globalSettings`/`allSiteOverrides` caches after save, then re-runs `updateOverrideBadges()` + `updateSiteIndicators()`. Regression test added. 708 tests green. Commit: `973d6cd`
- [x] **Netflix font-size broken** — Fixed: CSS `font-size: X%` replaced with `transform: scale(X/100)` on subtitleContainerSelector. This acts as a true visual multiplier regardless of the platform's original font-size. Affects all CSS-only platforms (Netflix, Vimeo, Prime Video, Max, Crunchyroll, Disney+, Nebula). 14 new unit tests, 5 E2E tests updated. 755 total tests. Commit: `f0937df`
- [x] Dropout live update — manual verification needed (waiting for Jacek's test)
- [x] Merge fix/dropout-live-settings → main

## Popup UX Improvements (Unblocked — do one per worker run)

- [x] **Rename presets** — "Minimal" → "Do Nothing", "Classic" → "High Contrast". Updated presets.ts, popup test, E2E presets test, docs. Commit: `609e553`
- [x] **Remove Reset button** — removed Reset button, handleReset() function, CSS styles, and 2 related tests. "Do Nothing" preset serves as reset. Commit: `92f5fcf`
- [x] **Recommended preset: add proportional sans-serif** — set `fontFamily: "proportional-sans-serif"` in Recommended preset settings. Updated description, 4 tests. Commit: `1b655ff`
- [x] **Dropdowns show effective per-site values** — Form always shows what's actually applied on current page (per-site override if exists, otherwise global). Scope toggle only changes what happens on save, not displayed values. Load site override on init and populate form with effective settings. Commit: `53b4937`
- [x] **Per-site override badge on dropdown triggers** — When current site has a per-site override that differs from global for a setting, shows a small amber dot badge on that dropdown's trigger (closed state). Badges update dynamically as settings change. Tooltip shows global value. 7 new tests.
- [x] **Per-site indicator icons inside dropdown options** — When dropdown is open, shows small platform abbreviation badges (YT, NF, D+, etc.) next to options that other platforms use as per-site overrides. Excludes current platform. 8 new tests. Commit: `cd776a5`
- [x] **Custom presets** — "Save as Preset" 💾 button saves current settings as named custom preset in chrome.storage.sync under `customPresets` key. Custom presets appear in dropdown under "── My Presets ──" separator alongside built-in ones. Selecting a custom preset applies it. 🗑️ delete button appears when custom preset is active (confirm dialog). 10 unit tests for CRUD, 84 popup tests (including delete button visibility, save/cancel flows). 682 total tests.
- [x] **Per-setting site toggle (scope chips)** — Replaced the single global "Apply to" toggle with per-setting scope chips. Each setting row has a 28×28 button showing globe (global) or platform icon (per-site). Click to toggle scope per-setting. Save splits: global-scoped settings → chrome.storage.sync, site-scoped → per-site override. Auto-clears per-site override when all chips return to global. 7 new tests, 853 total tests. Commit: `52d3384`
- [x] **Use actual platform logos** — Replaced text abbreviation badges with inline SVG platform icons (16×16, brand colours) throughout popup: site indicators (12px), scope toggle (14px + name), platform indicator banner (18px). `src/platform-icons.ts` module with `platformIconHtml()` helper. 33 new tests. 846 total tests. Commit: `12ce286`
- [x] **Keyboard navigation for dropdowns** — Arrow Up/Down to navigate options, Enter/Space to select, Escape to close. ARIA attributes (combobox/listbox/option), focus ring, highlight tracking. 21 new tests. Commit: `c2a0335`
- [x] **Platform support indicator in popup** — Shows "✅ <Platform> — supported" green banner on supported sites, "⚠️ This site is not supported" amber banner on unsupported. 13 new tests. 741 total tests. Commit: `ee6daaa`
- [x] **Per-platform documentation pages** — In-extension docs system accessible via ℹ️ info button on platform indicator banner. For each of 9 platforms: approach (CSS injection, native API, Shadow DOM, etc.), supported settings as badge chips, known limitations, and notes. `platformDocs.ts` with structured data, popup panel with toggle/close, animated CSS. 39 unit tests + 12 popup integration tests. 813 total tests. Commit: `cb05d50`

## Settings Import/Export (Done)

- [x] **Import/Export settings** — JSON backup/restore. `settings-io.ts` with `buildExportData()`, `validateImportData()`, `applyImportData()`, `downloadJson()`, `readJsonFile()`. Schema versioning (v1). Popup UI: Export/Import toolbar buttons, file picker, confirmation dialog, automatic UI refresh. 39 new tests. 890 total tests. Commit: `9919e89`

## Medium Priority

- [x] Nebula font-family E2E flake — fixed: popup tab was closing before async save completed
- [x] Preset system — implemented with 3 production presets (Recommended, Classic, Minimal) + 6 dev presets. Popup dropdown, auto-detection, activePreset tracking. 17 unit tests.
- [x] Per-site settings — implemented with scope toggle UI (All Sites / platform), CRUD for per-platform overrides, 17 unit tests, content script integration

## Firefox Port (Unblocked after CWS)

- [x] **Firefox build pipeline** — `scripts/firefox-manifest.js` (manifest transformer: removes Chrome `key`, adds `browser_specific_settings.gecko`), `scripts/release-firefox.js` (end-to-end Firefox release builder with validation), `npm run build:firefox` / `npm run release:firefox`, 15 unit tests. 913 total tests. Commit: `ceba6f3`
- [x] **Firefox extension port** — Build pipeline done. Remaining: test on all 9 platforms in Firefox, submit to AMO. All APIs Firefox-compatible. Minimum Firefox 128.0. Unblocked after Chrome version is live.
- [x] **Edge Add-ons submission** — Chrome zip works as-is on Edge. Separate store submission at https://partner.microsoft.com/dashboard/microsoftedge/

## Pending (Blocked on PAT Scope)

- [x] GitHub Actions CI workflow — file ready at `store/ci-workflow.yml`, needs PAT with `workflow` scope or manual push from Jacek. Copy to `.github/workflows/ci.yml`.

## Low Priority

- [x] **HBO Max native API integration** — Researched (2026-04-20): Max/HBO does NOT expose a public subtitle API. No DOM-accessible player methods, no client-side settings storage, no reverse-engineered API in any known extension. Server-side settings require auth, React internals are obfuscated and fragile. CSS injection remains the best approach. See `docs/RESEARCH-MAX-NATIVE-API.md`. Closed as "won't do".

- [x] Add Prime Video subtitle support — CSS-only approach with 11 regional Amazon domains, 16 unit tests
- [x] Add HBO Max subtitle support — CSS-only approach with CaptionWindow/TextCue/CueBoxContainer selectors, max.com + hbomax.com domains, 15 unit tests
- [x] Add Crunchyroll subtitle support — CSS-only approach with Bitmovin player selectors, 15 unit tests
- [x] Add Disney+ subtitle support — CSS injection + Shadow DOM via disney-web-player custom element, dual renderers, 22 unit tests
- [x] Add Netflix subtitle support — CSS injection targeting Cadmium player-timedtext containers, 18 unit tests
- [x] Add Vimeo subtitle support — CSS injection targeting vp-captions container, vimeo.com + player.vimeo.com, 20 unit tests
- [x] Add comprehensive YouTube unit tests (71 tests: detection, config, applySetting, native settings, getCurrentValue)
- [x] Update README with all platform support
- [x] Nebula unit tests + extract to own module (14 tests, consistent with other platforms)
- [x] E2E tests for Prime Video — 20 assertions, DOM-mock with atvwebplayersdk captions structure on amazon.com, CSS-based style testing
- [x] E2E tests for Max/HBO — 17 assertions, mock subtitle injection on hbomax.com free trailers, CSS-based style testing
- [x] E2E tests for Crunchyroll — 19 assertions, DOM-mock with Bitmovin bmpui-ui-subtitle elements on crunchyroll.com, CSS-based style testing
- [x] E2E tests for Disney+ — 24 assertions, DOM-mock with Shadow DOM injection via <disney-web-player> custom element, CSS verified in shadow root
- [x] E2E tests for Netflix — 22 assertions, DOM-mock with injected .player-timedtext structure, CSS-based style testing
- [x] E2E tests for Vimeo — 22 assertions, player.vimeo.com embed with free public video, CSS-based style testing
- [x] Chrome Web Store submission

## Done

- [x] Crunchyroll subtitle support (CSS-only, Bitmovin player bmpui-ui-subtitle-label/overlay selectors, 15 unit tests, 203 total tests green)
- [x] Disney+ subtitle support (CSS injection + Shadow DOM, disney-web-player custom element, dss-subtitle-renderer-cue + hive-subtitle-renderer-cue, 22 unit tests, 254 total tests green)
- [x] Netflix subtitle support (CSS injection, Cadmium player-timedtext-text-container + player-timedtext selectors, 18 unit tests, 274 total tests green)
- [x] Max (HBO Max) subtitle support (CSS-only, CaptionWindow/TextCue/CueBoxContainer selectors, max.com + hbomax.com, 15 unit tests, 174 total tests green)
- [x] Prime Video subtitle support (CSS-only, atvwebplayersdk selectors, 11 regional domains, 16 unit tests, 159 total tests green)
- [x] Per-site settings (scope toggle UI, per-platform overrides in chrome.storage.sync, 17 unit tests, 143 total tests green)
- [x] Preset system (Recommended, Classic, Minimal + 6 dev presets, popup dropdown, 17 unit tests)
- [x] Font-family snake_case fix (camelCase → snake_case for Vimeo localStorage)
- [x] Dropout live update implementation (broadcastChanges + applyCaptionInlineStyles)
- [x] E2E test suite — 141 assertions across 7 platforms/features (YouTube 14, Dropout 22, Nebula 25, Vimeo 22, Max 17, Presets 24, Per-Site 17)
- [x] registerContentScripts regression fix

## E2E Coverage Gaps (Unblocked)

- [x] E2E tests for preset system — 24 assertions on Vimeo: dropdown UI, Classic/Recommended/Minimal presets, CSS verification, manual-change-to-Custom detection, reset.
- [x] E2E tests for per-site settings — 17 assertions on Vimeo: per-site override priority over global, fallback after clearing, multi-platform isolation, CSS verification.
- [x] E2E tests for Max/HBO — free trailers at hbomax.com/collections/watch-free, no login required. 17 assertions, mock subtitle injection.

## Coverage Metrics (Unblocked)

- [x] Deterministic line coverage counter — Istanbul provider via vitest --coverage. 85% lines, 83% stmts, 69% branches, 91% funcs. 14/21 files at 100%. JSON report at coverage/coverage-summary.json. Commits: a15dbd9, 9b3866a
- [x] LLM-powered logical feature coverage — docs/FEATURE-COVERAGE.md: 297 features across 9 platforms, 236 tested, 36 blocked, 91% coverage of feasible features. Includes quick-win recommendations. Commit: b955ed0

## Documentation (Unblocked)

- [x] Implementation strategy matrix — docs/IMPLEMENTATION-MATRIX.md documenting per-site per-feature implementation strategies for all 9 platforms. Includes CSS selectors, architecture notes, coverage summary, and complexity ranking. Commit: 89e7195

## Coverage Gap Items (Unblocked)

### textOpacity tests

- [x] Test: Nebula textOpacity — E2E fontOpacity test added to nebula.e2e.js (color-mix verification)
- [x] Test: Dropout textOpacity — E2E fontOpacity test added to dropout.e2e.js (color-mix verification)
- [x] Test: Prime Video textOpacity — E2E fontOpacity test already in primevideo.e2e.js
- [x] Test: Max/HBO textOpacity — E2E fontOpacity test added to max.e2e.js (color-mix verification)
- [x] Test: Crunchyroll textOpacity — E2E fontOpacity test already in crunchyroll.e2e.js
- [x] Test: Disney+ textOpacity — E2E fontOpacity test already in disneyplus.e2e.js
- [x] Test: Netflix textOpacity — E2E fontOpacity test already in netflix.e2e.js
- [x] Test: Vimeo textOpacity — E2E fontOpacity test already in vimeo.e2e.js

### liveUpdate tests

- [x] Test: Prime Video liveUpdate — unit tests for live settings update (subtitleStylerChanged → CSS with platform selectors)
- [x] Test: Max/HBO liveUpdate — unit tests for live settings update (subtitleStylerChanged → CSS with platform selectors)
- [x] Test: Crunchyroll liveUpdate — unit tests for live settings update (subtitleStylerChanged → CSS with platform selectors)
- [x] Test: Disney+ liveUpdate — unit tests for live settings update (subtitleStylerChanged → CSS with platform selectors)
- [x] Test: Netflix liveUpdate — unit tests for live settings update (subtitleStylerChanged → CSS with platform selectors)

### E2E upgrades (unit-only → E2E)

#### bgOpacity E2E

- [x] E2E: Nebula bgOpacity — added to nebula.e2e.js (blue bg + 75% opacity verification)
- [x] E2E: Dropout bgOpacity — added to dropout.e2e.js (blue bg + 75% opacity verification)
- [x] E2E: Max/HBO bgOpacity — added to max.e2e.js (blue bg + 75% opacity verification)
- [x] E2E: Crunchyroll bgOpacity — added to crunchyroll.e2e.js (blue bg + 75% opacity verification)
- [x] E2E: Disney+ bgOpacity — added to disneyplus.e2e.js (blue bg + 75% opacity in shadow DOM)

#### windowColor E2E

- [x] E2E: Nebula windowColor — added as part of windowOpacity test (green window color + opacity)
- [x] E2E: Dropout windowColor — added to dropout.e2e.js (green window color)
- [x] E2E: Max/HBO windowColor — added as part of windowOpacity test (green window color + opacity)

#### windowOpacity E2E

- [x] E2E: Nebula windowOpacity — added to nebula.e2e.js (green window + 50% opacity verification)
- [x] E2E: Dropout windowOpacity — added to dropout.e2e.js (green window + 50% opacity verification)
- [x] E2E: Prime Video windowOpacity — added to primevideo.e2e.js (green window + 50% opacity verification)
- [x] E2E: Max/HBO windowOpacity — added to max.e2e.js (green window + 50% opacity verification)
- [x] E2E: Crunchyroll windowOpacity — added to crunchyroll.e2e.js (green window + 50% opacity verification)
- [x] E2E: Disney+ windowOpacity — added to disneyplus.e2e.js (green window + 50% opacity in shadow DOM)
- [x] E2E: Netflix windowOpacity — added to netflix.e2e.js (green window + 50% opacity verification)

#### textOpacity E2E

- [x] E2E: YouTube textOpacity — added to youtube.e2e.js (applyStyles re-fires verification)

#### preset E2E (per-platform)

- [x] E2E: Nebula preset apply
- [x] E2E: Dropout preset apply
- [x] E2E: Prime Video preset apply
- [x] E2E: Max/HBO preset apply
- [x] E2E: Crunchyroll preset apply
- [x] E2E: Disney+ preset apply
- [x] E2E: Netflix preset apply

#### perSite E2E (per-platform)

- [x] E2E: Nebula per-site override
- [x] E2E: Dropout per-site override
- [x] E2E: Prime Video per-site override
- [x] E2E: Max/HBO per-site override
- [x] E2E: Crunchyroll per-site override
- [x] E2E: Disney+ per-site override
- [x] E2E: Netflix per-site override

#### YouTube E2E gaps (unit-only → E2E)

- [x] E2E: YouTube windowColor — verify window color change via native API getSubtitlesUserSettings()
- [x] E2E: YouTube windowOpacity — verify window opacity change via native API getSubtitlesUserSettings()
- [x] E2E: YouTube textOpacity — verify text opacity change via native API getSubtitlesUserSettings()

## 2026-09-24 — Weekly live-site E2E on GitHub Actions

- Added `.github/workflows/e2e-weekly.yml`: runs the no-login live-site suites
  (nebula, youtube, vimeo, crunchyroll, dropout, per-site, presets) every
  Monday 06:00 UTC + manual dispatch. This is the regression net for silent
  site DOM changes like today's Nebula wrapper-div breakage.
- Login-gated suites (netflix, disneyplus, max, primevideo) excluded — cannot
  run unattended.
- Fixed stale popup smoke assertions copy-pasted across 7 e2e files: dropdown
  count 9 → 10 (preset selector added), "Reset" button no longer exists —
  replaced by "Save as Preset" icon button check.

## 2026-09-24 — Version bump 1.2.0 → 1.2.1

- Nebula selector fix (4-level deep text pill) + weekly live-site E2E CI.

## 2026-09-24 — Pre-commit hooks restored + lint/test debt fixed

- Husky v9 stubs in `.husky/_/` lost their exec bit → git ignored all hooks
  ("hook was ignored because it's not set as executable"). Fixed with chmod +x.
- `npm run ci` (the pre-commit hook) was red on pre-existing issues; fixed all:
  - tests/main.test.ts: 4 stale expectations missing `!important` in the
    fontSize transform: scale() rules (intentional in src/main.ts).
  - src/ui/popup.ts: removed unused imports (clearSiteOverride,
    flattenSiteSettings), dropped dead `if (override)` guard (validatePresetJson
    already rejects non-objects), plus `eslint --fix` cleanups.
  - src/site-settings.ts: typed Object.entries to fix no-unsafe-assignment.
  - tests/popup.test.ts: replaced non-null-asserted optional chain.
  - tests/firefox-manifest.test.ts: disabled no-unsafe-argument (file is
    @ts-nocheck by design — untyped JS build script).
- Full `npm run ci` (format, lint, typecheck, 944 tests, prod build) green.

## 2026-09-24 — --no-verify guard (local CLI) + CI workflow (server signal)

- New: `~/workspace/scripts/git-no-verify-guard.sh` installed as
  /usr/local/bin/git (shadows /usr/bin/git via PATH). Refuses
  `git commit --no-verify` / `-n` (incl. bundles like -nm) and
  `git push --no-verify`; `git push -n` (dry-run) still allowed.
  Reinstalled automatically by vm-provisioning/provision.sh after migration
  (/usr/local/bin is ephemeral).
- New: `.github/workflows/ci.yml` runs `npm run ci` on every push to main
  and on PRs. Server can never detect --no-verify itself (flag is purely
  client-side, not in the push protocol); a required status check on this
  workflow via branch protection is the server-side equivalent.

## 2026-09-25 — CI workflow: schedule co 12h + manual dispatch

- `ci.yml` odpala się teraz także z harmonogramu `0 */12 * * *`
  (00:00/12:00 UTC) i ręcznie przez workflow_dispatch. Repo publiczne,
  więc minuty Actions są darmowe/nielimitowane.

## 2026-09-25 — weekly E2E rozszerzone o max/netflix/disneyplus + 3 bugfixe

- Udowodnione na GitHub runnerach (tymczasowe sondy, potem usunięte):
  max 26/26 (run 36122727750), netflix 29/29 (36123610625),
  disneyplus 31/31 (36123088925). Prime Video wykluczone uczciwie:
  wymaga logowania Amazon (zahardkodowane hasło testowego konta w repo),
  z IP datacenter prawie na pewno CAPTCHA/OTP — nie do unattended.
- Uczciwa klasyfikacja pokrycia (workflow + e2e/README.md): (1) real
  player + real subtitles: nebula, vimeo, dropout; (2) live domain +
  injected subtitle DOM: crunchyroll, max, netflix, disneyplus — testują
  pipeline CSS, NIE prawdziwy player; (3) logic-only: per-site, presets.
  Usunięte kłamstwo "Nothing is mocked" z README.
- Bugfix 1 (e2e/helpers.js): `resetStorageViaPopup` klikał nieistniejący
  #reset-btn (usunięty w 1ae34d8) i cicho nic nie robił → wycieki ustawień
  między sekcjami. Najpierw SW-based clear, ale…
- Bugfix 2 (src/main.ts): onChanged bez newValue (storage.clear/remove)
  był ignorowany → in-memory settings trzymały stale wartości. Teraz
  fallback do DEFAULTS[key]. Test jednostkowy to weryfikuje (nie tylko
  "nie rzuca").
- Bugfix 3 (e2e/helpers.js): SW-based clear cicho failował mid-suite
  (MV3 worker idle → znika z browser.targets()). `resetStorage` czyści
  teraz z fresh popup page (bez zależności od SW) i WERYFIKUJE, że storage
  jest pusty.
- Bugfix 4 (e2e/netflix.e2e.js): asercja High Contrast oczekiwała
  rgb(0,0,0), a prawdziwy preset to black @ 75% opacity (src/presets.ts).
- `e2e-weekly.yml`: suity max, netflix, disneyplus dopisane do pętli;
  nagłówek przepisany uczciwie (3 klasy pokrycia).
- Full `npm run ci` green (944 testów).

## 2026-10-14 — weekly E2E: naprawione wszystkie deterministyczne awarie

- Weekly failował 28.09, 5.10 i 12.10; logi z 5.10 i 12.10 były
  identyczne co do asercji — to nie flakiness, tylko deterministyczne
  błędy w suitach. Diagnoza z logów + poprawki udowodnione sondą na GH
  runnerach (run 38522798877): nebula 37/37, crunchyroll 26/26,
  dropout 35/35, per-site 17/17, presets 24/24.
- nebula: po page.reload() player wraca za bramkę "Watch video" —
  testy per-site tylko włączały textTracks, więc nie było elementu
  napisów (waitForStyle → null). Reloady restartują teraz player.
- crunchyroll: Cloudflare 403 na runnerach; suite to live-domain +
  mock DOM (jak Max) — akceptuje challenge page, gdy domena osiągnięta
  i content script wykrył platformę.
- dropout: style natywne/inline przeżywają resetStorage na żywej
  stronie (fontOpacity 50% wyciekało do Combined/High Contrast/
  per-site) — sekcje robią reset + reload embeda. Asercje bg opacity
  pollują (captionsLine istnieje tylko przy aktywnym cue).
- per-site: suite nigdy nie włączał napisów (brak autoplay/CC) i
  ładował martwy film 824804225 bez weryfikacji playera; zapis/odczyt
  siteSettings był w legacy formacie. Teraz: te same ID filmów co
  vimeo.e2e.js, weryfikacja playera, enableCaptions po load/reloadach,
  kanoniczny format wrapped przez wspólne helpery.
- presets: selektor presetów to custom-select, nie natywny <select> —
  stare helpery (.value/change) cicho nic nie robiły, a sonda opcji
  crashowała. Przepisane pod custom component; all-auto nie liczy już
  kontenera presetu; napisy włączane do faz wizualnych.
- helpers.setSiteOverride zapisuje kanoniczny format SiteSettings
  ({value, enabled}) zamiast polegać na migracji.

## 2026-10-14 — live E2E: weekly → daily + monitoring runów

- `e2e-weekly.yml` przemianowane na `e2e-daily.yml`, cron `0 6 * * *`
  (codziennie 06:00 UTC) — decyzja Jacka po trzech czerwonych weekly
  z rzędu. Repo publiczne, więc koszt minut Actions to nie problem.
- papAI monitoruje runy cronem `css-e2e-daily-monitor`: ping do Jacka
  tylko, gdy daily run failuje (z listą zepsutych suitów) albo w ogóle
  nie wystartował. Zielony run = cisza.

## 2026-10-16 — live E2E: slot 06:00 UTC → 00:00 UTC

- Cron workflow daily zmieniony z `0 6 * * *` na `0 0 * * *` (północ UTC) — decyzja Jacka. Uwaga: GitHub odpala scheduled runy tego workflow z wielogodzinnym opóźnieniem (15.10: slot 06:00 UTC, start 11:01 UTC), więc realny start bywa nad ranem; monitor runów ustawiony z odpowiednim buforem.

## 2026-10-25 — per-site: fałszywy "No player found" wywalił cały daily run

- Daily run 40152410710: failure przy ZERO padniętych asercji. 9/10
  suitów zielonych; per-site zgłosił "No player found" dla wszystkich
  trzech filmów Vimeo, pominął testy wizualne i wyszedł z kodem 1,
  mimo że suite vimeo w tym samym runie załadował player bez problemu.
- Przyczyna: loader per-site/presets sprawdzał DOM raz, po sleep(2000),
  na reużywanej stronie. Przy wolniejszym mouncie playera na obciążonym
  runnerze check po prostu nie trafiał w okno.
- Fix (e3373a6): wspólny helper `loadVimeoPlayer` w e2e/helpers.js —
  świeża strona na próbę, domcontentloaded + waitForFunction (polling
  do 20 s) zamiast fixed sleep, jedna pełna runda retry przed poddaniem.
  Dowód: sonda 40204485580 — per-site 17/17, presets 24/24.

## 2026-11-02 — youtube: brak playera po goto wywalił cały daily run

- Daily run 41380173725: tylko youtube czerwony (1 passed, 14 failed,
  3 skipped), pozostałe 9 suitów zielonych, ten sam commit co zielony
  run z 2026-11-01 — więc nie regresja kodu, tylko stan strony.
  Signature: goto się powiódł, ale brak `.html5-video-player`, brak
  `<video>`, brak przycisku CC i brak logów bridge — wszystkie 14
  asercji zakładało zamontowanego playera, więc jedna brakująca
  precondycja skaskadowała w 14 faili.
- Live check tego samego dnia: normalna strona watch pod dialogiem
  "Before you continue to YouTube" (Reject all / Accept all). Stary
  bot-check szukał tylko "not a bot" / "confirm you" i nie widział
  tego gate'a, a suite sprawdzał DOM raz, po fixed sleep(5000).
- Fix (tylko e2e/youtube.e2e.js, asercje bez zmian): po goto poll
  do 25 s na zamontowanego playera, na każdej próbie text-based
  dismiss consent gate'a (Reject all w pierwszej kolejności, walk po
  shadow DOM, match też po aria-label "Reject the use of cookies…");
  gdy player dalej nie wstaje, suite loguje diagnostykę (URL, tytuł,
  markery strony, snippet body) i wychodzi SKIPPED, jak vimeo przy
  braku filmu i jak stary bot-wall path — brak strony watch to nie
  asercja o produkcie. Gdy player wstaje, wszystkie 18 asercji leci
  jak dawniej.
- Dowód: sonda youtube-only 41424931818 — YouTube 18/18, w tym
  asercje native API, bez SKIPPED. Uwaga uczciwa: w tym przebiegu
  player zamontował się od razu, więc dismiss consent gate'a nie
  został wywołany — ta ścieżka pozostaje nieprzetestowana na runnerze,
  ale brak playera nie wywali już runu, tylko da SKIPPED z diagnostyką.

## 2026-12-14 — youtube: klik CC nie włączył napisów, suite padł Fatalem na null settings

- Daily run 49272689848: tylko youtube czerwony (1 failed, reszta
  suity przerwana Fatalem), pozostałe 9 suitów zielonych, ten sam
  commit 055279f co zielony run z 2026-12-13 — więc nie regresja kodu,
  tylko stan playera na runnerze.
- Signature: player zamontowany, przycisk CC istnieje, ale jeden klik
  i fixed sleep(2000) zostawiły aria-pressed=false; potem
  `player.getSubtitlesUserSettings()` zwrócił null (brak aktywnego
  tracka napisów) i suite crashował na `settings.windowColor`
  (TypeError), więc sekcje windowOpacity / textOpacity / combined /
  reset w ogóle nie poleciały.
- Przyczyna: włączanie napisów jest racy — klik CC to no-op, dopóki
  moduł napisów nie załaduje tracklisty; suite klikał raz, po fixed
  sleepie, bez retry i bez sprawdzenia, czy tracklista w ogóle jest.
  Wideo ma tracki (English + auto-generated, sprawdzone na żywo) —
  po prostu nie były jeszcze gotowe w momencie kliknięcia.
- Fix (tylko e2e/youtube.e2e.js, asercje produktu bez zmian): nowy
  helper `enableCaptions()` — czeka do 15 s na niepustą tracklistę,
  klika CC z retry i pollem aria-pressed, a gdy przycisk nie działa,
  wybiera track przez player API (`setOption('captions','track',…)`,
  to samo co wybór tracka z menu CC); przycisk to UI YouTube, nie
  produkt, więc fallback przez API to ostrzeżenie w logu, nie fail.
  Gdy napisów nie da się włączyć wcale: sekcje native API są
  SKIPowane z diagnostyką (tracki, playerState, adShowing) — brak
  precondycji to nie asercja o produkcie, jak przy braku playera.
  Dodatkowo null-guard w trzech evaluate native API, żeby null
  settings dał skip zamiast Fatal.
- Dowód: sonda youtube-only 49306287656 — YouTube 18/18, 0 failed,
  0 skipped, w tym wszystkie asercje native API (windowColor,
  windowOpacity, textOpacity). Uwaga uczciwa: w tym przebiegu napisy
  włączyły się przyciskiem CC od razu (bez fallbacku przez API), więc
  ścieżka API-fallback i ścieżka skip przy braku napisów pozostają
  nieprzetestowane na runnerze — ale null-guard i skip nie wywalą już
  runu Fatalem, tylko dadzą skip z diagnostyką.
