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
