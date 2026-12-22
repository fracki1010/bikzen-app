import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.beforeEach(async ({ page }) => {
  await login(page);
});

// KAN-10 criterio 1: pantalla Lugares con depósitos y sucursales.
test('KAN-10 criterio 1: la app tiene una opción de menú Lugares', async ({ page }) => {
  await expect(page.getByRole('link', { name: 'Lugares' })).toBeVisible();
});

// KAN-10 criterio 3: el administrador ve el botón Crear lugar.
test('KAN-10 criterio 3: el administrador ve el botón Crear lugar', async ({ page }) => {
  await page.goto('/lugares');
  await expect(page.getByRole('button', { name: 'Crear lugar' })).toBeVisible();
});

// KAN-10 criterio 9: sin el complemento Múltiples Lugares, la app indica cómo activarlo.
test('KAN-10 criterio 9: sin el complemento Múltiples Lugares, la app indica cómo activarlo', async ({ page }) => {
  await page.goto('/lugares');
  await expect(page.getByText(/m[úu]ltiples lugares/i)).toBeVisible();
});
