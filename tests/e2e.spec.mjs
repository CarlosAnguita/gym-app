import { test, expect } from '@playwright/test';

async function startSession(page, type) {
  await page.goto('/index.html');
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload();
  if (type) await page.locator(`[data-a="pick"][data-t="${type}"]`).click();
  await page.locator('[data-a="start"]').click();
  await expect(page.locator('#sheet')).toBeVisible();
}

test('calentamiento torso: plegado, 5 ítems y marcado', async ({ page }) => {
  await startSession(page, 'torso_a');
  const card = page.locator('#warmupCard');
  await expect(card).toContainText('Calentamiento articular · 0/5 · ~8–10 min');
  await expect(card).toContainText('enhebrar la aguja');
  await expect(card.locator('[data-a="wucheck"]')).toHaveCount(5);
  await card.locator('[data-a="wutoggle"]').click();
  await expect(card.locator('[data-a="wucheck"]')).toHaveCount(0);
  await card.locator('[data-a="wutoggle"]').click();
  for (let i = 0; i < 5; i++) await card.locator('[data-a="wucheck"]').nth(i).click();
  await expect(card).toContainText('Calentamiento articular · 5/5');
  await expect(card).toContainText('Calentamiento completo');
  await card.locator('[data-a="wucheck"]').nth(0).click();
  await expect(card).toContainText('Calentamiento articular · 4/5');
});

test('calentamiento pierna es distinto y no ensucia el export', async ({ page }) => {
  await startSession(page, 'pierna_b');
  const card = page.locator('#warmupCard');
  await expect(card).toContainText('knee-to-wall');
  await expect(card).not.toContainText('enhebrar la aguja');
  await card.locator('[data-a="wucheck"]').nth(0).click();
  const exported = await page.evaluate(() => window.__gym.exportJson());
  expect(exported).toContain('"schema_version": 1');
  expect(exported).not.toContain('wu_pierna_');
  expect(exported).not.toContain('knee-to-wall');
});

test('modal 3D: abrir, velocidad, error común y cierre limpio', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await startSession(page, 'torso_a');
  await expect(page.locator('script[src*="exercise-player"]')).toHaveCount(0);
  await page.locator('.excard [data-a="ex3d"]').first().click();
  await expect(page.locator('#v3dBg')).toBeVisible();
  await expect(page.locator('#v3dBg')).toHaveAttribute('data-ready', '1', { timeout: 20000 });
  await page.locator('[data-v3d="speed"][data-s="0.5"]').click();
  await expect(page.locator('[data-v3d="speed"][data-s="0.5"]')).toHaveClass(/on/);
  await page.locator('[data-v3d="speed"][data-s="1"]').click();
  await expect(page.locator('[data-v3d="speed"][data-s="1"]')).toHaveClass(/on/);
  const mistake = page.locator('[data-v3d="mistake"]').first();
  if (await mistake.count()) {
    await mistake.click();
    await expect(page.locator('#v3dTag')).toContainText('Error común');
    await page.locator('[data-v3d="good"]').click();
    await expect(page.locator('#v3dTag')).toHaveText('Técnica correcta');
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#v3dBg')).toHaveCount(0);
  expect(errors.filter(e => !/favicon|Download the React/i.test(e))).toEqual([]);
});

test('cierre del modal 3D con × y clic fuera', async ({ page }) => {
  await startSession(page, 'torso_b');
  await page.locator('.excard [data-a="ex3d"]').first().click();
  await expect(page.locator('#v3dBg')).toBeVisible();
  await page.locator('[data-v3d="close"]').click();
  await expect(page.locator('#v3dBg')).toHaveCount(0);
  await page.locator('.excard [data-a="ex3d"]').first().click();
  await expect(page.locator('#v3dBg')).toBeVisible();
  await page.locator('#v3dBg').click({ position: { x: 8, y: 8 } });
  await expect(page.locator('#v3dBg')).toHaveCount(0);
});

test('historial sintético: sentadilla sin pausa no progresa y sugiere 72,5 kg', async ({ page }) => {
  await page.goto('/index.html');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
    const set = (weight, reps, rir) => ({ weight_kg: weight, reps, seconds: null, rir, e1rm_kg: 1, note: '' });
    localStorage.setItem('gymapp.data.v1', JSON.stringify({
      schema_version: 1,
      settings: { history_seeded: 'previo-2026-12-13' },
      bilbo_seed_history: [{ date: null, weight_kg: 50, reps: 32, rir: 0, note: 'seed' }],
      sessions: [
        {
          id: 's_synth_2026-12-10_pierna_b',
          date: '2026-12-10T12:00:00+01:00',
          session_type: 'pierna_b',
          program_version: 1,
          volume_kg: 1925,
          exercises: [{
            exercise_id: 'sentadilla_pausa',
            name: 'Sentadilla con pausa (2 s)',
            sets: [set(65, 7, 2), set(70, 7, 2), set(70, 7, 2), set(70, 8, 1)]
          }]
        },
        {
          id: 's_mxrup0yr2tao2',
          date: '2026-12-17T12:00:00+01:00',
          session_type: 'pierna_b',
          program_version: 2,
          volume_kg: 2305,
          exercises: [{
            exercise_id: 'sentadilla_pausa',
            name: 'Sentadilla con pausa (2 s)',
            sets: [set(90, 6, 2), set(90, 6, 2), set(90, 7, 2), set(85, 7, 2)]
          }]
        }
      ]
    }));
  });
  await page.reload();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('gymapp.data.v1')));
  const marked = stored.sessions.find(s => s.id === 's_mxrup0yr2tao2').exercises[0];
  expect(marked.exclude_from_progression).toBe(true);
  expect(marked.sets.every(s => s.e1rm_kg == null)).toBeTruthy();
  expect(marked.sets.map(s => s.weight_kg)).toEqual([90, 90, 90, 85]);

  await page.locator('[data-a="tab"][data-t="hist"]').click();
  await page.locator('[data-a="hexp"][data-id="s_mxrup0yr2tao2"]').click();
  await expect(page.getByText('Sin pausa · no cuenta para la progresión')).toBeVisible();
  await page.locator('[data-a="seg"][data-s="progreso"]').click();
  await page.locator('[data-a="exsel"]').selectOption('sentadilla_pausa');
  await expect(page.getByText('Sin pausa · no cuenta para la progresión')).toBeVisible();

  await page.locator('[data-a="tab"][data-t="hoy"]').click();
  await page.locator('[data-a="pick"][data-t="pierna_b"]').click();
  await expect(page.locator('body')).toContainText('72,5');
});

test('historial sintético: Pierna B 31/12 corrige puente y 4.ª serie de sentadilla', async ({ page }) => {
  await page.goto('/index.html');
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
    const set = (weight, reps, rir) => ({ weight_kg: weight, reps, seconds: null, rir, e1rm_kg: 1, note: '' });
    localStorage.setItem('gymapp.data.v1', JSON.stringify({
      schema_version: 1,
      settings: { history_seeded: 'previo-2026-12-13' },
      bilbo_seed_history: [{ date: null, weight_kg: 50, reps: 32, rir: 0, note: 'seed' }],
      sessions: [
        {
          id: 's_synth_2026-12-24_pierna_b',
          date: '2026-12-24T12:00:00+01:00',
          session_type: 'pierna_b',
          program_version: 2,
          volume_kg: 1620,
          exercises: [
            {
              exercise_id: 'sentadilla_pausa',
              name: 'Sentadilla con pausa (2 s)',
              sets: [set(70, 6, 2), set(70, 6, 2), set(70, 6, 2)]
            },
            {
              exercise_id: 'puente_gluteo_una_pierna',
              name: 'Puente de glúteo a una pierna',
              sets: [set(10, 12, 2), set(10, 12, 2), set(10, 12, 2)]
            }
          ]
        },
        {
          id: 's_mybv3gdwjza2q',
          date: '2026-12-31T12:00:00+01:00',
          session_type: 'pierna_b',
          program_version: 2,
          volume_kg: 2822.5,
          exercises: [
            {
              exercise_id: 'sentadilla_pausa',
              name: 'Sentadilla con pausa (2 s)',
              sets: [set(72.5, 8, 2), set(72.5, 8, 2), set(72.5, 8, 2), set(72.5, 5, 5)]
            },
            {
              exercise_id: 'puente_gluteo_una_pierna',
              name: 'Puente de glúteo a una pierna',
              sets: [set(20, 12, 2), set(20, 12, 2), set(20, 12, 2)]
            }
          ]
        }
      ]
    }));
  });
  await page.reload();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('gymapp.data.v1')));
  const sess = stored.sessions.find(s => s.id === 's_mybv3gdwjza2q');
  const squat = sess.exercises.find(e => e.exercise_id === 'sentadilla_pausa');
  const bridge = sess.exercises.find(e => e.exercise_id === 'puente_gluteo_una_pierna');
  expect(squat.sets[3].exclude_from_progression).toBe(true);
  expect(squat.sets[3].weight_kg).toBe(72.5);
  expect(squat.sets[3].reps).toBe(5);
  expect(squat.sets.slice(0, 3).every(s => !s.exclude_from_progression)).toBeTruthy();
  expect(bridge.exclude_from_progression).toBe(true);
  expect(bridge.variant).toBe('dos_piernas');
  expect(bridge.sets.map(s => s.weight_kg)).toEqual([20, 20, 20]);

  await page.locator('[data-a="tab"][data-t="hist"]').click();
  await page.locator('[data-a="hexp"][data-id="s_mybv3gdwjza2q"]').click();
  await expect(page.getByText('Dos piernas · no cuenta para la progresión')).toBeVisible();
  await expect(page.getByText('72,5×5 (5) · Sin pausa')).toBeVisible();
  await expect(page.getByText('Sin pausa · no cuenta para la progresión')).toBeVisible();

  await page.locator('[data-a="seg"][data-s="progreso"]').click();
  await page.locator('[data-a="exsel"]').selectOption('puente_gluteo_una_pierna');
  await expect(page.getByText('Dos piernas · no cuenta para la progresión')).toBeVisible();
  await page.locator('[data-a="exsel"]').selectOption('sentadilla_pausa');
  await expect(page.getByText('Sin pausa · no cuenta para la progresión')).toBeVisible();
  await expect(page.locator('.prrow').filter({ hasText: '72,5×5' })).toBeVisible();

  await page.locator('[data-a="tab"][data-t="hoy"]').click();
  await page.locator('[data-a="pick"][data-t="pierna_b"]').click();
  await expect(page.locator('body')).toContainText('75');
  await expect(page.locator('body')).toContainText('11,5');
});

test('registrar una serie y exportar sigue funcionando', async ({ page }) => {
  await startSession(page, 'torso_a');
  await page.locator('.rirrow button').first().click();
  await expect(page.locator('.setrow.done').first()).toBeVisible();
  await page.locator('[data-a="finish"]').click();
  await page.locator('[data-a="savesession"]').click();
  await expect(page.getByText('¡Sesión guardada!')).toBeVisible();
  const exported = await page.evaluate(() => JSON.parse(window.__gym.exportJson()));
  expect(exported.schema_version).toBe(1);
  expect(exported.sessions.length).toBeGreaterThan(0);
  const last = exported.sessions[exported.sessions.length - 1];
  expect(last.exercises[0].sets.length).toBeGreaterThan(0);
  expect(JSON.stringify(last)).not.toContain('wu_torso_');
});

test('móvil 390×844: visor Torso B reutiliza rigs/texturas, Reintentar, SW y registro', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await startSession(page, 'torso_b');

  await page.evaluate(() => {
    window.__gymFetches = [];
    window.__failCatalog = false;
    const orig = window.fetch.bind(window);
    window.fetch = function (input, init) {
      const url = String(input && input.url ? input.url : input);
      window.__gymFetches.push(url);
      if (window.__failCatalog && url.includes('catalog-subset.json')) return Promise.reject(new Error('catalog fail'));
      return orig(input, init);
    };
  });

  await page.evaluate(() => { window.__failCatalog = true; });
  await page.locator('.excard [data-a="ex3d"]').first().click();
  await expect(page.locator('[data-v3d="retry"]')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#v3dStatus')).toContainText('No se pudo cargar');
  await page.evaluate(() => { window.__failCatalog = false; });
  await page.locator('[data-v3d="retry"]').click();
  await expect(page.locator('#v3dBg')).toHaveAttribute('data-ready', '1', { timeout: 20000 });
  await page.locator('[data-v3d="close"]').click();
  await expect(page.locator('#v3dBg')).toHaveCount(0);

  const afterFirst = await page.evaluate(() => window.__gymFetches.filter(u => /\/data\/(rigs|skins)\//.test(u)));
  expect(afterFirst.length).toBeGreaterThan(0);

  const open3d = async (index) => {
    await page.locator('.excard [data-a="ex3d"]').nth(index).click();
    await expect(page.locator('#v3dBg')).toBeVisible();
    await expect(page.locator('#v3dBg')).toHaveAttribute('data-ready', '1', { timeout: 20000 });
  };
  await open3d(1);
  await page.locator('[data-v3d="close"]').click();
  await open3d(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#v3dBg')).toHaveCount(0);

  const afterReopen = await page.evaluate(() => window.__gymFetches.filter(u => /\/data\/(rigs|skins)\//.test(u)));
  const skinFetches = afterReopen.filter(u => u.includes('/data/skins/'));
  expect(skinFetches.length).toBe(afterFirst.filter(u => u.includes('/data/skins/')).length);

  const sw = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const keys = await caches.keys();
    const d3 = await caches.open('entreno-3d-v1');
    const cached3d = (await d3.keys()).map(r => r.url);
    return { script: reg.active && reg.active.scriptURL, keys, cached3d };
  });
  expect(sw.keys).toContain('entreno-v12');
  expect(sw.keys).toContain('entreno-3d-v1');
  expect(sw.cached3d.some(u => u.includes('/data/'))).toBeTruthy();

  const card = page.locator('.excard').nth(1);
  const weight = card.locator('[data-a="inp"][data-f="w"]');
  const before = await weight.inputValue();
  await card.locator('[data-a="step"][data-f="w"][data-d="1"]').click();
  await expect(card.locator('[data-a="inp"][data-f="w"]')).not.toHaveValue(before);
  await card.locator('.rirrow button').first().click();
  await expect(page.locator('.excard').nth(1).locator('.setrow.done').first()).toBeVisible();
  const progress = await page.locator('#sheet .shead .pill.ac').textContent();
  expect(progress.startsWith('0/')).toBeFalsy();

  const wu = page.locator('#warmupCard');
  await wu.locator('[data-a="wucheck"]').nth(0).click();
  await expect(wu).toContainText('Calentamiento articular · 1/5');

  const noteCard = page.locator('.excard').nth(1);
  await noteCard.locator('[data-a="exnote"]').click();
  await noteCard.locator('[data-a="exnote-in"]').fill('nota de prueba');
  await noteCard.locator('[data-a="exnote-in"]').blur();
  const draft = await page.evaluate(() => localStorage.getItem('gymapp.draft.v1') || '');
  expect(draft).toContain('nota de prueba');

  expect(errors.filter(e => !/favicon|Download the React/i.test(e))).toEqual([]);
});
