import { expect, test, type Page } from '@playwright/test';
import { PRODUCT, addToCart, emptyCart, login, openPuesto, readStock } from './helpers';

// Spec "Anulación" 1-4. Each run leaves one cancelled $ 1 cash sale of the test product in the open cash session.
const REASON = 'PRUEBA E2E - anulación';

async function readCash(page: Page): Promise<{ sessionId: string; expectedCents: number }> {
  const answer = page.waitForResponse((r) => r.url().endsWith('/api/cash/current') && r.request().method() === 'GET');
  await page.goto('/caja');
  const current = (await (await answer).json()) as { session: { id: string }; expectedCents: number } | null;
  if (!current) throw new Error('The cash session must be open to run this test');
  return { sessionId: current.session.id, expectedCents: current.expectedCents };
}

test('Anulación: exige motivo y devuelve el stock y el efectivo de la venta', async ({ page }) => {
  await login(page);
  const cashBefore = await readCash(page);
  await openPuesto(page);
  await emptyCart(page);
  const stockBefore = await readStock(page);
  expect(stockBefore).toBeGreaterThan(0);

  // Safety: only the sale created by this test can be cancelled.
  let saleId = '';
  await page.route('**/api/sales/*/cancel', (route) =>
    saleId !== '' && route.request().url().endsWith(`/api/sales/${saleId}/cancel`) ? route.continue() : route.abort(),
  );

  await addToCart(page, 1);
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  const created = page.waitForResponse((r) => r.url().endsWith('/api/sales') && r.request().method() === 'POST');
  await page.getByRole('button', { name: /^Cobrar \$\s1,00$/ }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  saleId = ((await response.json()) as { id: string }).id;
  console.log(`sale ${saleId}; before: stock ${stockBefore}, cash ${cashBefore.expectedCents}`);

  await openPuesto(page);
  expect(await readStock(page)).toBe(stockBefore - 1);
  expect((await readCash(page)).expectedCents).toBe(cashBefore.expectedCents + 100);

  await page.goto(`/caja/${cashBefore.sessionId}`);
  const rows = page.getByRole('list', { name: 'Lista de movimientos' });
  // Movements go from oldest to newest, so the last sale is the one just made.
  await rows.getByRole('button', { name: /^Venta/ }).filter({ hasText: PRODUCT }).last().click();
  const dialog = page.getByRole('dialog', { name: 'Detalle de la venta' });
  await dialog.getByRole('button', { name: 'Anular venta' }).click();
  await dialog.getByRole('button', { name: 'Confirmar anulación' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Escribí el motivo de la anulación.');
  await dialog.getByLabel('Motivo de la anulación').fill(REASON);
  await dialog.getByRole('button', { name: 'Confirmar anulación' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Venta anulada');
  await dialog.getByRole('button', { name: 'Cerrar' }).click();

  const cancellation = rows.getByRole('listitem').filter({ hasText: REASON }).last();
  await expect(cancellation).toContainText('Anulación');
  await expect(cancellation).toContainText('− $ 1,00');

  await openPuesto(page);
  const stockAfter = await readStock(page);
  const cashAfter = await readCash(page);
  console.log(`after: stock ${stockAfter}, cash ${cashAfter.expectedCents}`);
  expect(stockAfter).toBe(stockBefore);
  expect(cashAfter.expectedCents).toBe(cashBefore.expectedCents);
});
