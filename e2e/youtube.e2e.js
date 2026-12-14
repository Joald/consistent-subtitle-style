/**
 * E2E tests for Consistent Subtitle Style — YouTube platform.
 *
 * YouTube aggressively blocks bots on most videos. The Rick Astley video
 * (dQw4w9WgXcQ) is one of the few that reliably loads without CAPTCHA.
 * Since this is a music video, caption text is rarely present, so we test:
 *
 *   1. Extension initialisation (bridge, platform detection, applyStyles)
 *   2. Live settings propagation (storage change → applyStyles re-fires)
 *   3. YouTube player API integration
 *
 * Settings are changed via the popup page (no SW dependency).
 *
 * Run:
 *   bun e2e/youtube.e2e.js
 */

import {
  launchBrowser,
  getExtensionId,
  setStorage,
  resetStorage,
  sleep,
  createTestRunner,
} from './helpers.js';

const { assert, skip, summary } = createTestRunner();

const YT_URL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

/**
 * Dismiss YouTube's "Before you continue to YouTube" consent gate, if
 * present. Text-based (not class-based): YouTube's consent markup is
 * Polymer/shadow-DOM, so the search walks shadow roots and matches the
 * visible button text. Prefers "Reject all", falls back to "Accept all".
 * No-op (returns false) when no consent button is on the page.
 */
async function dismissYouTubeConsent(page) {
  try {
    return await page.evaluate(() => {
      const candidates = [];
      const visit = (node) => {
        if (node.nodeType === 1) {
          const el = node;
          if (el.shadowRoot) visit(el.shadowRoot);
          const text = (el.textContent || '').trim().toLowerCase();
          const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();
          const isButton =
            el.tagName === 'BUTTON' || el.getAttribute('role') === 'button';
          if (
            isButton &&
            (text === 'reject all' ||
              text === 'accept all' ||
              ariaLabel.startsWith('reject the use of cookies') ||
              ariaLabel.startsWith('accept the use of cookies'))
          ) {
            candidates.push(el);
          }
          for (const child of el.children) visit(child);
        } else if (node.nodeType === 11) {
          for (const child of node.children) visit(child);
        }
      };
      visit(document.documentElement);
      const visible = candidates.filter((el) => {
        const rect = el.getClientRects()[0];
        return rect && rect.width > 0 && rect.height > 0;
      });
      const pool = visible.length > 0 ? visible : candidates;
      const isReject = (el) => {
        const text = (el.textContent || '').trim().toLowerCase();
        const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();
        return text === 'reject all' || ariaLabel.startsWith('reject the use of cookies');
      };
      const isAccept = (el) => {
        const text = (el.textContent || '').trim().toLowerCase();
        const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();
        return text === 'accept all' || ariaLabel.startsWith('accept the use of cookies');
      };
      const target = pool.find(isReject) || pool.find(isAccept);
      if (!target) return false;
      target.click();
      return true;
    });
  } catch {
    return false;
  }
}

/**
 * Enable captions on the YouTube player and report how it was achieved.
 *
 * The native-API sections below read player.getSubtitlesUserSettings(),
 * which returns null while no caption track is active — so captions are a
 * precondition for those sections, not a product assertion (same contract
 * as the no-player skip above). Enabling is racy on a loaded runner: the
 * CC button is a no-op until the captions module has loaded the track
 * list, so we wait for a non-empty tracklist first, retry the click, and
 * fall back to selecting a track via the player API — the same thing
 * picking a track from the CC menu does. The button is YouTube's UI, not
 * the product under test, so a button that needs the API fallback is a
 * warning in the log, not a failure. (2026-12-14: daily run failed with
 * aria-pressed=false after one click + fixed 2 s sleep, then
 * getSubtitlesUserSettings() returned null and the suite crashed on
 * settings.windowColor — same commit had passed the day before.)
 */
async function enableCaptions(page) {
  const state = () =>
    page
      .evaluate(() => {
        const player = document.querySelector('.html5-video-player');
        const cc = document.querySelector('.ytp-subtitles-button');
        let tracklist = [];
        try {
          const tl = player?.getOption?.('captions', 'tracklist');
          if (Array.isArray(tl)) tracklist = tl;
        } catch {
          tracklist = [];
        }
        let hasSettings = null;
        try {
          if (typeof player?.getSubtitlesUserSettings === 'function') {
            hasSettings = player.getSubtitlesUserSettings() !== null;
          }
        } catch {
          hasSettings = null;
        }
        return {
          ariaPressed: cc?.getAttribute('aria-pressed') ?? null,
          trackCount: tracklist.length,
          trackLangs: tracklist.map((t) => t.languageCode).join(','),
          hasSettings,
          playerState: player?.getPlayerState?.() ?? null,
          adShowing: !!player?.classList?.contains('ad-showing'),
        };
      })
      .catch(() => null);

  const isEnabled = (s) => s && (s.ariaPressed === 'true' || s.hasSettings === true);

  // 1. Wait for the captions module to load a track list — clicking CC
  // before any track exists is a no-op.
  let s = await state();
  for (let i = 0; i < 15 && s && s.trackCount === 0; i++) {
    await sleep(1000);
    s = await state();
  }

  // 2. Click the CC button (retry once) and poll aria-pressed.
  for (let attempt = 0; attempt < 2; attempt++) {
    await page
      .evaluate(() => {
        const cc = document.querySelector('.ytp-subtitles-button');
        if (cc && cc.getAttribute('aria-pressed') !== 'true') cc.click();
      })
      .catch(() => {});
    for (let i = 0; i < 10; i++) {
      await sleep(1000);
      s = await state();
      if (isEnabled(s)) return { enabled: true, via: 'CC button', state: s };
    }
  }

  // 3. Fall back to selecting a track via the player API.
  const picked = await page
    .evaluate(() => {
      const player = document.querySelector('.html5-video-player');
      try {
        const tl = player?.getOption?.('captions', 'tracklist');
        if (!Array.isArray(tl) || tl.length === 0) {
          return { ok: false, reason: 'empty tracklist' };
        }
        const track = tl.find((t) => t.languageCode === 'en') || tl[0];
        player?.setOption?.('captions', 'track', { languageCode: track.languageCode });
        return { ok: true, lang: track.languageCode };
      } catch (e) {
        return { ok: false, reason: String(e) };
      }
    })
    .catch((e) => ({ ok: false, reason: String(e) }));
  if (picked.ok) {
    for (let i = 0; i < 10; i++) {
      await sleep(1000);
      s = await state();
      if (isEnabled(s)) {
        console.log(
          `  ⚠️  CC button did not enable captions; enabled via player API (${picked.lang})`,
        );
        return { enabled: true, via: 'player API', state: s };
      }
    }
  }

  // 4. Captions unavailable — precondition missing, not a product failure.
  s = await state();
  console.log('  ⚠️  Could not enable captions on YouTube.');
  console.log(`    Tracks: ${s?.trackCount ?? '?'} (${s?.trackLangs ?? ''})`);
  console.log(
    `    aria-pressed=${s?.ariaPressed ?? '?'} playerState=${s?.playerState ?? '?'} adShowing=${s?.adShowing ?? '?'}`,
  );
  if (!picked.ok) console.log(`    API fallback: ${picked.reason}`);
  return { enabled: false, via: null, state: s };
}

async function run() {
  console.log('Launching Chrome with extension…');
  const browser = await launchBrowser({ freshProfile: true });

  try {
    const page = await browser.newPage();
    const consoleLogs = [];
    page.on('console', (msg) => consoleLogs.push(msg.text()));

    // ── Navigate & wait for the watch page to actually mount a player ───
    // A resolved page.goto is NOT proof a player loaded (same lesson as
    // the Vimeo loader, 2026-10-25): on 2026-11-02 the daily run resolved
    // goto, found no .html5-video-player, no <video> and no bridge logs,
    // and then cascade-failed 14 assertions that all presuppose a mounted
    // player. The live check that day showed a normal watch page under a
    // "Before you continue to YouTube" consent dialog, so the gate is
    // dismissed on every poll pass until the player is up.
    console.log('\n🔧  Extension loading on YouTube');
    try {
      await page.goto(YT_URL, { waitUntil: 'networkidle2', timeout: 30_000 });
    } catch (e) {
      console.log(`  ⚠️  Navigation to YouTube failed: ${e.message}`);
    }

    let playerMounted = false;
    for (let attempt = 0; attempt < 25 && !playerMounted; attempt++) {
      if (await dismissYouTubeConsent(page)) {
        console.log('  Dismissed YouTube consent dialog');
        await sleep(2000);
      }
      playerMounted = await page
        .evaluate(
          () =>
            !!document.querySelector('.html5-video-player') ||
            !!document.querySelector('video'),
        )
        .catch(() => false);
      if (!playerMounted) await sleep(1000);
    }

    if (!playerMounted) {
      // No watch page, no product behaviour to assert — same contract as
      // the Vimeo suite (no video loads → skip) and the old bot-wall path
      // (bot interstitial → skip). Log diagnostics so the next failure of
      // this kind is identifiable from the log instead of 14 cascading
      // assertion failures.
      const diag = await page
        .evaluate(() => ({
          url: window.location.href,
          title: document.title,
          body: (document.body?.innerText || '').slice(0, 500),
          markers: [
            'not a bot',
            'confirm you',
            'Before you continue',
            'unusual traffic',
            'Video unavailable',
          ].filter((m) => (document.body?.innerText || '').includes(m)),
        }))
        .catch(() => ({ url: 'unknown', title: '', body: '', markers: [] }));
      console.log('\n⚠️  No YouTube player mounted — skipping YouTube E2E tests.');
      console.log(`    URL: ${diag.url}`);
      console.log(`    Title: ${diag.title}`);
      if (diag.markers.length > 0) {
        console.log(`    Page markers: ${diag.markers.join(', ')}`);
      }
      console.log(`    Body snippet: ${diag.body}`);
      console.log('\n' + '═'.repeat(50));
      console.log('  YouTube: SKIPPED (no player mounted)');
      console.log('═'.repeat(50));
      return;
    }
    // Let the bridge/main scripts log init after the (re)mount.
    await sleep(2000);

    const extId = await getExtensionId(browser);
    assert(extId, 'Extension ID found');

    if (!extId) {
      console.log('  ⚠️  Cannot continue without extension ID');
      process.exit(1);
    }

    // ── Platform detection ───────────────────────────────────────────────
    console.log('\n📺  YouTube platform detection');

    const initLogs = consoleLogs.filter((l) => l.includes('CSS-STYL'));
    assert(
      initLogs.some((l) => l.includes('Bridge script initialized')),
      'Bridge initialises',
    );
    assert(
      initLogs.some((l) => l.includes('Detected platform: youtube')),
      'Platform detected as youtube',
    );
    assert(
      initLogs.some((l) => l.includes('app.applyStyles() called')),
      'applyStyles() runs on init',
    );

    // ── Player state ─────────────────────────────────────────────────────
    console.log('\n▶️  YouTube player');

    const playerState = await page.evaluate(() => ({
      hasPlayer: !!document.querySelector('.html5-video-player'),
      hasVideo: !!document.querySelector('video'),
      videoPlaying: (() => {
        const v = document.querySelector('video');
        return v ? !v.paused : false;
      })(),
      hasCCButton: !!document.querySelector('.ytp-subtitles-button'),
    }));

    assert(playerState.hasPlayer, 'YouTube player element exists');
    assert(playerState.hasVideo, 'Video element exists');
    assert(playerState.hasCCButton, 'CC/subtitles button exists');

    // Enable captions — precondition for the native-API sections below
    // (getSubtitlesUserSettings() is null with no active track).
    const captions = await enableCaptions(page);
    if (captions.enabled) {
      assert(true, 'Captions enabled', `via ${captions.via}`);
    } else {
      skip('Captions enabled', 'no caption track could be enabled — see diagnostics above');
    }

    // ── Live update: storage change triggers applyStyles ─────────────────
    console.log('\n🎨  Live update — fontColor → yellow');
    const logsBeforeChange = consoleLogs.length;
    await setStorage(browser, extId, { fontColor: 'yellow' });
    await sleep(3000);

    const newLogs = consoleLogs.slice(logsBeforeChange).filter((l) => l.includes('CSS-STYL'));
    assert(
      newLogs.some((l) => l.includes('app.applyStyles() called')),
      'applyStyles() re-fires after fontColor change',
    );

    // ── Live update: font family ─────────────────────────────────────────
    console.log('\n🔤  Live update — fontFamily → casual');
    const logsBeforeFont = consoleLogs.length;
    await setStorage(browser, extId, { fontFamily: 'casual' });
    await sleep(3000);

    const fontLogs = consoleLogs.slice(logsBeforeFont).filter((l) => l.includes('CSS-STYL'));
    assert(
      fontLogs.some((l) => l.includes('app.applyStyles() called')),
      'applyStyles() re-fires after fontFamily change',
    );

    // ── Live update: font size ───────────────────────────────────────────
    console.log('\n📏  Live update — fontSize → 200%');
    const logsBeforeSize = consoleLogs.length;
    await setStorage(browser, extId, { fontSize: '200%' });
    await sleep(3000);

    const sizeLogs = consoleLogs.slice(logsBeforeSize).filter((l) => l.includes('CSS-STYL'));
    assert(
      sizeLogs.some((l) => l.includes('app.applyStyles() called')),
      'applyStyles() re-fires after fontSize change',
    );

    // ── Live update: edge style ──────────────────────────────────────────
    console.log('\n✨  Live update — characterEdgeStyle → dropshadow');
    const logsBeforeEdge = consoleLogs.length;
    await setStorage(browser, extId, { characterEdgeStyle: 'dropshadow' });
    await sleep(3000);

    const edgeLogs = consoleLogs.slice(logsBeforeEdge).filter((l) => l.includes('CSS-STYL'));
    assert(
      edgeLogs.some((l) => l.includes('app.applyStyles() called')),
      'applyStyles() re-fires after characterEdgeStyle change',
    );

    // ── Live update: font opacity ──────────────────────────────────────
    console.log('\n🔅  Live update — fontOpacity → 50%');
    const logsBeforeOpacity = consoleLogs.length;
    await setStorage(browser, extId, { fontColor: 'yellow', fontOpacity: '50' });
    await sleep(3000);

    const opacityLogs = consoleLogs.slice(logsBeforeOpacity).filter((l) => l.includes('CSS-STYL'));
    assert(
      opacityLogs.some((l) => l.includes('app.applyStyles() called')),
      'applyStyles() re-fires after fontOpacity change',
    );

    // ── Native API: windowColor ─────────────────────────────────────────
    // Needs an active caption track: getSubtitlesUserSettings() is null
    // without one, so these sections are skipped (not failed) when
    // captions could not be enabled above.
    if (!captions.enabled) {
      skip('windowColor applied via native API', 'captions not enabled');
      skip('windowOpacity applied via native API', 'captions not enabled');
      skip('textOpacity applied via native API', 'captions not enabled');
    } else {
      console.log('\n🪟  Native API — windowColor → green');
      await setStorage(browser, extId, { windowColor: 'green' });
      await sleep(3000);

      const windowColorResult = await page.evaluate(() => {
        const player = document.querySelector('.html5-video-player');
        if (!player || typeof player.getSubtitlesUserSettings !== 'function')
          return { error: 'no player API' };
        const settings = player.getSubtitlesUserSettings();
        if (!settings) return { error: 'no subtitle settings (null — no active caption track)' };
        return { windowColor: settings.windowColor };
      });
      if (windowColorResult.error) {
        skip('windowColor applied via native API', windowColorResult.error);
      } else {
        assert(
          windowColorResult.windowColor === '#0f0',
          'windowColor applied via native API',
          `windowColor=${windowColorResult.windowColor} (expected #0f0)`,
        );
      }

      // ── Native API: windowOpacity ────────────────────────────────────────
      console.log('\n🔲  Native API — windowOpacity → 50%');
      await setStorage(browser, extId, { windowOpacity: '50' });
      await sleep(3000);

      const windowOpacityResult = await page.evaluate(() => {
        const player = document.querySelector('.html5-video-player');
        if (!player || typeof player.getSubtitlesUserSettings !== 'function')
          return { error: 'no player API' };
        const settings = player.getSubtitlesUserSettings();
        if (!settings) return { error: 'no subtitle settings (null — no active caption track)' };
        return { windowOpacity: settings.windowOpacity };
      });
      if (windowOpacityResult.error) {
        skip('windowOpacity applied via native API', windowOpacityResult.error);
      } else {
        assert(
          windowOpacityResult.windowOpacity === 0.5,
          'windowOpacity applied via native API',
          `windowOpacity=${windowOpacityResult.windowOpacity} (expected 0.5)`,
        );
      }

      // ── Native API: textOpacity ──────────────────────────────────────────
      console.log('\n💬  Native API — textOpacity (fontOpacity) → 75%');
      await setStorage(browser, extId, { fontOpacity: '75' });
      await sleep(3000);

      const textOpacityResult = await page.evaluate(() => {
        const player = document.querySelector('.html5-video-player');
        if (!player || typeof player.getSubtitlesUserSettings !== 'function')
          return { error: 'no player API' };
        const settings = player.getSubtitlesUserSettings();
        if (!settings) return { error: 'no subtitle settings (null — no active caption track)' };
        return { textOpacity: settings.textOpacity };
      });
      if (textOpacityResult.error) {
        skip('textOpacity applied via native API', textOpacityResult.error);
      } else {
        assert(
          textOpacityResult.textOpacity === 0.75,
          'textOpacity applied via native API',
          `textOpacity=${textOpacityResult.textOpacity} (expected 0.75)`,
        );
      }
    }

    // ── Live update: combined ────────────────────────────────────────────
    console.log('\n🔀  Combined settings change');
    const logsBeforeCombo = consoleLogs.length;
    await setStorage(browser, extId, {
      fontColor: 'cyan',
      backgroundColor: 'blue',
      fontFamily: 'monospaced-serif',
      characterEdgeStyle: 'outline',
    });
    await sleep(3000);

    const comboLogs = consoleLogs.slice(logsBeforeCombo).filter((l) => l.includes('CSS-STYL'));
    assert(
      comboLogs.some((l) => l.includes('app.applyStyles() called')),
      'applyStyles() re-fires after combined settings change',
    );

    // ── Reset ────────────────────────────────────────────────────────────
    console.log('\n🔄  Reset to defaults');
    const logsBeforeReset = consoleLogs.length;
    await resetStorage(browser, extId);
    await sleep(3000);

    const resetLogs = consoleLogs.slice(logsBeforeReset).filter((l) => l.includes('CSS-STYL'));
    assert(
      resetLogs.some((l) => l.includes('app.applyStyles() called')),
      'applyStyles() re-fires after reset',
    );
  } finally {
    await browser.close();
  }

  const result = summary('YouTube');
  process.exit(result.failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
