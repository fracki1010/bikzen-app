import { expect, test, type Page } from '@playwright/test';
import { PRODUCT, addToCart, chargeRegion, emptyCart, login, openPuesto, readStock } from './helpers';

// BIKZEN-15 1-4, BIKZEN-16 3-5 and Anulación 3-4, with the test customer and its test bike.
// Each run leaves in production: $ 1 more in cash, one unit less of the test product, one account sale,
// one debt payment and one cancelled sale. The customer owes the same as before.
const CUSTOMER = { id: 'yUtaXeCfqgIQn0gNMApN', name: 'Cliente Prueba' };
const BIKE = { id: 'teGNzHOom1qdx83TTcpu', label: 'Bici Prueba Modelo Prueba' };
const SERVICE = `PRUEBA E2E servicio ${Date.now()}`;
const REASON = 'PRUEBA E2E - servicio y deuda';

async function readState(page: Page) {
  const cashAnswer = page.waitForResponse((r) => r.url().endsWith('/api/cash/current'));
  await page.goto('/caja');
  const current = (await (await cashAnswer).json()) as { session: { id: string }; expectedCents: number } | null;
  if (!current) throw new Error('The cash session must be open to run this test');
  await openPuesto(page);
  const stock = await readStock(page);
  const balanceAnswer = page.waitForResponse((r) => r.url().endsWith(`/api/customers/${CUSTOMER.id}/balance`));
  await pickCustomer(page);
  const { balanceCents } = (await (await balanceAnswer).json()) as { balanceCents: number };
  return { sessionId: current.session.id, cash: current.expectedCents, stock, owed: balanceCents };
}

async function pickCustomer(page: Page) {
  const region = page.getByRole('region', { name: 'Cliente' });
  await region.getByPlaceholder('Nombre o teléfono').fill(CUSTOMER.name);
  await region.getByRole('list', { name: 'Resultados de Cliente' }).getByRole('button', { name: CUSTOMER.name }).click();
}

// Charges only when the button shows exactly the expected total.
async function charge(page: Page, amount: string): Promise<string> {
  const created = page.waitForResponse((r) => r.url().endsWith('/api/sales') && r.request().method() === 'POST');
  await page.getByRole('button', { name: new RegExp(`^Cobrar \\$\\s${amount}$`) }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  await expect(page.getByText('Venta registrada')).toBeVisible();
  return ((await response.json()) as { id: string }).id;
}

test('Servicio rápido con bici, insumo y deuda: se cobra junto y se anula solo la venta', async ({ page }) => {
  await login(page);
  const before = await readState(page);
  expect(before.stock).toBeGreaterThan(1);
  console.log('before', JSON.stringify(before));

  // Safety: only the service sale created by this test can be cancelled.
  let serviceSaleId = '';
  await page.route('**/api/sales/*/cancel', (route) =>
    serviceSaleId !== '' && route.request().url().endsWith(`/api/sales/${serviceSaleId}/cancel`)
      ? route.continue()
      : route.abort(),
  );

  // $ 1 on account.
  await openPuesto(page);
  await emptyCart(page);
  await pickCustomer(page);
  await addToCart(page, 1);
  await page.getByRole('radio', { name: 'A cuenta' }).click();
  console.log('account sale', await charge(page, '1,00'));
  const owing = await readState(page);
  expect(owing).toEqual({ ...before, stock: before.stock - 1, owed: before.owed + 100 });

  // Quick service on the bike + one unit + $ 1 of debt, in cash.
  await openPuesto(page);
  await pickCustomer(page);
  await page.getByRole('button', { name: 'Servicio rápido' }).click();
  const drawer = page.getByRole('dialog', { name: 'Servicio rápido' });
  await drawer.getByLabel('Descripción del servicio').fill(SERVICE);
  await drawer.getByLabel('Precio del servicio').fill('1');
  await drawer.getByLabel('Bici del servicio').selectOption({ label: BIKE.label });
  await drawer.getByRole('button', { name: 'Agregar al carrito' }).click();
  await addToCart(page, 1);
  await page.getByRole('button', { name: /^Saldo:/ }).click();
  const debts = page.getByRole('dialog', { name: 'Deudas del cliente' });
  await expect(debts.getByRole('list', { name: 'Deudas del cliente' })).toContainText(PRODUCT);
  await debts.getByLabel('Monto a cobrar').fill('1');
  await debts.getByRole('button', { name: 'Agregar al carrito' }).click();
  await expect(chargeRegion(page)).toContainText(/Deuda anterior: \$\s1,00/);
  await page.getByRole('radio', { name: 'Efectivo' }).click();
  serviceSaleId = await charge(page, '3,00');
  console.log('service sale', serviceSaleId);
  const charged = await readState(page);
  expect(charged).toEqual({ ...before, cash: before.cash + 300, stock: before.stock - 2 });

  await page.goto(`/bikes/${BIKE.id}`);
  await expect(page.getByText(SERVICE).first()).toBeVisible();

  await page.goto(`/caja/${before.sessionId}`);
  const rows = page.getByRole('list', { name: 'Lista de movimientos' });
  const sale = rows.getByRole('button', { name: /^Venta/ }).filter({ hasText: SERVICE });
  await expect(sale).toContainText(/Efectivo.*\+ \$\s2,00/);
  const payment = rows.getByRole('listitem').filter({ hasText: 'Cobro de deuda' }).last();
  await expect(payment).toContainText(CUSTOMER.name);
  await expect(payment).toContainText(/Efectivo.*\+ \$\s1,00/);

  await sale.click();
  const detail = page.getByRole('dialog', { name: 'Detalle de la venta' });
  await detail.getByRole('button', { name: 'Anular venta' }).click();
  await detail.getByLabel('Motivo de la anulación').fill(REASON);
  await detail.getByRole('button', { name: 'Confirmar anulación' }).click();
  await expect(detail.getByRole('status')).toHaveText('Venta anulada');

  // Only the service sale is undone: the debt payment stays.
  const after = await readState(page);
  console.log('after', JSON.stringify(after));
  expect(after).toEqual({ ...before, cash: before.cash + 100, stock: before.stock - 1 });
  const history = page.waitForResponse((r) => r.url().endsWith(`/api/bikes/${BIKE.id}/services`));
  await page.goto(`/bikes/${BIKE.id}`);
  expect(await (await history).text()).not.toContain(SERVICE);
});
