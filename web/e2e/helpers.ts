import { expect, type Page } from '@playwright/test';
import { assertTestAccount } from './testAccount';

// Test product created on production for KAN-5. Each sale consumes its stock.
export const PRODUCT = 'PRUEBA E2E - no vender';

export async function login(page: Page): Promise<void> {
  const email = process.env.E2E_USER_EMAIL;
  const password = process.env.E2E_USER_PASSWORD;
  if (!email || !password) {
    throw new Error('Missing E2E_USER_EMAIL or E2E_USER_PASSWORD in web/e2e/.env');
  }
  await page.goto('/');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(password);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('accounts:signInWithPassword') && r.request().method() === 'POST'),
    page.getByRole('button', { name: 'Iniciar sesión' }).click(),
  ]);
  if (!response.ok()) throw new Error(`Sign-in failed with status ${response.status()}`);
  assertTestAccount((await response.json()).idToken);
  await expect(page.getByRole('link', { name: 'Puesto' })).toBeVisible();
}

export async function openPuesto(page: Page): Promise<void> {
  await page.goto('/puesto');
  await expect(page.getByRole('heading', { name: 'Puesto de ventas' })).toBeVisible();
}

export async function searchProduct(page: Page): Promise<void> {
  await page.getByPlaceholder('Buscar repuesto o servicio').fill(PRODUCT);
  await expect(page.getByRole('region', { name: 'Buscar productos' }).getByText(PRODUCT)).toBeVisible();
}

// Reads the stock shown in the search result, e.g. "$ 1,00 · Stock: 50".
export async function readStock(page: Page): Promise<number> {
  await searchProduct(page);
  const row = page.getByRole('region', { name: 'Buscar productos' }).getByRole('listitem').filter({ hasText: PRODUCT });
  const text = await row.innerText();
  const match = text.match(/Stock:\s*(\d+)/);
  if (!match) throw new Error(`Could not read stock from: ${text}`);
  return Number(match[1]);
}

// Adds the product to the local cart (no charge yet) with the given quantity.
export async function addToCart(page: Page, quantity = 1): Promise<void> {
  await searchProduct(page);
  const row = page.getByRole('region', { name: 'Buscar productos' }).getByRole('listitem').filter({ hasText: PRODUCT });
  await row.getByRole('button', { name: 'Agregar' }).click();
  for (let i = 1; i < quantity; i += 1) {
    await page.getByRole('button', { name: `Aumentar cantidad de ${PRODUCT}` }).click();
  }
}

export function saleRegion(page: Page) {
  return page.getByRole('region', { name: 'Venta' });
}

export function chargeRegion(page: Page) {
  return page.getByRole('region', { name: 'Cobro' });
}

export async function emptyCart(page: Page): Promise<void> {
  const remove = page.getByRole('button', { name: `Quitar ${PRODUCT}` });
  while ((await remove.count()) > 0) {
    await remove.first().click();
  }
}
