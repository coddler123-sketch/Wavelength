const { test, expect } = require('@playwright/test');
const { _electron: electron } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

let app, win, userDataDir;

test.beforeAll(async () => {
  userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavelength-e2e-'));
  app = await electron.launch({
    args: [ROOT, `--user-data-dir=${userDataDir}`],
    env: { ...process.env, NODE_ENV: 'test' },
  });
  win = await app.firstWindow();

  // Force the hidden BrowserWindow to show so Playwright can interact with it
  await app.evaluate(({ BrowserWindow }) => {
    const [w] = BrowserWindow.getAllWindows();
    if (w) w.show();
  });

  await win.waitForLoadState('domcontentloaded');
  await win.waitForSelector('.station-item', { state: 'attached', timeout: 45_000 });

  // Dismiss first-run onboarding modal so it doesn't intercept clicks
  await win.evaluate(() => {
    localStorage.setItem('wl.onboardingDone', '1');
    localStorage.setItem('wl.shortcutsHintSeen', '1');
    const m = document.getElementById('onboarding-modal');
    if (m) m.classList.add('hidden');
  });
});

test.afterAll(async () => {
  try {
    await app.evaluate(() => process.exit(0));
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 500));
  fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('Fenster öffnet und Visualizer ist im DOM', async () => {
  expect(await win.locator('#visualizer').count()).toBe(1);
});

test('Senderliste enthält mindestens einen Eintrag', async () => {
  expect(await win.locator('.station-item').count()).toBeGreaterThan(0);
});

test('Play/Stop-Button ändert aria-label beim Klick', async () => {
  const btn = win.locator('#btn-playstop');
  const before = await btn.getAttribute('aria-label');
  await btn.click({ force: true });
  await win.waitForTimeout(600);
  const after = await btn.getAttribute('aria-label');
  expect(after).not.toBe(before);
  // Reset: stop playback
  await btn.click({ force: true });
  await win.waitForTimeout(300);
});

test('Station auswählen aktualisiert den Sendernamen', async () => {
  const stationName = await win.evaluate(
    () => document.querySelector('.station-item .station-item-name')?.textContent?.trim() ?? ''
  );
  await win.evaluate(() => document.querySelector('.station-item')?.click());
  await win.waitForTimeout(400);
  const activeLabel = await win.evaluate(
    () => document.querySelector('#active-station-name')?.textContent?.trim() ?? ''
  );
  expect(activeLabel).toBe(stationName);
});

test('Suchfeld filtert die Senderliste', async () => {
  const totalBefore = await win.locator('.station-item').count();
  await win.evaluate(() => {
    const el = document.querySelector('#station-search');
    el.value = 'xxxxnotexist';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await win.waitForTimeout(400);
  const totalAfter = await win.locator('.station-item').count();
  expect(totalAfter).toBeLessThan(totalBefore);
  // Reset search
  await win.evaluate(() => {
    const el = document.querySelector('#station-search');
    el.value = '';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await win.waitForTimeout(200);
});

test('Mute-Button toggelt aria-pressed', async () => {
  const before = await win.evaluate(() => document.querySelector('#btn-mute')?.getAttribute('aria-pressed'));
  await win.evaluate(() => document.querySelector('#btn-mute')?.click());
  await win.waitForTimeout(200);
  const after = await win.evaluate(() => document.querySelector('#btn-mute')?.getAttribute('aria-pressed'));
  expect(after).not.toBe(before);
  // Reset
  await win.evaluate(() => document.querySelector('#btn-mute')?.click());
  await win.waitForTimeout(100);
});

test('Favoriten-Stern markiert eine Station', async () => {
  const { id, wasFav } = await win.evaluate(() => {
    const item = document.querySelector('.station-item');
    const btn = item?.querySelector('.fav-star-btn');
    return { id: item?.dataset.id ?? '', wasFav: btn?.classList.contains('is-fav') ?? false };
  });
  await win.evaluate(() => document.querySelector('.station-item .fav-star-btn')?.click());
  await win.waitForTimeout(400);
  const isFav = await win.evaluate((stationId) => {
    const btn = document.querySelector(`.station-item[data-id="${stationId}"] .fav-star-btn`);
    return btn?.classList.contains('is-fav') ?? false;
  }, id);
  expect(isFav).toBe(!wasFav);
  // Reset
  await win.evaluate((stationId) => {
    document.querySelector(`.station-item[data-id="${stationId}"] .fav-star-btn`)?.click();
  }, id);
  await win.waitForTimeout(200);
});

test('Sleep-Timer-Button zeigt Badge nach Klick', async () => {
  await win.evaluate(() => document.querySelector('#btn-sleep')?.click());
  await win.waitForTimeout(300);
  const badgeText = await win.evaluate(
    () => document.querySelector('#sleep-badge')?.textContent?.trim() ?? ''
  );
  expect(badgeText.length).toBeGreaterThan(0);
  // Zyklus bis Badge leer (max 4 weitere Klicks)
  for (let i = 0; i < 4; i++) {
    await win.evaluate(() => document.querySelector('#btn-sleep')?.click());
    await win.waitForTimeout(150);
    const t = await win.evaluate(() => document.querySelector('#sleep-badge')?.textContent?.trim() ?? '');
    if (!t) break;
  }
});

// Fängt Regressionen wie "outline: none" auf einzelnen Buttons und verschobene Tab-Reihenfolgen.
test('Tastatur: Tab folgt der sichtbaren Reihenfolge und jeder Halt hat einen Fokusring', async () => {
  const walk = async (steps) => {
    // Startpunkt an den Seitenanfang setzen, blur() allein merkt sich die letzte Stelle
    await win.evaluate(() => {
      document.body.tabIndex = -1;
      document.body.focus();
      document.body.removeAttribute('tabindex');
    });
    const stops = [];
    for (let i = 0; i < steps; i++) {
      await win.keyboard.press('Tab');
      stops.push(
        await win.evaluate(() => {
          const el = document.activeElement;
          const s = getComputedStyle(el);
          return {
            id: el.id || el.className,
            ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2,
          };
        })
      );
    }
    return stops;
  };

  const player = await walk(12);
  expect(player.map((s) => s.id)).toEqual([
    'player-fav-btn',
    'btn-settings',
    'btn-view-toggle',
    'btn-hide',
    'track-info-container',
    'btn-pin',
    'btn-toggle-mini',
    'btn-playstop',
    'btn-sleep',
    'btn-eq',
    'btn-mute',
    'vol-slider',
  ]);
  expect(player.filter((s) => !s.ring)).toEqual([]);

  await win.locator('#btn-view-toggle').click();
  // Die Liste setzt den Fokus verzögert ins Suchfeld, vorher würde er den Durchlauf stören
  await expect(win.locator('#station-search')).toBeFocused();
  const list = await walk(14);
  await win.locator('#btn-view-toggle').click();
  expect(list.filter((s) => !s.ring)).toEqual([]);
  expect(list.map((s) => s.id)).toContain('station-select');
});

test('Tastatur: Leertaste löst den fokussierten Button aus statt Play', async () => {
  const play = win.locator('#btn-playstop');
  const before = await play.getAttribute('aria-pressed');
  await win.locator('#btn-hide').focus();
  await win.keyboard.press('Shift+Tab');
  await win.keyboard.press('Space');
  await expect(win.locator('body')).toHaveClass(/view-list-active/);
  expect(await play.getAttribute('aria-pressed')).toBe(before);
  await win.locator('#btn-view-toggle').click();
});

test('Klickflächen sind mindestens 24 × 24 px und nicht verschachtelt', async () => {
  const measure = () =>
    win.evaluate(() =>
      [...document.querySelectorAll('button, select, input:not([type=checkbox]):not([type=hidden])')]
        .filter((el) => el.offsetParent)
        .map((el) => ({ id: el.id || el.className, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width < 23.9 || r.height < 23.9)
        .map(({ id, r }) => `${id} ${Math.round(r.width)}×${Math.round(r.height)}`)
    );
  expect(await measure()).toEqual([]);
  await win.locator('#btn-view-toggle').click();
  expect(await measure()).toEqual([]);
  expect(await win.locator('button button, [role=button] button').count()).toBe(0);
  await win.locator('#btn-view-toggle').click();
  // Alle Dialoge und Popover einmal einblenden und messen
  const overlays = await win.evaluate(() => {
    const small = [];
    for (const box of document.querySelectorAll('.modal-overlay, .eq-popover')) {
      const wasHidden = box.classList.contains('hidden');
      box.classList.remove('hidden');
      for (const el of box.querySelectorAll('button, input:not([type=checkbox]):not([type=hidden])')) {
        // offset* statt Rect: die Einblend-Animation skaliert, das Layout nicht
        if (el.offsetParent && (el.offsetWidth < 24 || el.offsetHeight < 24))
          small.push(el.id || el.className);
      }
      box.classList.toggle('hidden', wasHidden);
    }
    return small;
  });
  expect(overlays).toEqual([]);
});

test('Esc im Verlauf schließt nur, Löschen fragt nach', async () => {
  const count = () => win.evaluate(() => JSON.parse(localStorage.getItem('wl.songHistory') || '[]').length);
  await win.evaluate(() =>
    localStorage.setItem(
      'wl.songHistory',
      JSON.stringify([{ title: 'A - B', station: 'X', bitrate: 0, timestamp: Date.now() }])
    )
  );
  const history = win.locator('#history-modal');
  const confirm = win.locator('#confirm-modal');
  await win.locator('#track-info-container').click();
  await win.keyboard.press('Escape');
  await expect(history).toBeHidden();
  expect(await count()).toBe(1);

  await win.locator('#track-info-container').click();
  await win.locator('#history-clear-btn').click();
  await expect(confirm).toBeVisible();
  await win.keyboard.press('Escape');
  await expect(confirm).toBeHidden();
  await expect(history).toBeVisible();
  expect(await count()).toBe(1);

  await win.locator('#history-clear-btn').click();
  await win.locator('#confirm-ok-btn').click();
  expect(await count()).toBe(0);
  await win.keyboard.press('Escape');
  await expect(history).toBeHidden();
});

test('Esc schließt den Equalizer und leert die Suche', async () => {
  await win.locator('#btn-eq').click();
  await win.keyboard.press('Escape');
  await expect(win.locator('#eq-popover')).toBeHidden();

  await win.locator('#btn-view-toggle').click();
  const all = await win.locator('.station-item').count();
  await win.locator('#station-search').fill('zzzz');
  await expect(win.locator('.station-empty-reset')).toBeVisible();
  await win.locator('#station-search').press('Escape');
  await expect(win.locator('#station-search')).toHaveValue('');
  await expect(win.locator('.station-item')).toHaveCount(all);

  await win.locator('#btn-filter').click();
  await win.locator('#genre-filter').selectOption({ index: 1 });
  await expect(win.locator('#filter-count')).toHaveText('1');
  await win.locator('#station-search').fill('zzzz');
  await win.locator('.station-empty-reset').click();
  await expect(win.locator('.station-item')).toHaveCount(all);
  await expect(win.locator('#filter-count')).toBeHidden();
  await win.locator('#btn-filter').click();
  await win.locator('#btn-view-toggle').click();
});

test('Editor zeigt alle Fehler am Feld, gelöschter aktiver Sender verschwindet aus dem Kopf', async () => {
  await win.locator('#btn-view-toggle').click();
  await win.locator('#btn-add-station').click();
  await win.locator('#station-editor-icon').fill('abc');
  await win.locator('#station-editor-save-btn').click();
  for (const field of ['name', 'url', 'icon']) {
    await expect(win.locator(`#station-editor-${field}-error`)).not.toBeEmpty();
  }
  await win.locator('#station-editor-name').fill('E2E Sender');
  await expect(win.locator('#station-editor-name-error')).toBeEmpty();
  await win.locator('#station-editor-url').fill('https://example.invalid/x');
  await win.locator('#station-editor-icon').fill('');
  await win.locator('#station-editor-save-btn').click();
  await expect(win.locator('#station-editor-modal')).toBeHidden();

  const item = win.locator('.station-item', { hasText: 'E2E Sender' });
  await item.locator('.station-select').click();
  await expect(win.locator('#active-station-name')).toContainText('E2E Sender');
  await win.locator('#btn-view-toggle').click(); // Auswahl wechselt zur Player-Ansicht
  await item.locator('.station-delete-btn').click();
  await win.locator('#confirm-ok-btn').click();
  await expect(item).toHaveCount(0);
  await expect(win.locator('#active-station-name')).not.toContainText('E2E Sender');
  await expect(win.locator('#btn-playstop')).toHaveAttribute('aria-pressed', 'false');
  await win.locator('#btn-view-toggle').click();
});

test('Große Senderlogos werden auf 128 px verkleinert', async () => {
  await win.waitForTimeout(500);
  const tooBig = await win.evaluate(() =>
    [...document.querySelectorAll('.station-item img')]
      .filter((i) => !i.src.startsWith('data:image/svg') && Math.max(i.naturalWidth, i.naturalHeight) > 128)
      .map((i) => `${i.naturalWidth}×${i.naturalHeight} ${i.src.slice(0, 40)}`)
  );
  expect(tooBig).toEqual([]);
});

test('Sleep-Timer meldet jede Stufe, Stumm zeigt weiter den Verbindungsstatus', async () => {
  const toast = win.locator('#viz-toast');
  await win.locator('#btn-sleep').click();
  await expect(toast).toContainText('15');
  await win.locator('#btn-sleep').click();
  await expect(toast).toContainText('30');
  for (let i = 0; i < 5 && (await win.locator('#sleep-badge.active').count()); i++) {
    await win.locator('#btn-sleep').click();
    await win.waitForTimeout(100);
  }
  await expect(win.locator('#sleep-badge')).toBeHidden();

  const status = await win.locator('#live-status').textContent();
  await win.locator('#btn-mute').click();
  await expect(win.locator('#vol-val')).toHaveText('Stumm');
  await expect(win.locator('#live-status')).toHaveText(status);
  await win.locator('#btn-mute').click();
  await expect(win.locator('#vol-val')).toHaveText(/%$/);
});

test('Track-History-Modal öffnet und schließt sich', async () => {
  const modal = win.locator('#history-modal');
  await win.locator('#track-info-container').click();
  await expect(modal).toBeVisible();
  await win.locator('#history-close-btn').click();
  await expect(modal).toBeHidden();
});

test('Stream-Abbruch löst Reconnect-Status aus und Stop bricht ihn ab', async () => {
  const btn = win.locator('#btn-playstop');

  // Ensure we start in playing state (aria-pressed="true" means playing)
  const isAlreadyPlaying = await btn.evaluate((el) => el.getAttribute('aria-pressed') === 'true');
  if (!isAlreadyPlaying) {
    await btn.click({ force: true });
    await expect(btn).toHaveAttribute('aria-pressed', 'true', { timeout: 3000 });
  }

  // Simulate a stream stall while playing — scheduleReconnect() should fire
  await win.evaluate(() => document.getElementById('audio').dispatchEvent(new Event('stalled')));
  await expect(win.locator('body')).toHaveClass(/reconnecting/, { timeout: 2000 });

  // Stop during backoff must cancel the timer and clear the reconnecting state
  await btn.click({ force: true });
  await win.waitForTimeout(300);
  await expect(win.locator('body')).not.toHaveClass(/reconnecting/);
});

test('Mini-Modus umschalten zeigt Mini-View', async () => {
  const body = win.locator('body');
  const miniView = win.locator('#mini-view');
  await win.locator('#btn-toggle-mini').click();
  await expect(body).toHaveClass(/mini-mode/);
  await expect(miniView).toBeVisible();
  await win.locator('#mini-expand').click();
  await expect(body).not.toHaveClass(/mini-mode/);
  await expect(miniView).toBeHidden();
});

// Regression für v1.7.6: Kaltstart im Mini-Modus mit aktivem WebGL-Modus →
// Expand darf keinen verzerrten Visualizer hinterlassen (Buffer muss der
// Layout-Box entsprechen). Braucht eine eigene App-Instanz mit eigenem
// userData-Verzeichnis, weil der Mini-Zustand über einen Neustart hinweg
// persistiert werden muss.
test('Mini-Kaltstart → Voll: WebGL-Canvas-Buffer entspricht Layout-Box', async () => {
  test.setTimeout(120_000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavelength-e2e-mini-'));

  const launchApp = async () => {
    const a = await electron.launch({
      args: [ROOT, `--user-data-dir=${dir}`],
      env: { ...process.env, NODE_ENV: 'test' },
    });
    const w = await a.firstWindow();
    await a.evaluate(({ BrowserWindow }) => {
      const [x] = BrowserWindow.getAllWindows();
      if (x) x.show();
    });
    await w.waitForLoadState('domcontentloaded');
    await w.waitForSelector('.station-item', { state: 'attached', timeout: 45_000 });
    await w.evaluate(() => {
      localStorage.setItem('wl.onboardingDone', '1');
      localStorage.setItem('wl.shortcutsHintSeen', '1');
      const m = document.getElementById('onboarding-modal');
      if (m) m.classList.add('hidden');
    });
    return { a, w };
  };

  const quit = async (a) => {
    try {
      await a.evaluate(() => process.exit(0));
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  };

  // Lauf 1: WebGL-Modus aktivieren, in den Mini-Modus wechseln, beenden
  {
    const { a, w } = await launchApp();
    await w.evaluate(() => localStorage.setItem('wl.visualizerMode', 'mandala3d'));
    await w.locator('#btn-toggle-mini').click();
    await w.waitForTimeout(500);
    await quit(a);
  }

  // Lauf 2: Kaltstart landet im Mini-Modus, dann expandieren und Größen prüfen
  {
    const { a, w } = await launchApp();
    await expect(w.locator('body')).toHaveClass(/mini-mode/);
    await w.locator('#mini-expand').click();
    await w.waitForSelector('#visualizer-webgl', { state: 'attached', timeout: 10_000 });
    await w.waitForTimeout(1000); // ResizeObserver-Debounce + erster WebGL-Frame

    const m = await w.evaluate(() => {
      const c = document.getElementById('visualizer-webgl');
      const r = c.getBoundingClientRect();
      return {
        buffer: { w: c.width, h: c.height },
        rect: { w: Math.round(r.width), h: Math.round(r.height) },
        dpr: window.devicePixelRatio,
      };
    });
    // Muss die Voll-Ansicht füllen, nicht die stale Mini-Größe (290×56) behalten
    expect(m.rect.w).toBeGreaterThan(300);
    expect(Math.abs(m.buffer.w - Math.round(m.rect.w * m.dpr))).toBeLessThanOrEqual(2);
    expect(Math.abs(m.buffer.h - Math.round(m.rect.h * m.dpr))).toBeLessThanOrEqual(2);
    await quit(a);
  }

  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test('Equalizer-Popover: Slider setzen, Reset, Persistenz', async () => {
  const btn = win.locator('#btn-eq');
  const popover = win.locator('#eq-popover');
  await expect(popover).toBeHidden();

  await btn.click();
  await expect(popover).toBeVisible();

  // Regression: the popover must fit entirely within the fixed 460×520 window
  // (the trigger button sits mid-window, not at the top, so a naive
  // open-downward-only positioning clips the bottom rows off-screen).
  const bounds = await win.evaluate(() => {
    const r = document.getElementById('eq-popover').getBoundingClientRect();
    return {
      top: r.top,
      bottom: r.bottom,
      left: r.left,
      right: r.right,
      winW: window.innerWidth,
      winH: window.innerHeight,
    };
  });
  expect(bounds.top).toBeGreaterThanOrEqual(0);
  expect(bounds.bottom).toBeLessThanOrEqual(bounds.winH);
  expect(bounds.left).toBeGreaterThanOrEqual(0);
  expect(bounds.right).toBeLessThanOrEqual(bounds.winW);
  await expect(win.locator('#eq-treble')).toBeInViewport();
  await expect(win.locator('#eq-reset')).toBeInViewport();

  await win.evaluate(() => {
    const el = document.getElementById('eq-bass');
    el.value = '6';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(win.locator('#eq-bass-val')).toHaveText('6 dB');

  const stored = await win.evaluate(() => localStorage.getItem('wl.eqBass'));
  expect(stored).toBe('6');

  await win.locator('#eq-reset').click();
  await expect(win.locator('#eq-bass-val')).toHaveText('0 dB');
  const storedAfterReset = await win.evaluate(() => localStorage.getItem('wl.eqBass'));
  expect(storedAfterReset).toBe('0');

  await btn.click();
  await expect(popover).toBeHidden();
});

test('Hörstatistik-Modal zeigt gehörten Sender nach Wiedergabe', async () => {
  // Play/stop briefly so at least one station accrues listen time.
  const playBtn = win.locator('#btn-playstop');
  const wasPlaying = (await playBtn.getAttribute('aria-pressed')) === 'true';
  if (!wasPlaying) {
    await playBtn.click({ force: true });
    await win.waitForTimeout(1200);
    await playBtn.click({ force: true });
    await win.waitForTimeout(200);
  }

  await win.locator('#btn-settings').click();
  await expect(win.locator('#settings-modal')).toBeVisible();

  await win.locator('#btn-show-stats').click();
  await expect(win.locator('#settings-modal')).toBeHidden();
  await expect(win.locator('#stats-modal')).toBeVisible();

  const overallText = await win.locator('#stats-overall').textContent();
  expect(overallText.length).toBeGreaterThan(0);

  // Verify the stats list has non-zero width — guards against invisible-content regressions.
  const listWidth = await win.evaluate(() => {
    const el = document.getElementById('stats-list');
    return el ? el.getBoundingClientRect().width : 0;
  });
  expect(listWidth).toBeGreaterThan(0);

  await win.locator('#stats-close-btn').click();
  await expect(win.locator('#stats-modal')).toBeHidden();
});

test('Kurzmeldung liegt über dem Visualizer', async () => {
  const onTop = await win.evaluate(() => {
    const toast = document.getElementById('viz-toast');
    toast.textContent = 'Test';
    toast.classList.add('show');
    const r = toast.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    toast.classList.remove('show');
    return hit === toast;
  });
  expect(onTop).toBe(true);
});

test('Modals haben sichtbare Inhalte (kein Zero-Width-Container)', async () => {
  // Track-History-Modal: Inhaltsfläche hat Breite
  await win.locator('#track-info-container').click();
  await expect(win.locator('#history-modal')).toBeVisible();
  const historyListWidth = await win.evaluate(
    () => document.querySelector('#history-modal .history-list')?.getBoundingClientRect().width ?? 0
  );
  expect(historyListWidth).toBeGreaterThan(0);
  await win.locator('#history-close-btn').click();
  await expect(win.locator('#history-modal')).toBeHidden();

  // Settings-Modal: erste Zeile sichtbar
  await win.locator('#btn-settings').click();
  await expect(win.locator('#settings-modal')).toBeVisible();
  const settingsContentWidth = await win.evaluate(
    () =>
      document.querySelector('#settings-modal .settings-modal-content')?.getBoundingClientRect().width ?? 0
  );
  expect(settingsContentWidth).toBeGreaterThan(0);
  await win.locator('#settings-save-btn').click();
  await expect(win.locator('#settings-modal')).toBeHidden();
});

// Der Updater beendet die App mit app.quit(). Fängt das Fenster das Schließen ab,
// läuft die alte Version weiter und der Installer kann sie nicht ersetzen.
test('app.quit() beendet die App, Schließen des Fensters blendet nur aus', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wavelength-e2e-quit-'));
  const other = await electron.launch({
    args: [ROOT, `--user-data-dir=${dir}`],
    env: { ...process.env, NODE_ENV: 'test' },
  });
  const proc = other.process();
  try {
    const page = await other.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    const visibleAfterClose = await other.evaluate(({ BrowserWindow }) => {
      const [w] = BrowserWindow.getAllWindows();
      w.show();
      w.close();
      return w.isDestroyed() ? 'zerstört' : w.isVisible();
    });
    expect(visibleAfterClose).toBe(false);

    const exited = new Promise((resolve) => proc.once('exit', () => resolve(true)));
    await other.evaluate(({ app }) => setImmediate(() => app.quit())).catch(() => {});
    const timeout = new Promise((resolve) => setTimeout(() => resolve(false), 5000));
    expect(await Promise.race([exited, timeout])).toBe(true);
  } finally {
    proc.kill();
  }
});
