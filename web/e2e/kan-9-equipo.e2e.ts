import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.beforeEach(async ({ page }) => {
  await login(page);
});

// KAN-9 criterio 1: pantalla Equipo con la lista de miembros activos y su contador.
test('KAN-9 criterio 1: la app tiene una opción de menú Equipo', async ({ page }) => {
  await expect(page.getByRole('link', { name: 'Equipo' })).toBeVisible();
});

// KAN-9 criterio 2 y 3: el administrador ve el botón Invitar.
test('KAN-9 criterio 2: el administrador ve el botón Invitar en Equipo', async ({ page }) => {
  await page.goto('/equipo');
  await expect(page.getByRole('button', { name: 'Invitar' })).toBeVisible();
});

// KAN-9 criterio 10: sin el complemento Team, la app indica que hay que activarlo.
test('KAN-9 criterio 10: sin el complemento Team, la app indica cómo activarlo', async ({ page }) => {
  await page.goto('/equipo');
  await expect(page.getByText(/complemento team/i)).toBeVisible();
});
