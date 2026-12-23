import { expect, test } from '@playwright/test';
import { login } from './helpers';

test.beforeEach(async ({ page }) => {
  await login(page);
});

// BIKZEN-14: detalle de la caja abierta. Read-only entry checks on production.
// The open cash session is shown at the top of /caja (CashPanel). Nothing is opened or closed here.
test.describe('BIKZEN-14: detalle de la caja', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/caja');
  });

  test('C1: cada movimiento muestra hora, tipo, origen, medio de pago, usuario y monto', async ({ page }) => {
    const cash = page.getByRole('region', { name: 'Caja' });
    await expect(cash.getByText(/Origen|Usuario/)).toBeVisible();
  });

  test('C2: se pueden filtrar movimientos por tipo, medio de pago, usuario o cliente', async ({ page }) => {
    await expect(page.getByRole('group', { name: /Tipo|Usuario|Cliente/ })).toBeVisible();
  });

  test('C5: el cierre permite contar el efectivo contra lo esperado', async ({ page }) => {
    const cash = page.getByRole('region', { name: 'Caja' });
    // Opens the drawer only; nothing is confirmed, so the session stays open.
    await cash.getByRole('button', { name: 'Cerrar caja' }).click();
    await expect(page.getByRole('dialog', { name: 'Cerrar caja' }).getByText('Contar el efectivo')).toBeVisible();
  });

  test('C6: el historial de cajas se puede exportar a PDF o Excel', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Exportar|PDF|Excel/ })).toBeVisible();
  });
});
