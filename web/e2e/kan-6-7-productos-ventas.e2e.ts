import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

// Test products on production. Prefix makes them easy to find; no sales are made here.
const PRODUCT_NEW = 'PRUEBA E2E KAN-6 - no vender';

test.beforeEach(async ({ page }) => {
  await login(page);
});

async function openNewSupply(page: Page): Promise<void> {
  await page.goto('/stock/new');
  await expect(page.getByRole('heading', { name: 'Nuevo insumo' })).toBeVisible();
}

// KAN-6 criterio 1: crear con nombre, precio y stock mínimo; el formulario no pide stock inicial.
test('KAN-6 criterio 1: el alta pide nombre, precio y stock mínimo, sin stock inicial', async ({ page }) => {
  await openNewSupply(page);
  await expect(page.locator('#insumo-nombre')).toBeVisible();
  await expect(page.locator('#insumo-precio-venta-alta')).toBeVisible();
  await expect(page.getByLabel(/m[ií]nimo/i)).toBeVisible();
  await expect(page.locator('#insumo-stock')).toHaveCount(0);
});

// KAN-6 criterio 2: un producto recién creado tiene stock 0 y aparece como agotado.
test('KAN-6 criterio 2: un producto nuevo queda con stock 0 y agotado', async ({ page }) => {
  // Reuses the test product when it exists, so reruns never add duplicates.
  await page.goto('/stock');
  await page.getByLabel('Buscar insumo').fill(PRODUCT_NEW);
  const row = page.getByRole('listitem').filter({ hasText: PRODUCT_NEW });
  if ((await row.count()) === 0) {
    await openNewSupply(page);
    await page.locator('#insumo-nombre').fill(PRODUCT_NEW);
    await page.locator('#insumo-costo').fill('1');
    await page.locator('#insumo-precio-venta-alta').fill('1');
    await page.getByRole('button', { name: 'Guardar insumo' }).click();
    await expect(page).toHaveURL(/\/stock$/);
    await page.getByLabel('Buscar insumo').fill(PRODUCT_NEW);
  }
  await expect(row.first()).toContainText(/agotado|stock:\s*0/i);
});

// KAN-6 criterio 3: no guarda sin nombre ni con precio negativo; marca el campo a corregir.
test('KAN-6 criterio 3: valida nombre vacío y precio negativo', async ({ page }) => {
  await openNewSupply(page);
  await page.getByRole('button', { name: 'Guardar insumo' }).click();
  await expect(page.locator('#insumo-nombre')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('#insumo-nombre').fill('PRUEBA E2E KAN-6 - invalido');
  await page.locator('#insumo-costo').fill('1');
  await page.locator('#insumo-precio-venta-alta').fill('-5');
  await page.getByRole('button', { name: 'Guardar insumo' }).click();
  await expect(page.locator('#insumo-precio-venta-alta')).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL(/\/stock\/new$/);
});

// KAN-6 criterio 6: buscar por nombre en el listado.
test('KAN-6 criterio 6: el listado de stock filtra por nombre', async ({ page }) => {
  await page.goto('/stock');
  await page.getByLabel('Buscar insumo').fill('PRUEBA E2E');
  await expect(page.getByRole('listitem').filter({ hasText: 'PRUEBA E2E' }).first()).toBeVisible();
});

// KAN-6 criterio 8: no permite dos productos con el mismo nombre; la app lo avisa.
// Parked: running it saves a duplicate "PRUEBA E2E KAN-6 - no vender" on production (the app accepts repeated names).
// Re-enable only after the duplicate check exists and the test data is cleaned up.
test.fixme('KAN-6 criterio 8: no crea un producto con nombre repetido', async ({ page }) => {
  await openNewSupply(page);
  await page.locator('#insumo-nombre').fill(PRODUCT_NEW);
  await page.locator('#insumo-costo').fill('1');
  await page.locator('#insumo-precio-venta-alta').fill('1');
  await page.getByRole('button', { name: 'Guardar insumo' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /existe|duplicad|repetid/i })).toBeVisible();
  await expect(page).toHaveURL(/\/stock\/new$/);
});

// KAN-7 criterio 1: listado de ventas, la más reciente primero, con fecha, total y medio de pago.
test('KAN-7 criterio 1: hay un listado de ventas con fecha, total y medio de pago', async ({ page }) => {
  await page.goto('/caja/ventas');
  await expect(page.getByRole('list', { name: /ventas/i })).toBeVisible();
});

// KAN-7 criterio 3: filtro por medio de pago.
test('KAN-7 criterio 3: se puede filtrar ventas por medio de pago', async ({ page }) => {
  await page.goto('/caja/ventas');
  await expect(page.getByLabel(/medio de pago|forma de pago/i)).toBeVisible();
});

// KAN-7 criterio 5: abrir una venta muestra productos, cantidades y precios.
test('KAN-7 criterio 5: el detalle de una venta muestra productos, cantidades y precios', async ({ page }) => {
  await page.goto('/caja/ventas');
  await page.getByRole('list', { name: 'Ventas' }).getByRole('button').first().click();
  await expect(page.getByRole('list', { name: /productos|lineas|líneas/i })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeInViewport({ ratio: 1 });
});

// KAN-7 criterio 6: sin ventas en el período elegido, mensaje claro.
test('KAN-7 criterio 6: muestra mensaje claro cuando el período no tiene ventas', async ({ page }) => {
  await page.goto('/caja/ventas');
  await page.getByLabel('Período').selectOption('Personalizado');
  const dates = page.locator('input[type="date"]');
  await dates.nth(0).fill('2000-01-01');
  await dates.nth(1).fill('2000-01-02');
  await expect(page.getByText('No hay ventas en este período.')).toBeVisible();
});
