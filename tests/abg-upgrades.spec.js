const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

const ALL_THEMES = [
  'default',
  'dark',
  'hiVis',
  'synthwave',
  'gundam',
  'helloKitty',
  'beach',
  'iceCream',
  'tuxedo',
  'pastel',
  'colorblind',
  'comicBook',
  'manga',
  'arizonaTea',
  'nierAutomata',
  'evangelion01',
  'spiderMan',
  'random',
];

function parseRgb(str) {
  const match = String(str || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!match) return null;
  return { r: +match[1], g: +match[2], b: +match[3], a: match[4] === undefined ? 1 : +match[4] };
}

function relativeLuminance({ r, g, b }) {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const [bright, dark] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (bright + 0.05) / (dark + 0.05);
}

async function gotoReady(page) {
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-plate', /.+/);
  await expect(page.locator('#all-tracks-wrapper > .track').first()).toBeVisible();
}

test.describe('A Better Gallery + Pass 4 upgrades on origin/main', () => {
  test('index.html has exactly one closing </body> tag', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
    const matches = html.match(/<\/body>/gi) || [];
    expect(matches.length).toBe(1);
  });

  test('all 18 themes apply data-plate, colorScheme, html background, and zero 404 texture loads', async ({ page }) => {
    const failedUrls = [];
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400 && res.url().includes('assets/textures/')) {
        failedUrls.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);
    await expect(page.locator('.ux-meter-presets')).toBeVisible();
    await page.locator('#theme-menu-toggle').click();
    await expect(page.locator('#theme-menu')).toBeVisible();
    await expect(page.locator('#theme-menu [role="menuitem"]')).toHaveCount(18);

    for (const theme of ALL_THEMES) {
      await page.locator(`#theme-menu button[data-theme="${theme}"]`).click();
      const state = await page.evaluate(() => {
        const htmlStyle = getComputedStyle(document.documentElement);
        const bodyStyle = getComputedStyle(document.body);
        const surface = document.getElementById('surface-texture');
        const surfaceStyle = surface ? getComputedStyle(surface) : null;
        return {
          plate: document.body.dataset.plate,
          texture: document.body.dataset.texture,
          textureStrength: document.body.dataset.textureStrength,
          colorScheme: document.body.style.colorScheme,
          htmlBg: htmlStyle.backgroundColor,
          bodyBg: bodyStyle.backgroundColor,
          surfaceBgImage: surfaceStyle?.backgroundImage || 'none',
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });

      expect(state.plate, `${theme} data-plate`).toBe(theme);
      expect(state.texture, `${theme} texture resolved`).toBe(theme);
      expect(['light', 'dark']).toContain(state.colorScheme);
      expect(state.htmlBg, `${theme} html background matches body`).toBe(state.bodyBg);
      expect(state.surfaceBgImage, `${theme} texture rendered`).toContain(`assets/textures/${theme}.png`);
      expect(state.overflow, `${theme} zero desktop overflow`).toBeLessThanOrEqual(1);
    }

    await page.waitForTimeout(150);
    expect(failedUrls, 'No 404s on surface textures').toEqual([]);
    expect(pageErrors, 'Zero uncaught page errors').toEqual([]);
  });

  test('decoupled surface texture picker & strength persist across reload and honor Off', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);
    await expect(page.locator('.ux-meter-presets')).toBeVisible();
    await page.locator('#theme-menu-toggle').click();

    await page.locator('#theme-menu button[data-theme="synthwave"]').click();
    await page.locator('#surface-texture-select').selectOption('default');
    await page.locator('#theme-menu button[data-surface-strength="bold"]').click();

    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-plate', 'synthwave');

    const afterReload = await page.evaluate(() => ({
      plate: document.body.dataset.plate,
      texturePref: document.body.dataset.texturePref,
      texture: document.body.dataset.texture,
      strength: document.body.dataset.textureStrength,
      bgImage: getComputedStyle(document.getElementById('surface-texture')).backgroundImage,
    }));

    expect(afterReload.plate).toBe('synthwave');
    expect(afterReload.texturePref).toBe('default');
    expect(afterReload.texture).toBe('default');
    expect(afterReload.strength).toBe('bold');
    expect(afterReload.bgImage).toContain('assets/textures/default.png');

    await page.locator('#theme-menu-toggle').click();
    await page.locator('#theme-menu button[data-surface-strength="off"]').click();
    const offState = await page.evaluate(() => ({
      layerDisplay: getComputedStyle(document.getElementById('surface-texture')).display,
      playBtnBgImg: getComputedStyle(document.getElementById('start-stop-btn')).backgroundImage,
    }));
    expect(offState.layerDisplay).toBe('none');
    expect(offState.playBtnBgImg).toBe('none');
  });

  test('Pass 4 GPU cursor effects respond to pointer movement across themes and persist Cursor FX mode', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);
    await expect(page.locator('.ux-meter-presets')).toBeVisible();

    await expect(page.locator('#abgAmbientCanvas')).toBeAttached();
    await page.mouse.move(320, 260);
    await page.mouse.move(640, 380, { steps: 6 });
    await page.mouse.click(640, 380);

    const busState = await page.evaluate(() => ({
      hasBus: Boolean(window.__metroVisualBus),
      ptrActive: window.__metroVisualBus?.pointer?.active ?? 0,
      ptrClick: window.__metroVisualBus?.pointer?.clickPulse ?? 0,
      audioLow: window.__metroVisualBus?.audio?.low ?? -1,
    }));
    expect(busState.hasBus).toBe(true);
    expect(busState.ptrActive).toBeGreaterThan(0);
    expect(busState.audioLow).toBeGreaterThanOrEqual(0);

    await page.locator('#theme-menu-toggle').click();
    for (const theme of ['dark', 'arizonaTea', 'synthwave', 'gundam', 'manga']) {
      await page.locator(`#theme-menu button[data-theme="${theme}"]`).click();
      await page.mouse.move(280, 240);
      await page.mouse.move(520, 340, { steps: 4 });
    }

    await page.locator('#theme-menu button[data-interaction-fx-mode="subtle"]').click();
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-interaction-fx', 'subtle');

    await page.locator('#theme-menu-toggle').click();
    await page.locator('#theme-menu button[data-interaction-fx-mode="off"]').click();
    const hiddenCanvas = await page.evaluate(() => getComputedStyle(document.getElementById('abgAmbientCanvas')).display);
    expect(hiddenCanvas).toBe('none');
    expect(pageErrors).toEqual([]);
  });

  test('preserves all 16 equalizer/visualizer modes and core live controls', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);
    await expect(page.locator('.ux-meter-presets')).toBeVisible();

    await expect(page.locator('#visualizer-mode-btn')).toBeVisible();
    await expect(page.locator('#speed-trainer-btn')).toBeVisible();
    await expect(page.locator('#performance-view-btn')).toBeVisible();
    await expect(page.locator('#rehearsal-tools-panel')).toBeVisible();
    await expect(page.locator('#background-oscilloscope')).toBeAttached();

    const zCheck = await page.evaluate(() => ({
      textureZ: Number(getComputedStyle(document.getElementById('surface-texture')).zIndex),
      fxZ: Number(getComputedStyle(document.getElementById('abgAmbientCanvas')).zIndex),
      scopeZ: Number(getComputedStyle(document.getElementById('background-oscilloscope')).zIndex),
      scopeBg: getComputedStyle(document.getElementById('background-oscilloscope')).backgroundColor,
      mainZ: Number(getComputedStyle(document.querySelector('.main-container')).zIndex),
      playBtnBgImg: getComputedStyle(document.getElementById('start-stop-btn')).backgroundImage,
      cardTexVar: getComputedStyle(document.body).getPropertyValue('--surface-card-texture').trim(),
      trackGap: (() => {
        const title = document.querySelector('.track-controls > .track-name')?.getBoundingClientRect();
        const vol = document.querySelector('.track-volume-controls')?.getBoundingClientRect();
        return title && vol ? Math.round(vol.top - title.bottom) : -1;
      })(),
    }));
    expect(zCheck.textureZ).toBeLessThan(zCheck.fxZ);
    expect(zCheck.fxZ).toBeLessThan(zCheck.scopeZ);
    expect(zCheck.scopeZ).toBeLessThan(zCheck.mainZ);
    expect(zCheck.scopeBg).toBe('rgba(0, 0, 0, 0)');
    expect(zCheck.playBtnBgImg).toContain('assets/textures/default_btn.png');
    expect(zCheck.cardTexVar).toContain('assets/textures/default_card.png');
    expect(zCheck.trackGap).toBeGreaterThanOrEqual(2);

    const seenLabels = new Set();
    const blankModes = [];
    const btn = page.locator('#visualizer-mode-btn');
    for (let i = 0; i < 16; i += 1) {
      const label = (await btn.textContent()).trim();
      seenLabels.add(label);
      await page.waitForTimeout(80);
      const nonZeroPixels = await page.evaluate(() => {
        const c = document.getElementById('background-oscilloscope');
        const ctx = c?.getContext('2d');
        if (!ctx || !c.width || !c.height) return 0;
        const data = ctx.getImageData(0, 0, c.width, c.height).data;
        let count = 0;
        for (let p = 3; p < data.length; p += 64) {
          if (data[p] > 5) count += 1;
        }
        return count;
      });
      if (nonZeroPixels === 0) blankModes.push(label);
      await btn.click();
    }
    expect(seenLabels.size).toBe(16);
    expect(blankModes, 'Every equalizer mode must render visible pixels').toEqual([]);

    // Equalizers must stay strictly still when silent: neither self-undulating over time
    // nor faking sound in response to cursor sweeps or clicks.
    const snapshotScope = () => page.evaluate(() => {
      const c = document.getElementById('background-oscilloscope');
      const ctx = c?.getContext('2d');
      if (!ctx || !c.width || !c.height) return '';
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let hash = 2166136261;
      for (let i = 0; i < d.length; i += 32) {
        hash ^= d[i];
        hash = Math.imul(hash, 16777619);
      }
      return `${c.width}x${c.height}:${hash >>> 0}`;
    });
    await page.waitForTimeout(80);
    const beforeStill = await snapshotScope();
    await page.waitForTimeout(260);
    const afterWait = await snapshotScope();
    await page.mouse.move(260, 260);
    await page.mouse.move(860, 320, { steps: 6 });
    await page.mouse.click(860, 320);
    await page.waitForTimeout(120);
    const afterPointer = await snapshotScope();
    expect(afterWait, 'Silent equalizer must not undulate on its own').toBe(beforeStill);
    expect(afterPointer, 'Cursor movement/clicks must never fabricate equalizer audio').toBe(beforeStill);
  });

  test('Randomize Lock & Save Mixer preserves locked palette and restores saved roll', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);
    await expect(page.locator('.ux-meter-presets')).toBeVisible();
    await page.locator('#theme-menu-toggle').click();
    await page.locator('#random-theme-btn').click();

    const firstMain = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--Main').trim());
    await page.locator('#theme-menu button[data-lock-key="palette"]').click();
    await page.locator('#random-theme-btn').click();
    const secondMain = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--Main').trim());
    expect(secondMain).toBe(firstMain);

    await page.locator('#theme-menu button', { hasText: 'Save Roll' }).click();
    await page.locator('#theme-menu button[data-lock-key="palette"]').click();
    await page.locator('#theme-menu button[data-theme="tuxedo"]').click();
    await page.locator('#theme-menu button', { hasText: 'Load Roll' }).click();

    const restoredMain = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--Main').trim());
    expect(restoredMain).toBe(firstMain);
  });

  test('WCAG >= 4.5:1 contrast on .track-name and .random-btn across default, arizonaTea, comicBook, manga, hiVis + mobile overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoReady(page);

    for (const theme of ['default', 'arizonaTea', 'comicBook', 'manga', 'hiVis', 'tuxedo', 'nierAutomata', 'evangelion01', 'spiderMan']) {
      await page.locator('#theme-menu-toggle').click();
      await page.locator(`#theme-menu button[data-theme="${theme}"]`).click();
      await page.keyboard.press('Escape');

      const metrics = await page.evaluate(() => {
        const trackName = document.querySelector('.track-name');
        const randomBtn = document.querySelector('.track .random-btn');
        return {
          trackNameFg: trackName ? getComputedStyle(trackName).color : null,
          trackNameBg: trackName ? getComputedStyle(trackName).backgroundColor : null,
          randomFg: randomBtn ? getComputedStyle(randomBtn).color : null,
          randomBg: randomBtn ? getComputedStyle(randomBtn).backgroundColor : null,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });

      expect(metrics.overflow, `${theme} mobile 390px overflow`).toBeLessThanOrEqual(1);
      if (metrics.trackNameFg && metrics.trackNameBg) {
        const fg = parseRgb(metrics.trackNameFg);
        const bg = parseRgb(metrics.trackNameBg);
        if (fg && bg && bg.a > 0.8) {
          expect(contrastRatio(fg, bg), `${theme} .track-name contrast`).toBeGreaterThanOrEqual(4.5);
        }
      }
      if (metrics.randomFg && metrics.randomBg) {
        const fg = parseRgb(metrics.randomFg);
        const bg = parseRgb(metrics.randomBg);
        if (fg && bg && bg.a > 0.8) {
          expect(contrastRatio(fg, bg), `${theme} .random-btn contrast`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  test('measure long-press opens & stays open on release, updates subdivision, and stays readable in Manga', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);
    await expect(page.locator('.ux-meter-presets')).toBeVisible();
    await page.locator('#theme-menu-toggle').click();
    await page.locator('#theme-menu button[data-theme="manga"]').click();
    await page.keyboard.press('Escape');

    // 1. Real desktop long-press (mousedown -> hold 450ms -> mouseup in place) must open & STAY open
    const beat = page.locator('.bar-visual .beat-square').first();
    await beat.scrollIntoViewIfNeeded();
    const box = await beat.boundingBox();
    expect(box).toBeTruthy();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(450);
    await expect(page.locator('.subdivision-options-container.visible')).toHaveCount(2);
    await page.mouse.up();
    await page.waitForTimeout(120);
    await expect(page.locator('.subdivision-options-container.visible')).toHaveCount(2);

    // 2. Manga subdivision options & compact selects must have >= 4.5:1 WCAG contrast
    const contrastCheck = await page.evaluate(() => {
      const opts = [...document.querySelectorAll('.subdivision-options-container .subdivision-option')];
      const optStyles = opts.map((el) => {
        const s = getComputedStyle(el);
        return { text: el.textContent.trim(), fg: s.color, bg: s.backgroundColor };
      });
      const sel = document.querySelector('.compact-select');
      const selStyle = sel ? getComputedStyle(sel) : null;
      return {
        optStyles,
        selectFg: selStyle?.color || null,
        selectBg: selStyle?.backgroundColor || null,
      };
    });
    expect(contrastCheck.optStyles.length).toBeGreaterThanOrEqual(4);
    for (const o of contrastCheck.optStyles) {
      const fg = parseRgb(o.fg);
      const bg = parseRgb(o.bg);
      expect(contrastRatio(fg, bg), `Manga option "${o.text}" contrast`).toBeGreaterThanOrEqual(4.5);
    }
    if (contrastCheck.selectFg && contrastCheck.selectBg) {
      expect(contrastRatio(parseRgb(contrastCheck.selectFg), parseRgb(contrastCheck.selectBg)), 'Manga .compact-select contrast').toBeGreaterThanOrEqual(4.5);
    }

    // 3. Hovering across options leaves at most ONE .hovered option (no sticky red trail)
    const eighth = page.locator('.subdivision-option', { hasText: '1/8 (Eighth)' });
    const triplet = page.locator('.subdivision-option', { hasText: '1/8T (Triplet)' });
    await eighth.hover();
    await triplet.hover();
    await expect(page.locator('.subdivision-option.hovered')).toHaveCount(1);

    // 4. Clicking an option after releasing long-press commits the new subdivision
    await eighth.click();
    await expect(page.locator('.subdivision-options-container.visible')).toHaveCount(0);
    await expect(page.locator('.bar-beat-indicator').first()).toContainText('4┃2');

    // 5. Press-hold-drag-release onto an option also commits directly
    const beat2 = page.locator('.bar-visual .beat-square').first();
    const box2 = await beat2.boundingBox();
    await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(450);
    await expect(page.locator('.subdivision-options-container.visible')).toHaveCount(2);
    const quarterOpt = page.locator('.subdivision-option', { hasText: '1/4 (Quarter)' });
    const qBox = await quarterOpt.boundingBox();
    await page.mouse.move(qBox.x + qBox.width / 2, qBox.y + qBox.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect(page.locator('.bar-beat-indicator').first()).toContainText('4┃1');

    // 6. Long-press with slight mouse hand drift (~16px) still opens cleanly
    const box3 = await page.locator('.bar-visual .beat-square').first().boundingBox();
    await page.mouse.move(box3.x + box3.width / 2, box3.y + box3.height / 2);
    await page.mouse.down();
    await page.mouse.move(box3.x + box3.width / 2 + 16, box3.y + box3.height / 2 + 4, { steps: 2 });
    await page.waitForTimeout(420);
    await expect(page.locator('.subdivision-options-container.visible')).toHaveCount(2);
    await page.mouse.up();
    await page.keyboard.press('Escape');
    await expect(page.locator('.subdivision-options-container.visible')).toHaveCount(0);

    // 7. Long-press on measure bar works EVEN WHILE PLAYING (host/solo) and updates subdivision cleanly
    await page.locator('#start-stop-btn').click();
    await expect.poll(() => page.evaluate(async () => (await import('./js/appState.js')).default.isPlaying())).toBe(true);
    const beatPlay = page.locator('.bar-visual .beat-square').first();
    await beatPlay.scrollIntoViewIfNeeded();
    const boxPlay = await beatPlay.boundingBox();
    await page.mouse.move(boxPlay.x + boxPlay.width / 2, boxPlay.y + boxPlay.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await expect(page.locator('.subdivision-options-container.visible')).toHaveCount(2);
    await page.mouse.up();
    await page.locator('.subdivision-option', { hasText: '1/8 (Eighth)' }).click();
    await expect(page.locator('.bar-beat-indicator').first()).toContainText('4┃2');
    await page.locator('#start-stop-btn').click();
  });

  test('centered slider thumbs, functional buttons, mouse drag-to-paint, FX equalizer pipeline, and 20 UX upgrades', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);
    await expect(page.locator('.ux-meter-presets')).toBeVisible();

    // 1. Centered slider thumb CSS variables, themed border-radius & live progress fill + zero vertical scroll with 1 track
    const layoutAndSliderCheck = await page.evaluate(() => {
      const sliders = [
        document.querySelector('.tempo-slider input[type="range"]'),
        document.getElementById('volume-slider-input'),
        document.querySelector('.track-volume-slider'),
        document.querySelector('.track-pitch-slider'),
        document.querySelector('.track-swing-slider'),
      ].filter(Boolean);
      const rootStyle = getComputedStyle(document.documentElement);
      const mainContainer = document.querySelector('.main-container');
      const rehearsal = document.getElementById('rehearsal-tools-panel');
      const addTrack = document.getElementById('add-track-btn');
      const measures = document.querySelector('.measures-container');
      return {
        trackCount: document.body.dataset.trackCount,
        docScrollHeight: document.documentElement.scrollHeight,
        docClientHeight: document.documentElement.clientHeight,
        mainScrollHeight: mainContainer ? mainContainer.scrollHeight : 0,
        mainClientHeight: mainContainer ? mainContainer.clientHeight : 0,
        measuresBottom: measures ? Math.round(measures.getBoundingClientRect().bottom) : 0,
        addTrackBottom: addTrack ? Math.round(addTrack.getBoundingClientRect().bottom) : 0,
        rehearsalBottom: rehearsal ? Math.round(rehearsal.getBoundingClientRect().bottom) : 0,
        borderRadius: rootStyle.getPropertyValue('--BorderRadius').trim(),
        scrollbarRadius: rootStyle.getPropertyValue('--scrollbar-radius').trim(),
        sliderTrackRadius: rootStyle.getPropertyValue('--slider-track-radius').trim(),
        sliders: sliders.map((el) => {
          const s = getComputedStyle(el);
          return {
            trackH: s.getPropertyValue('--slider-track-h').trim(),
            thumbSize: s.getPropertyValue('--slider-thumb-size').trim(),
            fillEnd: el.style.getPropertyValue('--slider-fill-end').trim(),
            radius: s.borderRadius,
          };
        }),
      };
    });
    expect(layoutAndSliderCheck.trackCount).toBe('1');
    expect(layoutAndSliderCheck.docScrollHeight, 'Document must not vertically scroll with 1 track at 1280x800').toBeLessThanOrEqual(layoutAndSliderCheck.docClientHeight + 2);
    expect(layoutAndSliderCheck.mainScrollHeight, 'Main scroll container must fit 1 track without vertical scrolling at 1280x800').toBeLessThanOrEqual(layoutAndSliderCheck.mainClientHeight + 2);
    expect(layoutAndSliderCheck.measuresBottom, 'BEATS/BARS row must be visible without scrolling').toBeLessThanOrEqual(800);
    expect(layoutAndSliderCheck.addTrackBottom, '+ Track button must be visible without scrolling').toBeLessThanOrEqual(800);
    expect(layoutAndSliderCheck.rehearsalBottom, 'Rehearsal tools panel must be visible without scrolling').toBeLessThanOrEqual(800);
    expect(layoutAndSliderCheck.scrollbarRadius).toBe(`min(${layoutAndSliderCheck.borderRadius}, 10px)`);
    expect(layoutAndSliderCheck.sliderTrackRadius).toBe(`min(${layoutAndSliderCheck.borderRadius}, 10px)`);
    expect(layoutAndSliderCheck.sliders.length).toBe(5);
    for (const s of layoutAndSliderCheck.sliders) {
      expect(s.trackH).toBe('6px');
      expect(s.thumbSize).toMatch(/^\d+px$/);
      expect(s.fillEnd).toMatch(/%$/);
      expect(s.radius).toBe('10px');
    }

    // Verify scrollbar & slider radii dynamically snap to 0px in sharp-corner Manga theme, then restore Default
    await page.locator('#theme-menu-toggle').click();
    await page.locator('#theme-menu button[data-theme="manga"]').click();
    const mangaRadiusCheck = await page.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement);
      const vol = document.getElementById('volume-slider-input');
      return {
        borderRadius: rootStyle.getPropertyValue('--BorderRadius').trim(),
        scrollbarRadius: rootStyle.getPropertyValue('--scrollbar-radius').trim(),
        sliderRadius: vol ? getComputedStyle(vol).borderRadius : '',
      };
    });
    expect(mangaRadiusCheck.borderRadius).toBe('0px');
    expect(mangaRadiusCheck.scrollbarRadius).toBe('min(0px, 10px)');
    expect(mangaRadiusCheck.sliderRadius).toBe('0px');
    await page.locator('#theme-menu button[data-theme="default"]').click();
    await page.keyboard.press('Escape');

    // 2. Inline click-to-type BPM, 1/2x & 2x multipliers, Shift+Click +/-10 BPM
    await page.locator('.bpm-display .tempo').click();
    const bpmInput = page.locator('.ux-bpm-input');
    await expect(bpmInput).toBeVisible();
    await bpmInput.fill('140');
    await bpmInput.press('Enter');
    await expect(page.locator('.bpm-display .tempo')).toHaveText('140');
    await expect(page.locator('#ux-toast')).toContainText('140 BPM');

    await page.locator('.ux-tempo-half').click();
    await expect(page.locator('.bpm-display .tempo')).toHaveText('70');
    await page.locator('.ux-tempo-double').click();
    await expect(page.locator('.bpm-display .tempo')).toHaveText('140');
    await page.locator('.increase-tempo').click({ modifiers: ['Shift'] });
    await expect(page.locator('.bpm-display .tempo')).toHaveText('150');

    // 3. Mathrock quick meter preset (7/8 -> 7┃2, then back to 4/4 -> 4┃1) + pure-CSS beat numbers
    await page.locator('.ux-meter-btn', { hasText: '7/8' }).click();
    await expect(page.locator('.bar-beat-indicator').first()).toContainText('7┃2');
    await expect(page.locator('.bar-visual .beat-square.main-beat-marker[data-beat-num]').first()).toHaveAttribute('data-beat-num', '1');
    await page.locator('.ux-meter-btn', { hasText: '4/4' }).click();
    await expect(page.locator('.bar-beat-indicator').first()).toContainText('4┃1');

    // 4. Functional buttons: Accel modal + Esc, Samples modal + Esc, A/B Loop, Song Mode, Keep Awake, Mute/Solo + Clear pill, + Track + Remove
    await page.locator('#speed-trainer-btn').click();
    await expect(page.locator('#speed-trainer-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#speed-trainer-modal')).toBeHidden();

    await page.locator('#manage-recordings-btn').click();
    await expect(page.locator('#manage-recordings-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#manage-recordings-modal')).toBeHidden();

    await page.locator('#ab-loop-toggle-btn').click();
    await expect(page.locator('#ab-loop-toggle-btn')).toHaveClass(/active/);
    await page.locator('#ab-loop-toggle-btn').click();

    await page.locator('#song-mode-enabled').click();
    await expect(page.locator('#song-mode-panel')).toBeVisible();
    await page.locator('#song-mode-enabled').click();
    await expect(page.locator('#song-mode-panel')).toBeHidden();

    await page.locator('.track-mute-btn').first().click();
    await expect(page.locator('.ux-mix-alert-banner')).toBeVisible();
    await page.locator('.ux-clear-mix-btn').click();
    await expect(page.locator('.ux-mix-alert-banner')).toBeHidden();

    await page.locator('#add-track-btn').click();
    await expect(page.locator('.track')).toHaveCount(2);
    await page.locator('.track-remove-btn').last().click();
    await expect(page.locator('.track')).toHaveCount(1);

    // 5. Double-click slider reset (Pitch -> 0st)
    const pitchSlider = page.locator('.track-pitch-slider').first();
    await pitchSlider.fill('7');
    await pitchSlider.dispatchEvent('input');
    await pitchSlider.dblclick();
    await expect(pitchSlider).toHaveValue('0');

    // 6. Desktop mouse drag-to-paint in Rest & Accent modes + Edit Mode Banner + Esc exit
    const restBtn = page.locator('.rest-button').first();
    await restBtn.scrollIntoViewIfNeeded();
    await restBtn.click();
    await expect(page.locator('.ux-edit-mode-banner')).toBeVisible();
    const beats = page.locator('.bar-visual .beat-square');
    await beats.nth(0).scrollIntoViewIfNeeded();
    const b0 = await beats.nth(0).boundingBox();
    const b3 = await beats.nth(3).boundingBox();
    await page.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2);
    await page.mouse.down();
    await page.mouse.move(b3.x + b3.width / 2, b3.y + b3.height / 2, { steps: 12 });
    await page.mouse.up();
    await expect(page.locator('.bar-visual .beat-square.rested')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ux-edit-mode-banner')).toBeHidden();

    const accentBtn = page.locator('.accent-button').first();
    await accentBtn.click();
    await expect(page.locator('.ux-edit-mode-banner')).toBeVisible();
    const b1 = await beats.nth(1).boundingBox();
    const b2 = await beats.nth(2).boundingBox();
    await page.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2);
    await page.mouse.down();
    await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(beats.nth(1)).toHaveClass(/accent-note/);
    await expect(beats.nth(2)).toHaveClass(/accent-note/);
    await page.locator('.ux-exit-edit-btn').click();
    await expect(page.locator('.ux-edit-mode-banner')).toBeHidden();

    // 7. FX effects on equalizer + FX bypass + FX micro-badge
    const fxResult = await page.evaluate(async () => {
      const AppState = (await import('./js/appState.js')).default;
      const Oscilloscope = (await import('./js/oscilloscope.js')).default;
      const tracks = AppState.getTracks();
      const orig = structuredClone(tracks[0].mainBeatSound);
      AppState.updateTrack(0, {
        mainBeatSound: {
          ...orig,
          settings: { ...(orig.settings || {}), reverbMix: 0.7, distortion: 0.6, delayMix: 0.5, fxBypass: false },
        },
      });
      const activeFx = Oscilloscope.getVisualizerEffects();
      Oscilloscope.ensureEffectCanvases(Oscilloscope.canvas.width, Oscilloscope.canvas.height);
      Oscilloscope.applyVisualizerEffects(activeFx);
      const historyAfterDelay = Oscilloscope.frameHistory.length;

      AppState.updateTrack(0, {
        mainBeatSound: {
          ...orig,
          settings: { ...(orig.settings || {}), reverbMix: 0.7, distortion: 0.6, delayMix: 0.5, fxBypass: true },
        },
      });
      const bypassedFx = Oscilloscope.getVisualizerEffects();
      AppState.updateTrack(0, { mainBeatSound: orig });
      return { activeFx, historyAfterDelay, bypassedFx };
    });
    expect(fxResult.activeFx.reverb).toBeCloseTo(0.7, 2);
    expect(fxResult.activeFx.distortion).toBeCloseTo(0.6, 2);
    expect(fxResult.activeFx.delay).toBeCloseTo(0.5, 2);
    expect(fxResult.historyAfterDelay).toBeGreaterThan(0);
    expect(fxResult.bypassedFx).toEqual({ delay: 0, delayFeedback: 0.25, distortion: 0, reverb: 0, reverbFeedback: 0.25 });

    // 8. Sound Edit modal sliders stay attached & smoothly draggable during real mouse drag + vertical FX sliders stay vertical
    await page.locator('.track .sound-label').first().click();
    await expect(page.locator('#sound-settings-modal')).toBeVisible();
    const hpSlider = page.locator('#sound-param-highPassFrequency');
    await hpSlider.scrollIntoViewIfNeeded();
    const hpBefore = Number(await hpSlider.inputValue());
    const hpBox = await hpSlider.boundingBox();
    expect(hpBox).toBeTruthy();
    await page.evaluate(() => { window.__hpSliderRef = document.getElementById('sound-param-highPassFrequency'); });
    await page.mouse.move(hpBox.x + hpBox.width * 0.15, hpBox.y + hpBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(hpBox.x + hpBox.width * 0.72, hpBox.y + hpBox.height / 2, { steps: 10 });
    await page.mouse.up();
    const hpAfter = Number(await hpSlider.inputValue());
    const sameSliderNode = await page.evaluate(() => window.__hpSliderRef === document.getElementById('sound-param-highPassFrequency') && window.__hpSliderRef?.isConnected);
    expect(sameSliderNode, 'Slider DOM node must not detach mid-drag').toBe(true);
    expect(hpAfter, 'High-pass slider must smoothly drag to a higher value').toBeGreaterThan(hpBefore + 50);

    await page.locator('#sound-effects-btn').click();
    await expect(page.locator('#sound-effects-modal')).toBeVisible();
    const verticalCheck = await page.evaluate(() => {
      const v = document.querySelector('#sound-effects-modal input[type="range"].vertical-slider');
      if (!v) return null;
      const r = v.getBoundingClientRect();
      return { w: r.width, h: r.height };
    });
    if (verticalCheck) {
      expect(verticalCheck.h, 'Vertical FX slider must remain tall/vertical').toBeGreaterThan(verticalCheck.w * 2);
    }
    await page.locator('#sound-effects-close').click();
    await page.locator('#sound-settings-bottom-close').click();
    await expect(page.locator('#sound-settings-modal')).toBeHidden();

    // 9. Signal-honest cursor optics run cleanly across all 15 themes during active audio without errors
    const opticsCheck = await page.evaluate(async () => {
      const Oscilloscope = (await import('./js/oscilloscope.js')).default;
      const themes = ['default', 'dark', 'hiVis', 'synthwave', 'gundam', 'helloKitty', 'beach', 'iceCream', 'tuxedo', 'pastel', 'colorblind', 'comicBook', 'manga', 'arizonaTea', 'random'];
      window.__metroVisualBus.publishPointerMove(500, 320, 8, 4, 1280, 800);
      const prevPlate = document.body.dataset.plate;
      for (const t of themes) {
        document.body.dataset.plate = t;
        Oscilloscope.applyThemeCursorOptics(Oscilloscope.canvasCtx, Oscilloscope.getThemePalette(), 0.75);
      }
      document.body.dataset.plate = prevPlate;
      return themes.length;
    });
    expect(opticsCheck).toBe(15);

    // 10. Preset Save + Clear + occupancy dot + toast
    await page.locator('#preset-name-input').fill('Mathrock 7/8 Groove');
    await page.locator('.save-preset-btn').click();
    await expect(page.locator('#ux-toast')).toContainText('Saved to Slot 1');
    await page.locator('.clear-preset-btn').click();
    await expect(page.locator('#ux-toast')).toContainText('Cleared Slot 1');

    expect(pageErrors, 'Zero uncaught page errors').toEqual([]);
  });

  test('every core feature remains usable while playback is running', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);
    await expect(page.locator('.ux-meter-presets')).toBeVisible();

    // Start playback
    await page.locator('#start-stop-btn').click();
    await expect.poll(() => page.evaluate(async () => (await import('./js/appState.js')).default.isPlaying())).toBe(true);

    // 1. Measure long-press changes subdivision seamlessly WITHOUT stopping playback
    const beat0 = page.locator('.bar-visual .beat-square').first();
    await beat0.scrollIntoViewIfNeeded();
    const b0 = await beat0.boundingBox();
    await page.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(430);
    await expect(page.locator('.subdivision-options-container.visible')).toHaveCount(2);
    await page.mouse.up();
    await page.locator('.subdivision-option', { hasText: '1/8 (Eighth)' }).click();
    await expect(page.locator('.bar-beat-indicator').first()).toContainText('4┃2');
    expect(await page.evaluate(async () => (await import('./js/appState.js')).default.isPlaying())).toBe(true);

    // 2. Quick meter presets work live while playing
    await page.locator('.ux-meter-btn', { hasText: '7/8' }).click();
    await expect(page.locator('.bar-beat-indicator').first()).toContainText('7┃2');
    await page.locator('.ux-meter-btn', { hasText: '4/4' }).click();
    await expect(page.locator('.bar-beat-indicator').first()).toContainText('4┃1');

    // 3. Rest mode drag-to-paint & Accent mode work live while playing
    await page.locator('.rest-button').first().click();
    const beats = page.locator('.bar-visual .beat-square');
    await beats.nth(0).scrollIntoViewIfNeeded();
    const r0 = await beats.nth(0).boundingBox();
    const r2 = await beats.nth(2).boundingBox();
    await page.mouse.move(r0.x + r0.width / 2, r0.y + r0.height / 2);
    await page.mouse.down();
    await page.mouse.move(r2.x + r2.width / 2, r2.y + r2.height / 2, { steps: 10 });
    await page.mouse.up();
    await expect(page.locator('.bar-visual .beat-square.rested')).toHaveCount(3);
    await page.keyboard.press('Escape');

    // 4. Beat Edit opens sound settings modal live while playing
    await page.locator('.beat-edit-btn').first().click();
    await beats.nth(0).click();
    await expect(page.locator('#sound-settings-modal')).toBeVisible();
    await page.locator('#sound-settings-bottom-close').click();
    await expect(page.locator('#sound-settings-modal')).toBeHidden();
    await page.keyboard.press('Escape');

    // 5. Speed Trainer controls are enabled & editable while playing
    await page.locator('#speed-trainer-btn').click();
    await expect(page.locator('#st-enable-toggle')).toBeEnabled();
    await page.locator('#st-enable-toggle').check();
    await expect(page.locator('#st-enable-toggle')).toBeChecked();
    await page.locator('#st-enable-toggle').uncheck();
    await page.keyboard.press('Escape');

    // 6. Song Mode toggle & Add Section work live while playing
    await expect(page.locator('#song-mode-enabled')).toBeEnabled();
    await page.locator('#song-mode-enabled').click();
    await expect(page.locator('#song-mode-panel')).toBeVisible();
    await expect(page.locator('#add-song-section-btn')).toBeEnabled();
    await page.locator('#song-mode-enabled').click();

    // 7. Rehearsal Tools: Undo/Redo & Range Editor enabled while playing
    const rehearsalSummary = page.locator('#rehearsal-tools-panel > summary');
    await rehearsalSummary.click();
    await expect(page.locator('#rehearsal-tools .edit-history button', { hasText: 'Undo' })).toBeEnabled();
    await expect(page.locator('#rehearsal-tools button[data-action="preview"]')).toBeEnabled();

    // Playback is still running cleanly with zero errors
    expect(await page.evaluate(async () => (await import('./js/appState.js')).default.isPlaying())).toBe(true);
    await page.locator('#start-stop-btn').click();
    expect(pageErrors, 'Zero uncaught page errors during live playback editing').toEqual([]);
  });

  test('multi-track suite: Focus accordion, Sticky rail + Jump pills, Drag-to-Reorder live, 1-click Mixer, and Fold Header', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);

    // 1. Hidden when only 1 track exists
    await expect(page.locator('#mt-workspace-bar')).toBeHidden();

    // 2. Add 3 more tracks (total 4) -> workspace bar appears with 4 jump pills
    for (let i = 0; i < 3; i++) {
      await page.locator('#add-track-btn').click();
      await expect(page.locator('#all-tracks-wrapper > .track')).toHaveCount(i + 2);
    }
    await expect(page.locator('#all-tracks-wrapper > .track')).toHaveCount(4);
    await expect(page.locator('#mt-workspace-bar')).toBeVisible();
    await expect(page.locator('#mt-workspace-bar .mt-jump-pill')).toHaveCount(4);

    // 3. Click Track 1 jump pill -> selects Track 1
    await page.locator('#mt-workspace-bar .mt-jump-pill').nth(0).click();
    await expect(page.locator('#mt-workspace-bar .mt-jump-pill').nth(0)).toHaveClass(/is-selected/);

    // 4. Focus (Accordion) mode -> selected track expanded, 3 others folded into slim strips with live controls
    await page.locator('#mt-workspace-bar .mt-view-btn[data-mt-view="focus"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-mt-view', 'focus');
    const focusCheck = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#all-tracks-wrapper > .track')];
      return cards.map((c) => ({
        idx: Number(c.dataset.containerIndex),
        folded: c.classList.contains('mt-folded'),
        height: Math.round(c.getBoundingClientRect().height),
        beatsVisible: getComputedStyle(c.querySelector('.bar-visual')).display !== 'none',
        muteVisible: getComputedStyle(c.querySelector('.track-mute-btn')).display !== 'none',
      }));
    });
    expect(focusCheck[0].folded).toBe(false);
    expect(focusCheck[1].folded).toBe(true);
    expect(focusCheck[2].folded).toBe(true);
    expect(focusCheck[3].folded).toBe(true);
    expect(focusCheck[1].height).toBeLessThan(95);
    expect(focusCheck[1].beatsVisible).toBe(true);
    expect(focusCheck[1].muteVisible).toBe(true);

    // Clicking Track 3 name unfolds Track 3 and folds Track 1
    await page.locator('#all-tracks-wrapper > .track').nth(2).locator('.track-name').click();
    await expect(page.locator('#all-tracks-wrapper > .track').nth(2)).not.toHaveClass(/mt-folded/);
    await expect(page.locator('#all-tracks-wrapper > .track').nth(0)).toHaveClass(/mt-folded/);

    // 5. 1-Click Mixer Console -> FLIP animation runs, then all 4 vertical channel strips sit side-by-side
    await page.locator('#mt-workspace-bar .mt-view-btn[data-mt-view="mixer"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-mt-view', 'mixer');
    const flipAnimCount = await page.evaluate(() =>
      [...document.querySelectorAll('#all-tracks-wrapper > .track')].reduce((n, el) => n + el.getAnimations().length, 0)
    );
    expect(flipAnimCount, 'Switching to Mixer view should launch FLIP animations on track cards').toBeGreaterThan(0);
    await page.waitForTimeout(320);
    const mixerCheck = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#all-tracks-wrapper > .track')];
      return cards.map((c) => {
        const r = c.getBoundingClientRect();
        const fader = c.querySelector('.track-volume-slider').getBoundingClientRect();
        return { top: Math.round(r.top), width: Math.round(r.width), faderH: Math.round(fader.height) };
      });
    });
    expect(mixerCheck.length).toBe(4);
    for (const strip of mixerCheck) {
      expect(Math.abs(strip.top - mixerCheck[0].top)).toBeLessThanOrEqual(4);
      expect(strip.width).toBeLessThanOrEqual(180);
      expect(strip.faderH).toBeGreaterThanOrEqual(100);
    }

    // 6. Collapsible Top Header Drawer (▲ Header button & H key) -> hides header & docks mini-transport
    await page.locator('.mt-header-toggle').click();
    await expect(page.locator('body')).toHaveClass(/mt-header-collapsed/);
    await expect(page.locator('.top-controls-area')).toBeHidden();
    await expect(page.locator('#mt-workspace-bar .mt-mini-transport')).toBeVisible();
    await page.locator('#mt-workspace-bar .mt-bpm-up').click();
    await expect(page.locator('#mt-workspace-bar .mt-bpm-readout')).toHaveText('121 BPM');
    await page.keyboard.press('h');
    await expect(page.locator('body')).not.toHaveClass(/mt-header-collapsed/);
    await expect(page.locator('.top-controls-area')).toBeVisible();

    // 7. Live Drag-to-Reorder while playing (switch to Focus/Cards, start playback, drag Track 4 to top)
    await page.locator('#mt-workspace-bar .mt-view-btn[data-mt-view="focus"]').click();
    await page.evaluate(async () => {
      const AppState = (await import('./js/appState.js')).default;
      const tracks = AppState.getTracks();
      tracks[0].name = 'Kick Lead';
      tracks[3].name = 'Polyrhythm 7';
    });
    await page.locator('.mt-jump-pill').nth(3).click();
    await page.locator('#start-stop-btn').click();
    await page.waitForTimeout(320);

    const srcHandle = page.locator('#all-tracks-wrapper > .track').nth(3).locator('.mt-drag-handle');
    const dstTrack = page.locator('#all-tracks-wrapper > .track').nth(0);
    await srcHandle.scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    const srcBox = await srcHandle.boundingBox();
    const dstBox = await dstTrack.boundingBox();
    expect(srcBox && dstBox).toBeTruthy();
    await page.mouse.move(srcBox.x + srcBox.width / 2, srcBox.y + srcBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(dstBox.x + dstBox.width / 2, dstBox.y + 8, { steps: 6 });
    await page.mouse.up();

    const orderAfterDrag = await page.evaluate(async () => {
      const AppState = (await import('./js/appState.js')).default;
      return {
        playing: AppState.isPlaying(),
        names: AppState.getTracks().map((t) => t.name),
      };
    });
    expect(orderAfterDrag.playing).toBe(true);
    expect(orderAfterDrag.names[0]).toBe('Polyrhythm 7');
    await page.locator('#start-stop-btn').click();

    // 8. Batch 2: Polyrhythm Align view (equal-width stacked beat bars + left spine)
    await page.locator('#mt-workspace-bar .mt-view-btn[data-mt-view="align"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-mt-view', 'align');
    await page.waitForTimeout(320);
    const alignCheck = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#all-tracks-wrapper > .track')];
      return cards.map((c) => {
        const bar = c.querySelector('.bar-visual').getBoundingClientRect();
        return {
          left: Math.round(bar.left),
          right: Math.round(bar.right),
          spineW: getComputedStyle(c).borderLeftWidth,
        };
      });
    });
    expect(alignCheck.length).toBe(4);
    for (const lane of alignCheck) {
      expect(Math.abs(lane.left - alignCheck[0].left)).toBeLessThanOrEqual(2);
      expect(Math.abs(lane.right - alignCheck[0].right)).toBeLessThanOrEqual(2);
      expect(lane.spineW).toBe('5px');
    }

    // 9. Batch 2: Pin-to-Top reference track + Alt+2 direct jump
    const firstPin = page.locator('#all-tracks-wrapper > .track').nth(0).locator('.mt-pin-btn');
    await firstPin.click();
    await expect(page.locator('#all-tracks-wrapper > .track').nth(0)).toHaveClass(/mt-pinned/);
    await expect(page.locator('#mt-workspace-bar .mt-jump-pill').nth(0)).toHaveClass(/is-pinned/);
    await firstPin.click();
    await expect(page.locator('#all-tracks-wrapper > .track').nth(0)).not.toHaveClass(/mt-pinned/);

    await page.keyboard.press('Alt+2');
    await expect(page.locator('#mt-workspace-bar .mt-jump-pill').nth(1)).toHaveClass(/is-selected/);

    // 10. Batch 2: Filter & Search drawer (/), Auto-fold Muted, and Compare mode (Ctrl+Click pills)
    await page.locator('#mt-workspace-bar .mt-view-btn[data-mt-view="cards"]').click();
    await page.locator('#all-tracks-wrapper > .track').nth(1).locator('.track-mute-btn').click();
    await page.keyboard.press('/');
    await expect(page.locator('.mt-tools-drawer')).toBeVisible();
    await page.locator('.mt-autofold-btn').click();
    await expect(page.locator('#all-tracks-wrapper > .track').nth(1)).toHaveClass(/mt-folded/);
    await expect(page.locator('#all-tracks-wrapper > .track').nth(0)).not.toHaveClass(/mt-folded/);

    await page.locator('.mt-filter-btn[data-mt-filter="muted"]').click();
    await expect(page.locator('#all-tracks-wrapper > .track:not(.mt-filtered-out)')).toHaveCount(1);
    await page.locator('.mt-filter-btn[data-mt-filter="all"]').click();
    await expect(page.locator('#all-tracks-wrapper > .track:not(.mt-filtered-out)')).toHaveCount(4);

    await page.locator('.mt-search-input').fill('Polyrhythm 7');
    await expect(page.locator('#all-tracks-wrapper > .track:not(.mt-filtered-out)')).toHaveCount(1);
    await page.locator('.mt-compare-clear-btn').click();
    await expect(page.locator('#all-tracks-wrapper > .track:not(.mt-filtered-out)')).toHaveCount(4);

    await page.locator('#mt-workspace-bar .mt-jump-pill').nth(0).click({ modifiers: ['Control'] });
    await page.locator('#mt-workspace-bar .mt-jump-pill').nth(2).click({ modifiers: ['Control'] });
    await expect(page.locator('#all-tracks-wrapper > .track:not(.mt-filtered-out)')).toHaveCount(2);
    await page.locator('.mt-compare-clear-btn').click();
    await page.locator('.mt-autofold-btn').click();
    await page.locator('#all-tracks-wrapper > .track').nth(1).locator('.track-mute-btn').click();

    // 11. Batch 3: Global Third Sticky Edit-Mode & Filter bar, Rec/Mute/Solo/Rand in track sound row, Adaptive Columns, Track Groups + Batch Mute, Banks (5 tracks), Floating Minimap
    await expect(page.locator('.track .rest-button, .track .accent-button, .track .beat-edit-btn, .track .slice-btn')).toHaveCount(0);
    await expect(page.locator('.track').first().locator('.track-sound-controls .mode-buttons-col .track-record-btn')).toHaveCount(1);
    await expect(page.locator('.track').first().locator('.track-sound-controls .mode-buttons-col .track-mute-btn')).toHaveCount(1);
    await expect(page.locator('.track').first().locator('.track-sound-controls .mode-buttons-col .track-solo-btn')).toHaveCount(1);
    await expect(page.locator('.track').first().locator('.track-sound-controls .mode-buttons-col .random-btn')).toHaveCount(1);
    await expect(page.locator('.track').first().locator('.track-sound-controls .mode-buttons-col .random-btn .control-icon')).toHaveText('?');
    await expect(page.locator('#mt-minimap-drawer .mt-edit-btn, #mt-minimap-drawer .mt-tools-toggle, #mt-minimap-drawer .mt-mm-undo, #mt-minimap-drawer .mt-mm-redo, #mt-minimap-drawer .mt-mm-add-btn')).toHaveCount(0);
    await expect(page.locator('#sticky-edit-filter-bar #sticky-undo-btn')).toBeVisible();
    await expect(page.locator('#sticky-edit-filter-bar #sticky-redo-btn')).toBeVisible();
    await expect(page.locator('#sticky-edit-filter-bar #sticky-add-track-btn')).toBeVisible();
    const sharedRest = page.locator('#sticky-edit-filter-bar .mt-edit-btn[data-mt-edit="rest"]');
    await sharedRest.click();
    await expect(sharedRest).toHaveClass(/is-active/);
    await sharedRest.click();
    await expect(sharedRest).not.toHaveClass(/is-active/);

    await page.locator('.mt-col-btn[data-mt-col="1"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-mt-cols', '1');
    await page.locator('.mt-col-btn[data-mt-col="auto"]').click();

    await page.locator('#all-tracks-wrapper > .track').nth(0).locator('.mt-group-btn').click();
    await page.locator('#all-tracks-wrapper > .track').nth(1).locator('.mt-group-btn').click();
    await expect(page.locator('#all-tracks-wrapper > .track').nth(0).locator('.mt-group-btn')).toHaveText('Drums');
    await page.locator('.mt-group-select').selectOption('Drums');
    await expect(page.locator('#all-tracks-wrapper > .track:not(.mt-filtered-out)')).toHaveCount(2);
    await page.locator('.mt-group-mute-btn').click();
    await expect(page.locator('#all-tracks-wrapper > .track').nth(0)).toHaveClass(/muted/);
    await expect(page.locator('#all-tracks-wrapper > .track').nth(1)).toHaveClass(/muted/);
    await page.locator('.mt-group-mute-btn').click();
    await page.locator('.mt-group-select').selectOption('all');

    // Add 5th track -> Banks mode pages 4 on B1 and 1 on B2, and Minimap lists all 5
    await page.locator('#add-track-btn').click();
    await expect(page.locator('#all-tracks-wrapper > .track')).toHaveCount(5);
    await page.locator('.mt-banks-btn').click();
    await expect(page.locator('.mt-bank-tab')).toHaveCount(2);
    await page.locator('.mt-bank-tab[data-bank-index="0"]').click();
    await expect(page.locator('#all-tracks-wrapper > .track:not(.mt-filtered-out)')).toHaveCount(4);
    await page.locator('.mt-bank-tab[data-bank-index="1"]').click();
    await expect(page.locator('#all-tracks-wrapper > .track:not(.mt-filtered-out)')).toHaveCount(1);
    await page.locator('.mt-banks-btn').click();

    await expect(page.locator('#mt-minimap-toggle')).toBeVisible();
    await page.locator('#mt-minimap-toggle').click();
    await expect(page.locator('#mt-minimap-drawer')).toBeVisible();
    await expect(page.locator('#mt-minimap-drawer .mt-minimap-row')).toHaveCount(5);
    await page.locator('#mt-minimap-drawer .mt-minimap-row').nth(0).click();
    await expect(page.locator('#mt-workspace-bar .mt-jump-pill').nth(0)).toHaveClass(/is-selected/);
    await page.locator('.mt-minimap-close').click();
    await expect(page.locator('#mt-minimap-drawer')).toBeHidden();

    // 12. Removing back down to 1 track auto-hides the multi-track bar & minimap and restores single-track fit
    for (let i = 0; i < 4; i++) {
      await page.locator('#all-tracks-wrapper > .track').last().locator('.track-remove-btn').click();
      await expect(page.locator('#all-tracks-wrapper > .track')).toHaveCount(4 - i);
    }
    await expect(page.locator('#all-tracks-wrapper > .track')).toHaveCount(1);
    await expect(page.locator('#mt-workspace-bar')).toBeHidden();
    await expect(page.locator('#mt-minimap-shell')).toBeHidden();
    expect(pageErrors).toEqual([]);
  });

  test('mobile (<768px): top share bar stays fixed above sticky play/tempo bar, Map is bottom-left, and long-pressing slider labels resets them', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await gotoReady(page);

    // Add 2 more tracks (3 tracks total so floating Map appears and page scrolls)
    for (let i = 0; i < 2; i++) {
      await page.locator('#add-track-btn').click();
      await expect(page.locator('#all-tracks-wrapper > .track')).toHaveCount(i + 2);
    }

    // Scroll down past the main transport so sticky mobile controls engage
    await page.evaluate(() => {
      window.scrollTo(0, 900);
      const mc = document.querySelector('.main-container');
      if (mc) mc.scrollTop = 900;
    });
    await page.waitForTimeout(250);

    const mobileCheck = await page.evaluate(() => {
      const topBar = document.querySelector('.top-controls-area');
      const stickyBar = document.getElementById('sticky-mobile-controls');
      const editFilterBar = document.getElementById('sticky-edit-filter-bar');
      const mapBtn = document.getElementById('mt-minimap-toggle');
      const topRect = topBar.getBoundingClientRect();
      const stickyRect = stickyBar.getBoundingClientRect();
      const efRect = editFilterBar.getBoundingClientRect();
      const mapRect = mapBtn.getBoundingClientRect();
      return {
        topPosition: getComputedStyle(topBar).position,
        topTop: Math.round(topRect.top),
        topBottom: Math.round(topRect.bottom),
        stickyActive: stickyBar.classList.contains('sticky-active'),
        stickyTop: Math.round(stickyRect.top),
        stickyBottom: Math.round(stickyRect.bottom),
        efPosition: getComputedStyle(editFilterBar).position,
        efTop: Math.round(efRect.top),
        efHeight: Math.round(efRect.height),
        mapLeft: Math.round(mapRect.left),
        mapBottom: Math.round(mapRect.bottom),
        vpWidth: window.innerWidth,
        vpHeight: window.innerHeight,
      };
    });

    // 0. Zero overlap in mobile top-left timing controls (Total Beats, Subdiv, Count-In vs Meter pills)
    const timingLayout = await page.evaluate(() => {
      const groups = [...document.querySelectorAll('.timing-controls-group > .control-group')].map((el) => el.getBoundingClientRect());
      const meter = document.querySelector('.timing-controls-group > .ux-meter-strip')?.getBoundingClientRect();
      return { groups, meter };
    });
    expect(timingLayout.groups.length).toBeGreaterThanOrEqual(3);
    for (let i = 0; i < timingLayout.groups.length; i++) {
      expect(timingLayout.groups[i].width).toBeGreaterThan(40);
      if (i > 0) expect(timingLayout.groups[i].left).toBeGreaterThanOrEqual(timingLayout.groups[i - 1].right - 2);
    }
    if (timingLayout.meter) {
      expect(timingLayout.meter.top).toBeGreaterThanOrEqual(timingLayout.groups[0].bottom - 2);
    }

    // 1. Top share/sync bar stays fixed at top: 0, flush above sticky play/tempo bar,
    //    and 3rd sticky bar (Beat Edit Modes + Filter) sticks flush directly beneath sticky play/tempo bar!
    expect(mobileCheck.topPosition).toBe('fixed');
    expect(mobileCheck.topTop).toBe(0);
    expect(mobileCheck.topBottom).toBeGreaterThanOrEqual(50);
    expect(mobileCheck.stickyActive).toBe(true);
    expect(Math.abs(mobileCheck.stickyTop - mobileCheck.topBottom)).toBeLessThanOrEqual(3);
    expect(mobileCheck.efPosition).toBe('sticky');
    expect(Math.abs(mobileCheck.efTop - mobileCheck.stickyBottom)).toBeLessThanOrEqual(4);
    expect(mobileCheck.efHeight).toBeGreaterThanOrEqual(34);
    // Filter drawer opens directly from the 3rd sticky bar while scrolled
    await page.locator('#sticky-edit-filter-bar .mt-tools-toggle').click();
    await expect(page.locator('#sticky-edit-filter-bar .mt-tools-drawer')).toBeVisible();
    await page.locator('#sticky-edit-filter-bar .mt-tools-toggle').click();
    await expect(page.locator('#sticky-edit-filter-bar .mt-tools-drawer')).toBeHidden();

    // 2. Floating Track Map sits in the bottom-left corner and exposes Cards/Focus/Align/Mixer + Edit Modes from any scroll position
    expect(mobileCheck.mapLeft).toBeLessThan(40);
    expect(mobileCheck.mapBottom).toBeGreaterThan(mobileCheck.vpHeight - 60);
    await page.locator('#mt-minimap-toggle').click();
    await expect(page.locator('#mt-minimap-drawer')).toBeVisible();
    await page.locator('#mt-minimap-drawer .mt-mm-view-btn[data-mt-view="mixer"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-mt-view', 'mixer');
    await page.locator('#mt-minimap-drawer .mt-mm-view-btn[data-mt-view="focus"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-mt-view', 'focus');
    await page.locator('#mt-minimap-drawer .mt-mm-view-btn[data-mt-view="cards"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-mt-view', 'cards');
    await page.locator('#mt-minimap-drawer .mt-minimap-close').click();

    // 3. Long-pressing a slider's label resets it to its original position (test Pitch & Swing on Track 1)
    const pitchSlider = page.locator('#all-tracks-wrapper > .track').first().locator('.track-pitch-slider');
    const pitchLabel = page.locator('#all-tracks-wrapper > .track').first().locator('.track-pitch-group .track-slider-label');
    await pitchSlider.scrollIntoViewIfNeeded();
    await pitchSlider.fill('8');
    await pitchSlider.dispatchEvent('input');
    await expect(pitchSlider).toHaveValue('8');

    await pitchLabel.scrollIntoViewIfNeeded();
    const pBox = await pitchLabel.boundingBox();
    expect(pBox).toBeTruthy();
    await page.mouse.move(pBox.x + pBox.width / 2, pBox.y + pBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(480);
    await page.mouse.up();
    await expect(pitchSlider).toHaveValue('0');
    await expect(page.locator('#ux-toast')).toContainText('Track pitch reset to 0st');

    // Also verify Swing label long-press reset
    const swingSlider = page.locator('#all-tracks-wrapper > .track').first().locator('.track-swing-slider');
    const swingLabel = page.locator('#all-tracks-wrapper > .track').first().locator('.track-swing-group .track-slider-label');
    await swingSlider.fill('65');
    await swingSlider.dispatchEvent('input');
    await expect(swingSlider).toHaveValue('65');
    await swingLabel.scrollIntoViewIfNeeded();
    const sBox = await swingLabel.boundingBox();
    await page.mouse.move(sBox.x + sBox.width / 2, sBox.y + sBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(480);
    await page.mouse.up();
    await expect(swingSlider).toHaveValue('0');
    await expect(page.locator('#ux-toast')).toContainText('Track swing reset to 0%');

    expect(pageErrors).toEqual([]);
  });

  test('new buttons & beat squares are textured, Pistachio uses unique per-piece wood offsets, Gundam/Hello Kitty align world-space, and clicking a beat triggers track controls', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);

    // Add 2nd track so multi-track buttons & track selection switching can be tested
    await page.locator('#add-track-btn').click();
    await expect(page.locator('#all-tracks-wrapper > .track')).toHaveCount(2);

    // 1. Pistachio (default): piece mode, textured beats & multi-track buttons, unique offsets per beat
    const pistachioCheck = await page.evaluate(() => {
      const beats = [...document.querySelectorAll('#all-tracks-wrapper .beat-square')];
      const mtBtn = document.querySelector('#mt-workspace-bar .mt-view-btn');
      const meterBtn = document.querySelector('.ux-meter-btn');
      return {
        mode: document.body.dataset.textureMode,
        beatBg: getComputedStyle(beats[0]).backgroundImage,
        mtBtnBg: getComputedStyle(mtBtn).backgroundImage,
        meterBtnBg: getComputedStyle(meterBtn).backgroundImage,
        beat0Ox: beats[0].style.getPropertyValue('--tex-ox'),
        beat1Ox: beats[1].style.getPropertyValue('--tex-ox'),
      };
    });
    expect(pistachioCheck.mode).toBe('piece');
    expect(pistachioCheck.beatBg).toContain('assets/textures/default_btn.png');
    expect(pistachioCheck.mtBtnBg).toContain('assets/textures/default_btn.png');
    expect(pistachioCheck.meterBtnBg).toContain('assets/textures/default_btn.png');
    expect(pistachioCheck.beat0Ox).not.toBe('');
    expect(pistachioCheck.beat0Ox).not.toBe(pistachioCheck.beat1Ox);

    // 2. Clicking a beat in Track 1 (when Track 2 is selected) triggers Track 1's controls (.selected + .measures-container.showing)
    await expect(page.locator('#all-tracks-wrapper > .track').nth(1)).toHaveClass(/selected/);
    const track1Beat = page.locator('#all-tracks-wrapper > .track').nth(0).locator('.beat-square').first();
    await track1Beat.click();
    await expect(page.locator('#all-tracks-wrapper > .track').nth(0)).toHaveClass(/selected/);
    await expect(page.locator('#all-tracks-wrapper > .track').nth(0).locator('.measures-container')).toHaveClass(/showing/);
    await expect(page.locator('#all-tracks-wrapper > .track').nth(1)).not.toHaveClass(/selected/);

    // 3. Buttons & beat squares stay opaque with local scroll-attached textures (never fake-transparent fixed cutouts!)
    //    while world-aligned backdrops (Hello Kitty 64px plaid, Ice Cream 64px waffle) lock #surface-texture at (0, 0).
    await page.locator('#theme-menu-toggle').click();
    for (const theme of ['gundam', 'helloKitty', 'iceCream']) {
      await page.locator(`#theme-menu button[data-theme="${theme}"]`).click();
      const texCheck = await page.evaluate(() => {
        const beat = document.querySelector('#all-tracks-wrapper .beat-square');
        const btn = document.querySelector('#mt-workspace-bar .mt-view-btn');
        const bgEl = document.getElementById('surface-texture');
        const bs = getComputedStyle(beat);
        const btnStyle = getComputedStyle(btn);
        return {
          mode: document.body.dataset.textureMode,
          beatBg: bs.backgroundImage,
          beatAttach: bs.backgroundAttachment,
          btnAttach: btnStyle.backgroundAttachment,
          btnBgColor: btnStyle.backgroundColor,
          backdropPos: getComputedStyle(bgEl).backgroundPosition,
        };
      });
      const expectedBeatTex = `assets/textures/${theme}_btn.png`;
      expect(texCheck.beatBg).toContain(expectedBeatTex);
      expect(texCheck.beatAttach).toBe('scroll');
      expect(texCheck.btnAttach).toBe('scroll');
      expect(texCheck.btnBgColor).not.toBe('rgba(0, 0, 0, 0)');
      if (theme === 'helloKitty' || theme === 'iceCream') {
        expect(texCheck.mode).toBe('world');
        expect(texCheck.backdropPos).toMatch(/^(0px 0px|0% 0%)$/);
      }
    }

    // 4. Dark sky parallax scrolls with page and reveals new constellations below the fold
    await page.locator('#theme-menu button[data-theme="dark"]').click();
    await page.keyboard.press('Escape');
    for (let i = 0; i < 4; i++) await page.locator('#add-track-btn').click();
    await page.waitForTimeout(350);
    const beforeScroll = await page.evaluate(() => {
      const gl = document.getElementById('abgStarfieldGL');
      return { vis: gl?.dataset.visibleConstellations || '', scroll: gl?.dataset.skyScroll || '0' };
    });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(450);
    const afterScroll = await page.evaluate(() => {
      const gl = document.getElementById('abgStarfieldGL');
      return { vis: gl?.dataset.visibleConstellations || '', scroll: gl?.dataset.skyScroll || '0', y: window.scrollY };
    });
    if (afterScroll.y > 200 && beforeScroll.vis) {
      expect(Number(afterScroll.scroll)).toBeGreaterThan(Number(beforeScroll.scroll));
      expect(afterScroll.vis).not.toBe(beforeScroll.vis);
    }

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('#theme-menu-toggle').click();
    await page.locator('#theme-menu button[data-theme="default"]').click();
    await page.keyboard.press('Escape');
    expect(pageErrors).toEqual([]);
  });

  test('10 UX/UI upgrades: Slice picker, global Undo/Redo, Count-In overlay, sticky progress & drag-scrub, Map presets/compact/badges, and contrast guard', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);

    // #1 Inline Slice-Count Quick-Picker via right-click in Slice mode (from 3rd sticky bar)
    await page.locator('#sticky-edit-filter-bar .slice-btn').click();
    const beat2 = page.locator('#all-tracks-wrapper > .track').first().locator('.beat-square').nth(1);
    await beat2.click({ button: 'right' });
    await expect(page.locator('#ux-slice-picker')).toBeVisible();
    await page.locator('#ux-slice-picker .ux-slice-opt[data-slice-val="6"]').click();
    await expect(page.locator('#ux-slice-picker')).toBeHidden();
    await expect(beat2).toHaveAttribute('data-slice-count', '6');

    // #2 Global Undo / Redo live in Third Sticky Bar only (removed from Top Bar & Map)
    await expect(page.locator('.top-controls-area .ux-history-pill, #ux-top-undo-btn, #ux-top-redo-btn')).toHaveCount(0);
    const stickyUndo = page.locator('#sticky-undo-btn');
    const stickyRedo = page.locator('#sticky-redo-btn');
    await expect(stickyUndo).toBeEnabled();
    await stickyUndo.click();
    await expect(beat2).not.toHaveAttribute('data-slice-count', '6');
    await expect(stickyRedo).toBeEnabled();
    await stickyRedo.click();
    await expect(beat2).toHaveAttribute('data-slice-count', '6');

    // Exit Slice mode
    await page.locator('#sticky-edit-filter-bar .slice-btn').click();

    // #6 Collapsed Focus & Align Meter/Slice Metadata Badge (added via 3rd sticky +Track button)
    await page.locator('#sticky-add-track-btn').click();
    await expect(page.locator('#all-tracks-wrapper > .track')).toHaveCount(2);
    await page.locator('#mt-workspace-bar .mt-view-btn[data-mt-view="focus"]').click();
    const track1Meta = page.locator('#all-tracks-wrapper > .track').first().locator('.mt-track-meta-badge');
    await expect(track1Meta).toBeVisible();
    await expect(track1Meta).toContainText('4/4');
    await expect(track1Meta).toContainText('6×');

    // #7 Visual Count-In Countdown Overlay
    await page.evaluate(() => {
      document.dispatchEvent(new CustomEvent('metronomecountin', { detail: { beat: 0, totalBeats: 4, remaining: 4, barBeat: 1, accentEvery: 4, isAccent: true } }));
    });
    await expect(page.locator('#ux-countin-overlay')).toBeVisible();
    await expect(page.locator('#ux-countin-overlay .ux-countin-num')).toHaveText('1');
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('metronomecountincancel')));
    await expect(page.locator('#ux-countin-overlay')).toBeHidden();

    // #8 Per-Theme Contrast Auto-Guard (Gundam Play button icon is white on blue!)
    await page.locator('#theme-menu-toggle').click();
    await page.locator('#theme-menu button[data-theme="gundam"]').click();
    await page.keyboard.press('Escape');
    const playColors = await page.evaluate(() => {
      const btn = document.getElementById('start-stop-btn');
      const s = getComputedStyle(btn);
      return { color: s.color, bg: s.backgroundColor };
    });
    expect(playColors.color).toBe('rgb(255, 255, 255)');

    // #4, #5, #9, #10 on Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#add-track-btn').click();
    await page.evaluate(() => { window.scrollTo(0, 900); const mc = document.querySelector('.main-container'); if (mc) mc.scrollTop = 900; });
    await page.waitForTimeout(250);

    // #4 Sticky beat progress strip responds to live beat progress
    await page.evaluate(() => {
      document.dispatchEvent(new CustomEvent('metronomebeatprogress', { detail: { trackIndex: 0, bar: 0, beat: 1, stopped: false } }));
    });
    await expect(page.locator('#sticky-mobile-controls .sticky-progress-track')).toBeVisible();
    await expect(page.locator('#sticky-mobile-controls .sticky-progress-label')).toContainText('Bar 1');
    await page.evaluate(() => {
      document.dispatchEvent(new CustomEvent('metronomebeatprogress', { detail: { stopped: true } }));
    });
    await expect(page.locator('#sticky-mobile-controls .sticky-progress-track')).toBeHidden();

    // #10 Drag-to-Scrub BPM on sticky readout
    const bpmBox = await page.locator('#sticky-mobile-controls .sticky-tempo-display').boundingBox();
    expect(bpmBox).toBeTruthy();
    const bpmBefore = Number(await page.locator('#sticky-bpm-display').textContent());
    await page.mouse.move(bpmBox.x + bpmBox.width / 2, bpmBox.y + bpmBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(bpmBox.x + bpmBox.width / 2 + 65, bpmBox.y + bpmBox.height / 2, { steps: 6 });
    await page.mouse.up();
    const bpmAfter = Number(await page.locator('#sticky-bpm-display').textContent());
    expect(bpmAfter).toBeGreaterThan(bpmBefore + 15);

    // #5 Compact mobile track toggle & #9 Preset Slot quick-recall inside ☰ Map
    await page.locator('#mt-minimap-toggle').click();
    await expect(page.locator('#mt-minimap-drawer')).toBeVisible();
    await page.locator('#mt-minimap-drawer .mt-mm-compact-btn').click();
    await expect(page.locator('body')).toHaveClass(/mt-mobile-compact/);
    await page.locator('#mt-minimap-drawer .mt-mm-slot-btn[data-slot="1"]').click();
    await expect(page.locator('#preset-slot-select')).toHaveValue('1');

    expect(pageErrors).toEqual([]);
  });

  test('mobile thumb-only slider grab ignores off-thumb touch taps and small-beat confidence estimator disambiguates tiny beats', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await gotoReady(page);
    await expect(page.locator('#share-btn')).toHaveClass(/(?:^|\s)connected(?:\s|$)/);
    await page.waitForTimeout(250);

    // 1. Mobile touch thumb-only guard on Track Pitch slider (value starts at 0, thumb is centered at 50%)
    const pitchSlider = page.locator('#all-tracks-wrapper > .track').first().locator('.track-pitch-slider');
    await expect(pitchSlider).toBeVisible();
    await pitchSlider.scrollIntoViewIfNeeded();
    const offThumbResult = await pitchSlider.evaluate((el) => {
      const r = el.getBoundingClientRect();
      // Touch far left (off-thumb, ~10% from left when thumb is at 50%)
      el.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 11, isPrimary: true,
        clientX: r.left + 8, clientY: r.top + r.height / 2,
      }));
      el.value = '-10';
      el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 11, isPrimary: true }));
      return el.value;
    });
    expect(offThumbResult).toBe('0');

    // Touch directly on the thumb center -> allowed to adjust smoothly!
    const onThumbResult = await pitchSlider.evaluate((el) => {
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 12, isPrimary: true,
        clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
      }));
      const grabbed = el.classList.contains('ux-thumb-grabbed');
      el.value = '6';
      el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 12, isPrimary: true }));
      return { value: el.value, grabbed };
    });
    expect(onThumbResult.grabbed).toBe(true);
    expect(onThumbResult.value).toBe('6');

    // 2. Small-beat Gaussian confidence estimator: 32nd-note bar (32 tiny beats on 390px)
    await page.evaluate(async () => {
      const a = (await import('./js/appState.js')).default;
      const d = (await import('./js/barDisplayController.js')).default;
      const b0 = a.getTracks()[0].barSettings[0];
      a.updateTrack(0, { barSettings: [{ ...b0, beats: 4, subdivision: 8, rests: [], velocities: {}, beatSounds: {} }] });
      d.renderBarsAndControls(-1);
    });
    await page.locator('#sticky-edit-filter-bar .rest-button').click();
    const tinyBeat = page.locator('.beat-square').nth(10);
    await tinyBeat.scrollIntoViewIfNeeded();
    // Ambiguous touch near the seam between Beat 11 and Beat 12 -> opens confidence-ranked picker!
    await tinyBeat.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const x = r.right - 1;
      const y = r.top + r.height / 2;
      el.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 15, isPrimary: true, button: 0, width: 28, clientX: x, clientY: y,
      }));
      el.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 15, isPrimary: true, button: 0, width: 28, clientX: x, clientY: y,
      }));
    });
    const picker = page.locator('[data-confidence-picker="true"]');
    await expect(picker).toBeVisible();
    const confSummary = await picker.evaluate((el) => ({
      badge: el.querySelector('.beat-confidence-badge')?.textContent || '',
      cells: [...el.querySelectorAll('.beat-precision-cell')].map((c) => Number(c.dataset.confidence || 0)),
    }));
    expect(confSummary.badge).toMatch(/\d+% match/);
    expect(confSummary.cells.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(85);

    // One tap on candidate Beat 12 (index 11) commits the exact rest and dismisses the picker!
    await picker.locator('.beat-precision-cell', { hasText: /^12/ }).click();
    await expect(picker).toBeHidden();
    const rested = await page.evaluate(async () => {
      const a = (await import('./js/appState.js')).default;
      return a.getTracks()[0].barSettings[0].rests;
    });
    expect(rested).toContain(11);
    expect(pageErrors).toEqual([]);
  });

  test('13 studio upgrades (#2, #5, #7, #8, #9, #10, #14-#20) work seamlessly across desktop & mobile', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);
    await expect(page.locator('#share-btn')).toHaveClass(/(?:^|\s)connected(?:\s|$)/);
    await page.waitForTimeout(250);

    // #8: Velocity micro-bar custom property stamped on every beat square
    const beatVel = await page.locator('.beat-square').first().evaluate((el) => el.style.getPropertyValue('--beat-vel').trim());
    expect(beatVel).toMatch(/^\d+%$/);

    // #2: Beat Pattern Copy / Paste / Rotate
    await page.locator('#sticky-edit-filter-bar .rest-button').click();
    await page.locator('.bar-visual').first().locator('.beat-square').nth(1).click();
    await page.locator('#sticky-edit-filter-bar .rest-button').click();
    await page.locator('.su-rot-right-btn').first().click();
    const afterRotate = await page.evaluate(async () => (await import('./js/appState.js')).default.getTracks()[0].barSettings[0].rests);
    expect(afterRotate).toContain(2);

    await page.locator('.su-copy-bar-btn').first().click();
    await page.locator('.adjust-bar-length.increase-bar-length').first().click();
    await page.locator('.bar-visual').nth(1).click();
    await page.locator('.su-paste-bar-btn').first().click();
    const pastedRests = await page.evaluate(async () => (await import('./js/appState.js')).default.getTracks()[0].barSettings[1].rests);
    expect(pastedRests).toContain(2);

    // #5: Per-bar custom tempo & metric modulation + getPlaybackTempo()
    await page.locator('.su-bar-tempo-btn').first().click();
    await expect(page.locator('#su-bar-tempo-popover')).toBeVisible();
    await page.locator('#su-bar-tempo-popover .su-bar-bpm-input').fill('156');
    await page.locator('#su-bar-tempo-popover .su-bar-bpm-apply').click();
    await expect(page.locator('.bar-visual').nth(1).locator('.su-bar-tempo-badge')).toHaveText('156 BPM');
    const bar1Bpm = await page.evaluate(async () => (await import('./js/appState.js')).default.getPlaybackTempo(1));
    expect(bar1Bpm).toBe(156);

    // #7: Tap Accent Entry arming & K key stamp
    await page.locator('.su-tap-pattern-btn').first().click();
    await expect(page.locator('.su-tap-pattern-btn').first()).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('k');
    await page.locator('.su-tap-pattern-btn').first().click();

    // #9: Multi-bar horizontal timeline minimap appears at 4+ bars
    await page.locator('.adjust-bar-length.increase-bar-length').first().click();
    await page.locator('.adjust-bar-length.increase-bar-length').first().click();
    await expect(page.locator('.su-bar-timeline .su-tl-bar')).toHaveCount(4);
    await page.locator('.su-bar-timeline .su-tl-bar').nth(2).click();
    await expect(page.locator('.su-bar-timeline .su-tl-bar').nth(2)).toHaveClass(/is-selected/);

    // #10: Drag-to-reorder bars via .bar-beat-indicator (move Bar 2 with 156 BPM to Bar 1!)
    const ind1 = page.locator('.bar-visual').nth(1).locator('.bar-beat-indicator');
    const ind0 = page.locator('.bar-visual').nth(0).locator('.bar-beat-indicator');
    const b1 = await ind1.boundingBox();
    const b0 = await ind0.boundingBox();
    await page.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2);
    await page.mouse.down();
    await page.mouse.move(b0.x + b0.width / 2, b0.y + 2, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator('.bar-visual').nth(0).locator('.su-bar-tempo-badge')).toHaveText('156 BPM');

    // #14: Sound Picker SVG waveform thumbnails & Hover Audition toggle
    await page.locator('.sound-selector-trigger').first().click();
    await expect(page.locator('#sound-picker-modal')).toBeVisible();
    await expect(page.locator('#sound-picker-options .su-sound-wave').first()).toBeVisible();
    await expect(page.locator('#su-hover-audition-cb')).toBeVisible();
    await page.keyboard.press('Escape');

    // #15: Inline Mini FX popover on right-click of ✎ Main
    await page.locator('.main-sound-label').first().click({ button: 'right' });
    await expect(page.locator('#su-mini-fx-popover')).toBeVisible();
    await page.locator('#su-mini-fx-popover input[data-fx-key="reverbMix"]').fill('0.5');
    await page.locator('#su-mini-fx-popover input[data-fx-key="reverbMix"]').dispatchEvent('input');
    const reverbVal = await page.evaluate(async () => (await import('./js/appState.js')).default.getTracks()[0].mainBeatSound.settings.reverbMix);
    expect(reverbVal).toBeCloseTo(0.5, 2);
    await page.locator('#su-mini-fx-popover .su-pop-close').click();

    // #16, #17, #19, #20 inside Filter drawer: A/B Snapshot Compare, MIDI Export, Edge Flash, Coachmark Tour
    await page.locator('#sticky-edit-filter-bar .mt-tools-toggle').click();
    await expect(page.locator('.su-drawer-extras')).toBeVisible();

    // #16 Save Snap A at 120 BPM, change BPM to 144, save Snap B, recall Snap A -> 120 BPM!
    await page.locator('.su-snap-a').click();
    await page.evaluate(async () => {
      const a = (await import('./js/appState.js')).default;
      a.setTempo(144);
    });
    await page.locator('.su-snap-b').click();
    await page.locator('.su-snap-a').click();
    await expect.poll(() => page.evaluate(async () => (await import('./js/appState.js')).default.getTempo())).toBe(120);
    await page.locator('.su-snap-b').click();
    await expect.poll(() => page.evaluate(async () => (await import('./js/appState.js')).default.getTempo())).toBe(144);

    // #17 MIDI blob header check (MThd + MTrk)
    const midiInfo = await page.evaluate(async () => {
      const blob = window.__metronominalStudio.buildGrooveMidiBlob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      return {
        size: bytes.length,
        header: String.fromCharCode(...bytes.slice(0, 4)),
        chunk: String.fromCharCode(...bytes.slice(14, 18)),
      };
    });
    expect(midiInfo.header).toBe('MThd');
    expect(midiInfo.chunk).toBe('MTrk');
    expect(midiInfo.size).toBeGreaterThan(40);

    // #19 Screen-edge beat flash toggle
    await page.locator('.su-flash-btn').click();
    await expect(page.locator('.su-flash-btn')).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => {
      document.dispatchEvent(new CustomEvent('metronomebeatprogress', { detail: { trackIndex: 0, bar: 0, beat: 0, stopped: false } }));
    });
    await expect(page.locator('#su-edge-flash')).toHaveClass(/is-pulse/);

    // #20 3-step onboarding coachmark tour
    await page.locator('.su-tour-btn').click();
    await expect(page.locator('#su-coachmark')).toBeVisible();
    await expect(page.locator('#su-coachmark .su-tour-title')).toContainText('1/3');
    await page.locator('#su-coachmark .su-tour-next').click();
    await expect(page.locator('#su-coachmark .su-tour-title')).toContainText('2/3');
    await page.locator('#su-coachmark .su-tour-next').click();
    await expect(page.locator('#su-coachmark .su-tour-title')).toContainText('3/3');
    await page.locator('#su-coachmark .su-tour-next').click();
    await expect(page.locator('#su-coachmark')).toBeHidden();

    // #18 Mobile One-Handed Bottom Transport Drawer option
    await page.locator('#sticky-edit-filter-bar .mt-tools-toggle').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#sticky-add-track-btn').click();
    await page.locator('#mt-minimap-toggle').click();
    await expect(page.locator('.su-mm-dock-btn')).toBeVisible();
    await page.locator('.su-mm-dock-btn').click();
    await expect(page.locator('body')).toHaveClass(/su-mobile-bottom-dock/);
    const dockedRect = await page.locator('#sticky-edit-filter-bar').evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
    });
    expect(dockedRect.top).toBeGreaterThan(700);
    expect(dockedRect.bottom).toBeGreaterThanOrEqual(770);

    expect(pageErrors).toEqual([]);
  });

  test('Synthwave expandable menus render cleanly on top of containers with zero oval cutoffs or horizontal overflow', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoReady(page);
    await expect(page.locator('#share-btn')).toHaveClass(/(?:^|\s)connected(?:\s|$)/);

    await page.locator('#theme-menu-toggle').click();
    await page.locator('#theme-menu button[data-theme="synthwave"]').click();
    await page.waitForTimeout(350);

    const checkMenu = (sel) => page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const beforeCs = getComputedStyle(el, '::before');
      const cx = Math.max(1, Math.min(window.innerWidth - 2, r.left + r.width / 2));
      const cy = Math.max(1, Math.min(window.innerHeight - 2, r.top + r.height / 2));
      const topEl = document.elementFromPoint(cx, cy);
      const clippedControls = [...el.querySelectorAll('button, input, select')].filter((b) => {
        const br = b.getBoundingClientRect();
        return br.width > 0 && br.height > 0 && (br.right > r.right + 3 || br.left < r.left - 3);
      }).length;
      return {
        borderRadius: cs.borderRadius,
        beforeBorderRadius: beforeCs.borderRadius,
        beforeZ: beforeCs.zIndex,
        clippedControls,
        onTop: Boolean(topEl && (el === topEl || el.contains(topEl))),
        offscreenX: r.left < -1 || r.right > window.innerWidth + 1,
        parentTag: el.parentElement?.tagName,
      };
    }, sel);

    // #theme-menu promoted out of .main-container, chromatic 50% oval portal strictly behind (z-index: -1), controls on top
    const tm = await checkMenu('#theme-menu');
    expect(tm.borderRadius).toBe('16px');
    expect(tm.beforeBorderRadius).toBe('50%');
    expect(tm.beforeZ).toBe('-1');
    expect(tm.clippedControls).toBe(0);
    expect(tm.onTop).toBe(true);
    expect(tm.offscreenX).toBe(false);
    await page.keyboard.press('Escape');

    // #personal-monitoring ("My sound")
    await page.locator('#personal-monitoring > summary').click();
    const pm = await checkMenu('#personal-monitoring');
    expect(pm.borderRadius).toBe('16px');
    expect(pm.beforeBorderRadius).toBe('50%');
    expect(pm.beforeZ).toBe('-1');
    expect(pm.clippedControls).toBe(0);
    expect(pm.onTop).toBe(true);
    await page.locator('#personal-monitoring > summary').click();

    // #song-mode-panel
    await page.locator('#song-mode-enabled').click();
    const sm = await checkMenu('#song-mode-panel');
    expect(sm.borderRadius).toBe('16px');
    expect(sm.beforeBorderRadius).toBe('50%');
    expect(sm.clippedControls).toBe(0);
    expect(sm.onTop).toBe(true);
    await page.locator('#song-mode-enabled').click();

    // Filter drawer
    await page.locator('#sticky-edit-filter-bar .mt-tools-toggle').click();
    const fd = await checkMenu('#sticky-edit-filter-bar .mt-tools-drawer');
    expect(fd.clippedControls).toBe(0);
    expect(fd.onTop).toBe(true);
    await page.locator('#sticky-edit-filter-bar .mt-tools-toggle').click();

    // Subdivision floating menu (desktop)
    await page.waitForTimeout(280);
    const beat = page.locator('.bar-visual .beat-square').first();
    await beat.scrollIntoViewIfNeeded();
    const bb = await beat.boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(450);
    await page.mouse.up();
    await expect(page.locator('.subdivision-options-container.visible')).toHaveCount(2);
    const subCheck = await page.evaluate(() => [...document.querySelectorAll('.subdivision-options-container.visible')].map((el) => {
      const r = el.getBoundingClientRect();
      const clipped = [...el.querySelectorAll('.subdivision-option')].filter((o) => {
        const or = o.getBoundingClientRect();
        return or.right > r.right + 2 || or.left < r.left - 2;
      }).length;
      return {
        beforeRadius: getComputedStyle(el, '::before').borderRadius,
        beforeZ: getComputedStyle(el, '::before').zIndex,
        clipped,
      };
    }));
    for (const s of subCheck) {
      expect(s.beforeRadius).toBe('50%');
      expect(s.beforeZ).toBe('-1');
      expect(s.clipped).toBe(0);
    }
    await page.keyboard.press('Escape');

    // Mini FX popover
    await page.locator('.main-sound-label').first().click({ button: 'right' });
    const fx = await checkMenu('#su-mini-fx-popover');
    expect(fx.beforeBorderRadius).toBe('50%');
    expect(fx.beforeZ).toBe('-1');
    expect(fx.onTop).toBe(true);
    await page.locator('#su-mini-fx-popover .su-pop-close').click();

    // Map drawer (2 tracks)
    await page.locator('#sticky-add-track-btn').click();
    await page.locator('#mt-minimap-toggle').click();
    const mm = await checkMenu('#mt-minimap-drawer');
    expect(mm.beforeBorderRadius).toBe('50%');
    expect(mm.beforeZ).toBe('-1');
    expect(mm.clippedControls).toBe(0);
    expect(mm.onTop).toBe(true);

    expect(pageErrors).toEqual([]);
  });

  test('Mobile touch (390x844): all beat-edit modes (jitter taps & drag-to-paint) and all long-press effects work reliably', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    try {
      await page.goto(baseURL || 'http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
      await page.waitForSelector('.track .beat-square');
      const skipTour = page.locator('#su-coachmark button:has-text("Skip")');
      if (await skipTour.isVisible().catch(() => false)) await skipTour.click();

      const cdp = await context.newCDPSession(page);

      const centerOf = async (locator) => {
        await locator.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
        await page.waitForTimeout(80);
        const box = await locator.boundingBox();
        return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
      };

      const touchTap = async (x, y, jx = 0, jy = 0) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1, radiusX: 12, radiusY: 12 }] });
        if (jx || jy) {
          await page.waitForTimeout(20);
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + jx, y: y + jy, id: 1, radiusX: 12, radiusY: 12 }] });
        }
        await page.waitForTimeout(30);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(100);
      };

      const touchHold = async (x, y, ms = 480, jx = 6, jy = 5) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1, radiusX: 12, radiusY: 12 }] });
        await page.waitForTimeout(110);
        if (jx || jy) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + jx, y: y + jy, id: 1, radiusX: 12, radiusY: 12 }] });
        }
        await page.waitForTimeout(ms - 110);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(140);
      };

      // 1. Rest mode: clean tap, 13px jitter tap, and normal-speed finger drag-to-paint across beats 2->3
      await page.locator('#sticky-edit-filter-bar .rest-button').scrollIntoViewIfNeeded();
      await page.locator('#sticky-edit-filter-bar .rest-button').tap();
      const b0 = await centerOf(page.locator('.beat-square').nth(0));
      const b1 = await centerOf(page.locator('.beat-square').nth(1));
      const b2 = await centerOf(page.locator('.beat-square').nth(2));
      const b3 = await centerOf(page.locator('.beat-square').nth(3));
      await touchTap(b0.x, b0.y, 0, 0);
      await touchTap(b1.x, b1.y, 12, 5);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b2.x, y: b2.y, id: 1 }] });
      for (let i = 1; i <= 8; i++) {
        await page.waitForTimeout(28);
        const x = Math.round(b2.x + (b3.x - b2.x) * (i / 8));
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: b2.y, id: 1 }] });
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(100);
      const restedAll = await page.locator('.beat-square').evaluateAll((els) => els.map((e) => e.classList.contains('rested')));
      expect(restedAll).toEqual([true, true, true, true]);

      // 2. Accent mode: tap with 12px jitter applies accent
      await page.locator('#sticky-edit-filter-bar .accent-button').scrollIntoViewIfNeeded();
      await page.locator('#sticky-edit-filter-bar .accent-button').tap();
      const a1 = await centerOf(page.locator('.beat-square').nth(1));
      await touchTap(a1.x, a1.y, 11, 4);
      await expect(page.locator('.beat-square').nth(1)).toHaveClass(/accent-note/);

      // 3. Slice mode: tap cycles slice AND long-press opens #ux-slice-picker
      await page.locator('#sticky-edit-filter-bar .slice-btn').scrollIntoViewIfNeeded();
      await page.locator('#sticky-edit-filter-bar .slice-btn').tap();
      const s2 = await centerOf(page.locator('.beat-square').nth(2));
      await touchTap(s2.x, s2.y, 10, 4);
      await expect(page.locator('.beat-square').nth(2)).toHaveAttribute('data-slice-count', '2');
      const s0 = await centerOf(page.locator('.beat-square').nth(0));
      await touchHold(s0.x, s0.y, 480, 6, 4);
      await expect(page.locator('#ux-slice-picker')).toBeVisible();
      await page.locator('#ux-slice-picker .ux-slice-opt[data-slice-val="4"]').tap();
      await expect(page.locator('.beat-square').nth(0)).toHaveAttribute('data-slice-count', '4');

      // 4. Beat Edit mode: tap with jitter opens Sound Settings Modal for that beat
      await page.locator('#sticky-edit-filter-bar .beat-edit-btn').scrollIntoViewIfNeeded();
      await page.locator('#sticky-edit-filter-bar .beat-edit-btn').tap();
      const e3 = await centerOf(page.locator('.beat-square').nth(3));
      await touchTap(e3.x, e3.y, 11, 4);
      await expect(page.locator('#sound-settings-modal')).toBeVisible();
      await page.keyboard.press('Escape');
      await page.evaluate(() => { const m = document.getElementById('sound-settings-modal'); if (m) m.style.display = 'none'; });
      await page.locator('#sticky-edit-filter-bar .beat-edit-btn').scrollIntoViewIfNeeded();
      await page.locator('#sticky-edit-filter-bar .beat-edit-btn').tap();

      // 5. Measure bar long-press with 14px thumb wobble opens subdivision menu and stays open after release + pointercancel
      const barP = await centerOf(page.locator('.beat-square').nth(0));
      await touchHold(barP.x, barP.y, 480, 12, 7);
      await expect(page.locator('.subdivision-options-container.visible')).toHaveCount(2);
      await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1, pointerType: 'touch' })));
      await expect(page.locator('.subdivision-options-container.visible')).toHaveCount(2);
      await page.locator('.subdivision-option[data-value="2"]').tap();
      await expect(page.locator('.bar-visual .beat-square')).toHaveCount(8);

      // 6. Main Sound label long-press with 6px wobble opens Quick FX popover WITHOUT opening full Sound Settings modal
      const mainP = await centerOf(page.locator('.main-sound-label').first());
      await touchHold(mainP.x, mainP.y, 500, 6, 4);
      await expect(page.locator('#su-mini-fx-popover')).toBeVisible();
      await expect(page.locator('#sound-settings-modal')).toBeHidden();
      await page.locator('#su-mini-fx-popover .su-pop-close').tap();

      // 7. Slider label long-press resets Pitch slider to 0
      await page.evaluate(() => {
        const sl = document.querySelector('.track-pitch-slider');
        if (sl) { sl.value = '6'; sl.dispatchEvent(new Event('input', { bubbles: true })); }
      });
      const pitchP = await centerOf(page.locator('.track-slider-label').first());
      await touchHold(pitchP.x, pitchP.y, 500, 8, 5);
      await expect(page.locator('.track-pitch-slider').first()).toHaveValue('0');

      // 8. Track Reset button long-press opens Track Action modal
      const resetP = await centerOf(page.locator('.track-reset-btn').first());
      await touchHold(resetP.x, resetP.y, 460, 6, 4);
      await expect(page.locator('#track-action-modal')).toBeVisible();
      await page.keyboard.press('Escape');

      // 9. Visualizer mode button long-press opens Visualizer mode menu
      const vizP = await centerOf(page.locator('#visualizer-mode-btn'));
      await touchHold(vizP.x, vizP.y, 560, 6, 4);
      await expect(page.locator('#visualizer-mode-menu')).toBeVisible();

      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('3D Scene depth slider at bottom of theme drawer transforms any theme into a Three.js 3D stage and cleanly turns off at 0%', async ({ page }) => {
    test.setTimeout(75000);
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForSelector('.track .beat-square');

    // Open theme drawer and verify 3D slider sits at the very bottom
    await page.locator('#theme-menu-toggle').click();
    await expect(page.locator('#theme-menu')).toBeVisible();
    const controls = page.locator('#theme-menu .theme-3d-controls');
    await expect(controls).toBeVisible();
    const isLastChild = await page.evaluate(() => {
      const menu = document.getElementById('theme-menu');
      return menu?.lastElementChild?.classList.contains('theme-3d-controls');
    });
    expect(isLastChild).toBe(true);

    // Default is 0% (Off) with zero WebGL canvas overhead
    await expect(page.locator('.theme-3d-readout')).toHaveText('Off');
    await expect(page.locator('body')).not.toHaveClass(/theme-3d-active/);
    await expect(page.locator('#theme-3d-stage-canvas')).toHaveCount(0);

    // Tap Studio (70%) preset -> activates Three.js 3D stage + CSS depth + persists pref
    await page.locator('.theme-3d-preset-btn[data-depth-preset="70"]').click();
    await expect(page.locator('.theme-3d-readout')).toHaveText('70%');
    await expect(page.locator('body')).toHaveClass(/theme-3d-active/);
    await expect(page.locator('body')).toHaveAttribute('data-theme3d-depth', '70');
    expect(await page.evaluate(() => localStorage.getItem('metronominal3DDepth'))).toBe('70');

    // Switch through distinct themes with unique lighting, equalizer modes & flair rigs while 3D is active
    for (const [theme, expectedViz] of [['synthwave', 'Radial Pulse'], ['evangelion01', 'Reactor Core'], ['spiderMan', 'Orbit Bands'], ['nierAutomata', 'Mirror Spectrum'], ['iceCream', 'Spiral Bloom'], ['default', 'Waveform Scope']]) {
      await page.locator(`#theme-menu button[data-theme="${theme}"]`).click();
      await expect(page.locator('body')).toHaveAttribute('data-plate', theme);
      await expect(page.locator('body')).toHaveClass(/theme-3d-active/);
      await expect(page.locator('#visualizer-mode-btn')).toContainText(expectedViz);
    }

    // Scrub slider to 100% (Full 3D) -> NO boxed dock window & NO lagging fixed beat overlay canvas!
    await page.locator('#theme-3d-depth-slider').fill('100');
    await page.locator('#theme-3d-depth-slider').dispatchEvent('input');
    await expect(page.locator('.theme-3d-readout')).toHaveText('100%');
    await expect(page.locator('#theme-3d-stage-dock')).toHaveCount(0);
    await expect(page.locator('#theme-3d-beat-canvas')).toHaveCount(0);

    // Close theme drawer, add a bar + track, and verify EVERY bar & track has native preserve-3d 5-face beat cuboids!
    await page.locator('#theme-menu-toggle').click();
    await expect(page.locator('#theme-menu')).toBeHidden();
    await page.locator('.track .increase-bar-length').first().click();
    await page.waitForTimeout(350);
    await page.locator('#sticky-add-track-btn').click();
    await page.waitForTimeout(250);

    // Move cursor to induce 3D deck tilt + scroll down
    await page.mouse.move(1120, 140);
    await page.evaluate(() => window.scrollBy(0, 120));
    await page.waitForTimeout(160);

    const depthCheck = await page.evaluate(() => {
      const track = document.querySelector('#all-tracks-wrapper .track');
      const bar = document.querySelector('.bar-visual');
      const barCanvases = [...document.querySelectorAll('#all-tracks-wrapper .bar-visual > .d3-bar-gl-canvas')];
      const worldC = document.getElementById('theme-3d-stage-canvas');
      const starC = document.getElementById('abgStarfieldGL');
      const ambC = document.getElementById('abgAmbientCanvas');
      const oscC = document.getElementById('background-oscilloscope');
      const stats = window.__metro3DStage?.getStats?.() || null;
      return {
        trackPreserve3D: track ? getComputedStyle(track).transformStyle : null,
        barTransform: bar ? getComputedStyle(bar).transform : null,
        barCanvasCount: barCanvases.length,
        barCanvasPtr: barCanvases[0] ? getComputedStyle(barCanvases[0]).pointerEvents : null,
        barCanvasSized: barCanvases.every((c) => c.width > 0 && c.height > 0),
        worldZ: worldC ? Number(getComputedStyle(worldC).zIndex) : null,
        starZ: starC ? Number(getComputedStyle(starC).zIndex) : null,
        ambZ: ambC ? Number(getComputedStyle(ambC).zIndex) : null,
        oscZ: oscC ? Number(getComputedStyle(oscC).zIndex) : null,
        stats,
      };
    });
    expect(depthCheck.trackPreserve3D).toBe('preserve-3d');
    expect(depthCheck.barTransform).not.toBe('none');
    if (depthCheck.worldZ !== null) {
      expect(depthCheck.worldZ).toBe(1);
      if (depthCheck.starZ !== null) expect(depthCheck.starZ).toBeGreaterThan(depthCheck.worldZ);
      if (depthCheck.ambZ !== null) expect(depthCheck.ambZ).toBeGreaterThan(depthCheck.worldZ);
      if (depthCheck.oscZ !== null) expect(depthCheck.oscZ).toBeGreaterThan(depthCheck.ambZ || depthCheck.worldZ);
    }
    if (depthCheck.barCanvasCount > 0) {
      expect(depthCheck.barCanvasCount).toBe(3);
      expect(depthCheck.barCanvasPtr).toBe('none');
      expect(depthCheck.barCanvasSized).toBe(true);
      expect(depthCheck.stats?.engine).toBe('webgl2-specialized-zerocopy');
      expect(depthCheck.stats?.specializedShaders).toBe(true);
      expect(depthCheck.stats?.zeroLagChildCanvas).toBe(true);
      expect(depthCheck.stats?.tracks).toBe(2);
      expect(depthCheck.stats?.bars).toBe(3);
      expect(depthCheck.stats?.beats).toBeGreaterThanOrEqual(12);
    }

    // Re-open theme menu and verify Lock Tilt + Off teardown
    await page.locator('#theme-menu-toggle').click();
    await expect(page.locator('#theme-menu')).toBeVisible();
    await page.locator('#theme-3d-lock-btn').click();
    await expect(page.locator('#theme-3d-lock-btn')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('body')).toHaveClass(/theme-3d-tilt-locked/);
    await page.locator('#theme-3d-lock-btn').click();
    await expect(page.locator('#theme-3d-lock-btn')).toHaveAttribute('aria-pressed', 'false');

    // Turn back to Off (0%) -> removes per-bar 3D canvases cleanly and disables 3D mode
    await page.locator('.theme-3d-preset-btn[data-depth-preset="0"]').click();
    await expect(page.locator('.theme-3d-readout')).toHaveText('Off');
    await expect(page.locator('body')).not.toHaveClass(/theme-3d-active/);
    await expect(page.locator('#all-tracks-wrapper .d3-bar-gl-canvas')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('metronominal3DDepth'))).toBe('0');

    expect(pageErrors).toEqual([]);
  });

  test('all WebGL1 (interactionFx) and WebGL2 (theme3DStage) shaders compile and link with zero GLSL errors', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const [fxSrc, stageSrc] = await Promise.all([
      page.request.get('/js/interactionFx.js').then((r) => r.text()),
      page.request.get('/js/theme3DStage.js').then((r) => r.text()),
    ]);

    const report = await page.evaluate(({ fxCode, stageCode }) => {
      const checkPrograms = (ctxType, pairs) => {
        const c = document.createElement('canvas');
        const gl = c.getContext(ctxType);
        if (!gl) return { supported: false, results: [] };
        const results = pairs.map(({ name, vs, fs }) => {
          const compile = (type, src) => {
            const sh = gl.createShader(type);
            gl.shaderSource(sh, src);
            gl.compileShader(sh);
            const ok = gl.getShaderParameter(sh, gl.COMPILE_STATUS);
            const log = gl.getShaderInfoLog(sh) || '';
            return { sh, ok, log };
          };
          const v = compile(gl.VERTEX_SHADER, vs);
          const f = compile(gl.FRAGMENT_SHADER, fs);
          let linkOk = false;
          let linkLog = '';
          if (v.ok && f.ok) {
            const prog = gl.createProgram();
            gl.attachShader(prog, v.sh);
            gl.attachShader(prog, f.sh);
            gl.linkProgram(prog);
            linkOk = gl.getProgramParameter(prog, gl.LINK_STATUS);
            linkLog = gl.getProgramInfoLog(prog) || '';
            gl.deleteProgram(prog);
          }
          gl.deleteShader(v.sh);
          gl.deleteShader(f.sh);
          return { name, vsOk: v.ok, vsLog: v.log, fsOk: f.ok, fsLog: f.log, linkOk, linkLog };
        });
        return { supported: true, results };
      };

      const fxPairs = [];
      const fxRe = /const (starProg|quadProg|simProg|blitProg) = makeProg\(\s*`([\s\S]*?)`,\s*`([\s\S]*?)`\s*\)/g;
      let m;
      while ((m = fxRe.exec(fxCode))) fxPairs.push({ name: m[1], vs: m[2], fs: m[3] });

      const grabConst = (code, id) => {
        const match = code.match(new RegExp(`const ${id} = \`([\\s\\S]*?)\`;`));
        return match ? match[1] : '';
      };
      const worldVs = grabConst(stageCode, 'WORLD_VS');
      const worldFs = grabConst(stageCode, 'WORLD_FS');
      const beatVs = grabConst(stageCode, 'BEAT_VS');
      const beatFs = grabConst(stageCode, 'BEAT_FS');
      const specialize = (src, tid) => src.replace('#version 300 es', `#version 300 es\n#define THEME_ID ${tid}`);
      const stagePairs = [
        { name: 'FLAIR', vs: grabConst(stageCode, 'FLAIR_VS'), fs: grabConst(stageCode, 'FLAIR_FS') },
      ];
      for (let tid = 0; tid < 18; tid++) {
        stagePairs.push({ name: `WORLD_${tid}`, vs: worldVs, fs: specialize(worldFs, tid) });
        stagePairs.push({ name: `BEAT_${tid}`, vs: beatVs, fs: specialize(beatFs, tid) });
      }

      return {
        webgl1: checkPrograms('webgl', fxPairs),
        webgl2: checkPrograms('webgl2', stagePairs),
      };
    }, { fxCode: fxSrc, stageCode: stageSrc });

    expect(report.webgl1.supported).toBe(true);
    expect(report.webgl1.results).toHaveLength(4);
    for (const r of report.webgl1.results) {
      expect(r.vsOk, `WebGL1 ${r.name} VS: ${r.vsLog}`).toBe(true);
      expect(r.fsOk, `WebGL1 ${r.name} FS: ${r.fsLog}`).toBe(true);
      expect(r.linkOk, `WebGL1 ${r.name} link: ${r.linkLog}`).toBe(true);
    }
    if (report.webgl2.supported) {
      expect(report.webgl2.results).toHaveLength(37);
      for (const r of report.webgl2.results) {
        expect(r.vsOk, `WebGL2 ${r.name} VS: ${r.vsLog}`).toBe(true);
        expect(r.fsOk, `WebGL2 ${r.name} FS: ${r.fsLog}`).toBe(true);
        expect(r.linkOk, `WebGL2 ${r.name} link: ${r.linkLog}`).toBe(true);
      }
    }
  });

  test('all beat edit functions and all long-press functions work in 3D mode (desktop & mobile)', async ({ page, browser }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.locator('.beat-square').first()).toBeVisible();

    // Enable 100% 3D mode
    await page.locator('#theme-menu-toggle').click();
    await page.evaluate(() => {
      const s = document.getElementById('theme-3d-depth-slider');
      if (s) {
        s.value = '100';
        s.dispatchEvent(new Event('input', { bubbles: true }));
        s.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await page.keyboard.press('Escape');
    await expect(page.locator('body')).toHaveClass(/theme-3d-active/);

    const tapBeat = async (idx) => {
      const box = await page.locator(`.bar-visual .beat-square[data-beat-index="${idx}"]`).first().boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(65);
      await page.mouse.up();
      await page.waitForTimeout(100);
    };

    // 1. Rest tap + drag-to-paint
    await page.locator('#sticky-edit-filter-bar .rest-button').click();
    await tapBeat(1);
    await expect(page.locator('.bar-visual .beat-square[data-beat-index="1"]').first()).toHaveClass(/rested/);
    const rb2 = await page.locator('.bar-visual .beat-square[data-beat-index="2"]').first().boundingBox();
    const rb3 = await page.locator('.bar-visual .beat-square[data-beat-index="3"]').first().boundingBox();
    await page.mouse.move(rb2.x + rb2.width / 2, rb2.y + rb2.height / 2);
    await page.mouse.down();
    await page.mouse.move(rb3.x + rb3.width / 2, rb3.y + rb3.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('.bar-visual .beat-square[data-beat-index="2"]').first()).toHaveClass(/rested/);
    await expect(page.locator('.bar-visual .beat-square[data-beat-index="3"]').first()).toHaveClass(/rested/);
    await page.locator('.track .track-reset-btn').first().click();

    // 2. Accent tap cycle (Normal -> Accent -> Ghost -> Normal) + drag-to-paint
    await page.locator('#sticky-edit-filter-bar .accent-button').click();
    await tapBeat(1);
    await expect(page.locator('.bar-visual .beat-square[data-beat-index="1"]').first()).toHaveClass(/accent-note/);
    await tapBeat(1);
    await expect(page.locator('.bar-visual .beat-square[data-beat-index="1"]').first()).toHaveClass(/ghost-note/);
    await tapBeat(1);
    await expect(page.locator('.bar-visual .beat-square[data-beat-index="1"]').first()).not.toHaveClass(/accent-note|ghost-note/);
    const ab2 = await page.locator('.bar-visual .beat-square[data-beat-index="2"]').first().boundingBox();
    const ab3 = await page.locator('.bar-visual .beat-square[data-beat-index="3"]').first().boundingBox();
    await page.mouse.move(ab2.x + ab2.width / 2, ab2.y + ab2.height / 2);
    await page.mouse.down();
    await page.mouse.move(ab3.x + ab3.width / 2, ab3.y + ab3.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('.bar-visual .beat-square[data-beat-index="2"]').first()).toHaveClass(/accent-note/);
    await expect(page.locator('.bar-visual .beat-square[data-beat-index="3"]').first()).toHaveClass(/accent-note/);

    // 3. Slice tap cycle + long-press quick-picker
    await page.locator('#sticky-edit-filter-bar .slice-btn').click();
    await tapBeat(0);
    await expect(page.locator('.bar-visual .beat-square[data-beat-index="0"]').first()).toHaveAttribute('data-slice-count', '2');
    await tapBeat(0);
    await expect(page.locator('.bar-visual .beat-square[data-beat-index="0"]').first()).toHaveAttribute('data-slice-count', '3');
    const sb1 = await page.locator('.bar-visual .beat-square[data-beat-index="1"]').first().boundingBox();
    await page.mouse.move(sb1.x + sb1.width / 2, sb1.y + sb1.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(470);
    await page.mouse.up();
    await expect(page.locator('#ux-slice-picker')).toBeVisible();
    await page.locator('#ux-slice-picker .ux-slice-opt[data-slice-val="8"]').click();
    await expect(page.locator('.bar-visual .beat-square[data-beat-index="1"]').first()).toHaveAttribute('data-slice-count', '8');

    // 4. Beat Sound Edit tap -> opens sound settings modal
    await page.locator('#sticky-edit-filter-bar .beat-edit-btn').click();
    await tapBeat(2);
    await expect(page.locator('#sound-settings-modal')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('#sticky-edit-filter-bar .beat-edit-btn').click();

    // 5. Measure Bar long-press -> stays open on release & applies subdivision
    const mb2 = await page.locator('.bar-visual .beat-square[data-beat-index="2"]').first().boundingBox();
    await page.mouse.move(mb2.x + mb2.width / 2, mb2.y + mb2.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(470);
    await page.mouse.up();
    await expect(page.locator('.subdivision-options-container.visible').first()).toBeVisible();
    await page.locator('.subdivision-option[data-value="2"]').first().click();
    await expect(page.locator('.bar-beat-indicator').first()).toHaveText('4┃2');

    // 6. ✎ Main long-press opens Mini FX popover without opening Sound Settings modal; short click opens Sound Settings modal
    const mainBox = await page.locator('.track .main-sound-label').first().boundingBox();
    await page.mouse.move(mainBox.x + mainBox.width / 2, mainBox.y + mainBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(490);
    await page.mouse.up();
    await expect(page.locator('#su-mini-fx-popover')).toBeVisible();
    await expect(page.locator('#sound-settings-modal')).not.toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('.track .main-sound-label').first().click();
    await expect(page.locator('#sound-settings-modal')).toBeVisible();
    await page.keyboard.press('Escape');

    // 7. Slider label long-press resets slider; Visualizer long-press opens mode menu with 0px scroll; Reset long-press opens modal
    await page.evaluate(() => {
      const s = document.querySelector('.track .track-pitch-slider');
      if (s) { s.value = '8'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    const pitchBox = await page.locator('.track .track-slider-label').first().boundingBox();
    await page.mouse.move(pitchBox.x + pitchBox.width / 2, pitchBox.y + pitchBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(520);
    await page.mouse.up();
    await expect(page.locator('.track .track-pitch-slider').first()).toHaveValue('0');

    const y0 = await page.evaluate(() => window.scrollY);
    const visBox = await page.locator('#visualizer-mode-btn').boundingBox();
    await page.mouse.move(visBox.x + visBox.width / 2, visBox.y + visBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(540);
    await page.mouse.up();
    await expect(page.locator('#visualizer-mode-menu')).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(y0);
    await page.keyboard.press('Escape');

    const rstBox = await page.locator('.track .track-reset-btn').first().boundingBox();
    await page.mouse.move(rstBox.x + rstBox.width / 2, rstBox.y + rstBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(560);
    await page.mouse.up();
    await expect(page.locator('#track-action-modal')).toBeVisible();
    await page.keyboard.press('Escape');

    // 8. Mobile 3D touch verification (real CDP touch hold on Measure Bar & ✎ Main)
    const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const mPage = await mCtx.newPage();
    const cdp = await mCtx.newCDPSession(mPage);
    await mPage.goto('/', { waitUntil: 'networkidle' });
    await mPage.locator('#theme-menu-toggle').click();
    await mPage.evaluate(() => {
      const s = document.getElementById('theme-3d-depth-slider');
      if (s) { s.value = '100'; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); }
      document.getElementById('theme-menu-toggle')?.click();
    });
    await mPage.evaluate(() => document.querySelector('.bar-visual')?.scrollIntoView({ block: 'center' }));
    await mPage.waitForTimeout(250);

    const touchHold = async (x, y, holdMs = 500) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 12, radiusY: 12, id: 1 }] });
      await mPage.waitForTimeout(Math.floor(holdMs / 2));
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 4, y: y + 3, radiusX: 15, radiusY: 15, id: 1 }] });
      await mPage.waitForTimeout(Math.ceil(holdMs / 2));
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await mPage.waitForTimeout(180);
    };

    const mb3 = await mPage.locator('.bar-visual .beat-square[data-beat-index="3"]').first().boundingBox();
    await touchHold(mb3.x + mb3.width / 2, mb3.y + mb3.height / 2, 500);
    await expect(mPage.locator('.subdivision-options-container.visible').first()).toBeVisible();
    await mPage.locator('.subdivision-option[data-value="2"]').first().tap();
    await expect(mPage.locator('.bar-beat-indicator').first()).toHaveText('4┃2');

    await mPage.evaluate(() => document.querySelector('.track .main-sound-label')?.scrollIntoView({ block: 'center' }));
    await mPage.waitForTimeout(200);
    const mMain = await mPage.locator('.track .main-sound-label').first().boundingBox();
    await touchHold(mMain.x + mMain.width / 2, mMain.y + mMain.height / 2, 500);
    await expect(mPage.locator('#su-mini-fx-popover')).toBeVisible();
    await expect(mPage.locator('#sound-settings-modal')).not.toBeVisible();
    await mCtx.close();

    // 9. Stale mobile ?room= reload (disconnected/failed non-host state) must NOT lock out beat edits or measure long-press,
    //    while a genuine connected non-host guest remains read-only.
    const staleCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const stalePage = await staleCtx.newPage();
    await stalePage.goto('/?room=stale-mobile-reload-test', { waitUntil: 'domcontentloaded' });
    await expect(stalePage.locator('.bar-visual .beat-square').first()).toBeVisible();
    for (const st of ['connecting', 'failed', 'disconnected']) {
      await stalePage.evaluate((state) => {
        document.dispatchEvent(new CustomEvent('syncrolechange', { detail: { state, isHost: false, roomId: 'stale-mobile-reload-test' } }));
      }, st);
      await expect(stalePage.locator('#all-tracks-wrapper')).toHaveClass(/beat-precision-enabled/);
    }
    await stalePage.locator('#sticky-edit-filter-bar .rest-button').tap();
    await stalePage.locator('.bar-visual .beat-square').first().tap();
    await expect(stalePage.locator('.bar-visual .beat-square').first()).toHaveClass(/rested/);
    await stalePage.locator('#sticky-edit-filter-bar .accent-button').tap();
    await stalePage.locator('.bar-visual .beat-square').nth(1).tap();
    await expect(stalePage.locator('.bar-visual .beat-square').nth(1)).toHaveClass(/accent-note/);
    await stalePage.locator('#sticky-edit-filter-bar .slice-btn').tap();
    await stalePage.locator('.bar-visual .beat-square').nth(2).tap();
    await expect(stalePage.locator('.bar-visual .beat-square').nth(2)).toHaveAttribute('data-slice-count', '2');
    // Connected non-host guest must still be read-only
    await stalePage.evaluate(() => {
      document.dispatchEvent(new CustomEvent('syncrolechange', { detail: { state: 'connected', isHost: false, roomId: 'live-host-room' } }));
    });
    await expect(stalePage.locator('#all-tracks-wrapper')).not.toHaveClass(/beat-precision-enabled/);
    await staleCtx.close();

    expect(pageErrors).toEqual([]);
  });
});
