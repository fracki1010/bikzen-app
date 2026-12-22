import { expect, test } from '@playwright/test';
import { login } from './helpers';

// Test product with stock 0 (a duplicate left from KAN-6 runs, pending cleanup). Only added to the local cart, never charged.
const ZERO_STOCK_PRODUCT = 'PRUEBA E2E KAN-6 - no vender';

test.beforeEach(async ({ page }) => {
  await login(page);
});

// KAN-8 criterio 1: puedo definir un stock mínimo por producto.
test('KAN-8 criterio 1: el alta permite definir un stock mínimo', async ({ page }) => {
  await page.goto('/stock/new');
  await expect(page.getByRole('heading', { name: 'Nuevo insumo' })).toBeVisible();
  await expect(page.getByLabel(/m[ií]nimo/i)).toBeVisible();
});

// KAN-8 criterio 3: un listado de productos con poco stock en un solo lugar.
test('KAN-8 criterio 3: hay un listado de productos con poco stock', async ({ page }) => {
  await page.goto('/stock');
  await expect(page.getByRole('button', { name: /poco stock|stock bajo/i })).toBeVisible();
});

// KAN-8 criterio 7: un producto con stock 0 se muestra como agotado y no se puede agregar a una venta.
test('KAN-8 criterio 7: un producto con stock 0 no se puede agregar a la venta', async ({ page }) => {
  await page.goto('/puesto');
  await page.getByPlaceholder('Buscar repuesto o servicio').fill(ZERO_STOCK_PRODUCT);
  const row = page.getByRole('region', { name: 'Buscar productos' }).getByRole('listitem').filter({ hasText: ZERO_STOCK_PRODUCT }).first();
  await expect(row).toContainText(/agotado/i);
  await expect(row.getByRole('button', { name: 'Agregar' })).toBeDisabled();
});
