import { expect, test } from '@playwright/test';
import { login, openPuesto } from './helpers';

test.beforeEach(async ({ page }) => {
  await login(page);
});

// BIKZEN-16 (read-only entry checks on production): deudas del cliente desde el Puesto.
// No sales are created here; the test only selects an existing customer.
test.describe('BIKZEN-16: cobrar deudas desde el Puesto', () => {
  test('C1: al elegir un cliente, el Puesto muestra el total que debe', async ({ page }) => {
    await openPuesto(page);
    await page.getByRole('region', { name: 'Cliente' }).getByPlaceholder('Nombre o teléfono').fill('a');
    await page.getByRole('list', { name: 'Resultados de Cliente' }).getByRole('button').filter({ hasNotText: 'Consumidor final' }).first().click();
    await expect(page.getByText(/^Saldo:/)).toBeVisible();
  });

  test('C2: tocar el total abre la lista de sus deudas', async ({ page }) => {
    await openPuesto(page);
    await page.getByRole('region', { name: 'Cliente' }).getByPlaceholder('Nombre o teléfono').fill('a');
    await page.getByRole('list', { name: 'Resultados de Cliente' }).getByRole('button').filter({ hasNotText: 'Consumidor final' }).first().click();
    await page.getByRole('button', { name: /^Saldo:/ }).click();
    await expect(page.getByRole('list', { name: /deudas/i })).toBeVisible();
  });
});
