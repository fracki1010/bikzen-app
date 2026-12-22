import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.beforeEach(async ({ page }) => {
  await login(page);
});

// KAN-11 criterio 1: transferir desde un depósito a una sucursal, con botón Transferir para el administrador.
test('KAN-11 criterio 1: el administrador ve el botón Transferir', async ({ page }) => {
  await page.goto('/lugares');
  await expect(page.getByRole('button', { name: 'Transferir' })).toBeVisible();
});
