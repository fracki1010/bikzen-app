import { expect, test } from '@playwright/test';
import {
  PRODUCT,
  addToCart,
  chargeRegion,
  emptyCart,
  login,
  openPuesto,
  readStock,
  saleRegion,
} from './helpers';

// Each test that confirms a sale creates a real sale on production and
// consumes stock of PRUEBA E2E - no vender. Keep quantities small.

test.beforeEach(async ({ page }) => {
  await login(page);
  await openPuesto(page);
  await emptyCart(page);
});

test('KAN-5 criterio 1: busca un producto y lo agrega a la venta con su cantidad', async ({ page }) => {
  await addToCart(page, 2);
  await expect(saleRegion(page)).toContainText(PRODUCT);
  await expect(saleRegion(page).getByRole('textbox', { name: `Cantidad de ${PRODUCT}` })).toHaveValue('2');
});

test('KAN-5 criterio 2: el total se recalcula al cambiar cantidades y al quitar un producto', async ({ page }) => {
  await addToCart(page, 1);
  await expect(chargeRegion(page)).toContainText('$ 1,00');

  await page.getByRole('button', { name: `Aumentar cantidad de ${PRODUCT}` }).click();
  await expect(chargeRegion(page)).toContainText('$ 2,00');

  await page.getByRole('button', { name: `Disminuir cantidad de ${PRODUCT}` }).click();
  await expect(chargeRegion(page)).toContainText('$ 1,00');

  await page.getByRole('button', { name: `Quitar ${PRODUCT}` }).click();
  await expect(chargeRegion(page)).toContainText('$ 0,00');
});

test('KAN-5 criterio 3: ofrece efectivo, transferencia, Mercado Pago, cheque y otro', async ({ page }) => {
  await addToCart(page, 1);
  for (const method of ['Efectivo', 'Transferencia', 'Mercado Pago', 'Cheque', 'Otro']) {
    await expect(page.getByRole('radio', { name: method })).toBeVisible();
  }
});

test('KAN-5 criterio 4: al confirmar, la venta queda registrada', async ({ page }) => {
  await addToCart(page, 1);
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: /^Cobrar/ }).click();
  await expect(page.getByText('Venta registrada')).toBeVisible({ timeout: 60_000 });
});

test('KAN-5 criterio 5: al confirmar, el stock del producto vendido se descuenta', async ({ page }) => {
  const before = await readStock(page);
  test.skip(before < 2, 'Not enough stock to run the sale without touching the limit test');

  await openPuesto(page);
  await addToCart(page, 2);
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  await page.getByRole('button', { name: /^Cobrar/ }).click();
  await expect(page.getByText('Venta registrada')).toBeVisible({ timeout: 60_000 });

  await openPuesto(page);
  expect(await readStock(page)).toBe(before - 2);
});

test('KAN-5 criterio 6: no permite vender más que el stock y muestra un mensaje', async ({ page }) => {
  const stock = await readStock(page);
  await openPuesto(page);
  await addToCart(page, stock + 1);

  // Cobrar stays enabled by decision (BIKZEN-1): the backend refuses the sale with 409.
  await expect(saleRegion(page)).toContainText('Stock insuficiente');
});

test.fixme('KAN-5 criterio 7: si el pago con Mercado Pago falla, la venta no queda pagada (manual, KAN-18)', async () => {
  // Cannot force a Mercado Pago failure on production. Tracked in KAN-18.
});
