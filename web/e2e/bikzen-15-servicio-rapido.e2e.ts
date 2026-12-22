import { expect, test } from '@playwright/test';
import { login, openPuesto } from './helpers';

test.beforeEach(async ({ page }) => {
  await login(page);
});

// BIKZEN-15: botón "Servicio rápido" en el Puesto, cerca del buscador.
// Note: a quick-service form exists in JobForm (ficha de cliente), but not in the Puesto.
test('BIKZEN-15: el Puesto tiene un botón Servicio rápido junto al buscador', async ({ page }) => {
  await openPuesto(page);
  await expect(page.getByRole('button', { name: 'Servicio rápido' })).toBeVisible();
});
