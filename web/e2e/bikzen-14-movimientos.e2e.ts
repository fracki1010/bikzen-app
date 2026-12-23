import { expect, test } from '@playwright/test';
import { login } from './helpers';

// BIKZEN-14 C1-C3: movements of a cash session. Read only: it opens the newest session and changes nothing.
test('BIKZEN-14: la sesión de caja muestra sus movimientos y totales', async ({ page }) => {
  await login(page);
  await page.goto('/caja/cajas');
  await page.getByRole('region', { name: 'Sesiones de caja' }).getByRole('link').first().click();

  const movements = page.getByRole('region', { name: 'Movimientos' });
  await expect(movements).toBeVisible();
  const rows = movements.getByRole('list', { name: 'Lista de movimientos' }).getByRole('listitem');
  const count = await rows.count();
  test.info().annotations.push({ type: 'movimientos', description: String(count) });
  if (count === 0) {
    await expect(movements.getByText('Sin movimientos.')).toBeVisible();
    return;
  }
  await expect(rows.first()).toContainText(/\d{2}:\d{2}.* · .+ · .+[+−] \$/);
  await expect(movements.getByRole('list', { name: 'Totales por medio de pago' })).toBeVisible();

  // By name: job rows have a button too ("Ver cobro").
  const sale = movements.getByRole('button', { name: /^Venta/ }).first();
  if (await sale.count()) {
    await sale.click();
    await expect(page.getByRole('dialog', { name: 'Detalle de la venta' }).getByText('Total', { exact: true })).toBeVisible();
  }
});
